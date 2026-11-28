import cookieParser from 'cookie-parser';
import {execFile} from 'child_process';
import crypto from 'crypto';
import dotenv from 'dotenv';
dotenv.config({override: true});
import express from 'express';
import type {NextFunction, Request, Response} from 'express';
import fs from 'fs';
import http from 'http';
import JSZip from 'jszip';
import {createRequire} from 'module';
import multer from 'multer';
import NodeID3 from 'node-id3';
import os from 'os';
import path from 'path';
import {promisify} from 'util';
import {createServer as createViteServer} from 'vite';
import type {
  AudioPreset,
  LibraryTrack,
  OrganizationMode,
  OutputFormat,
  SpotifyCollection,
  SpotifyTrackItem,
  SpotifyUserProfile,
} from './src/types.ts';

const execFileAsync = promisify(execFile);
const require = createRequire(import.meta.url);

function resolveBundledBinary(pkgName: string, fallbackCmd: string): string {
  try {
    const loaded = require(pkgName);
    const binPath = typeof loaded === 'string' ? loaded : loaded?.path;
    if (binPath && fs.existsSync(binPath)) {
      return binPath;
    }
  } catch {
    // Fall back to system binary in PATH
  }
  return fallbackCmd;
}

const PORT = Number(process.env.PORT) || 3000;
let FFMPEG_BIN = process.env.FFMPEG_PATH || 'ffmpeg';
let FFPROBE_BIN = process.env.FFPROBE_PATH || 'ffprobe';

async function initAudioBinaries() {
  if (!process.env.FFMPEG_PATH) {
    try {
      await execFileAsync('ffmpeg', ['-version'], {timeout: 3000});
      FFMPEG_BIN = 'ffmpeg';
    } catch {
      FFMPEG_BIN = resolveBundledBinary('ffmpeg-static', 'ffmpeg');
    }
  }
  if (!process.env.FFPROBE_PATH) {
    try {
      await execFileAsync('ffprobe', ['-version'], {timeout: 3000});
      FFPROBE_BIN = 'ffprobe';
    } catch {
      FFPROBE_BIN = resolveBundledBinary('ffprobe-static', 'ffprobe');
    }
  }
}
const DATA_DIR = path.resolve(process.cwd(), 'library-data');
const FILES_DIR = path.join(DATA_DIR, 'files');
const MANIFEST_PATH = path.join(DATA_DIR, 'manifest.json');
const DEFAULT_COVER_PATH = path.resolve(
  process.cwd(),
  'src/assets/images/default_album_cover_1795087988671.jpg',
);

fs.mkdirSync(FILES_DIR, {recursive: true});

interface LibraryManifest {
  organizationMode: OrganizationMode;
  tracks: LibraryTrack[];
}

interface SpotifySession {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  user: SpotifyUserProfile;
}

const spotifySessions = new Map<string, SpotifySession>();
let clientCredsCache: {token: string; expiresAt: number} | null = null;

function readManifest(): LibraryManifest {
  try {
    if (fs.existsSync(MANIFEST_PATH)) {
      const raw = fs.readFileSync(MANIFEST_PATH, 'utf-8');
      const parsed = JSON.parse(raw) as LibraryManifest;
      if (parsed && Array.isArray(parsed.tracks)) {
        return {
          organizationMode: parsed.organizationMode || 'artist-album',
          tracks: parsed.tracks
            .filter((t) => fs.existsSync(path.join(FILES_DIR, t.relativePath)))
            .map((t) => ({
              ...t,
              outputFormat:
                t.outputFormat ||
                (t.fileName?.toLowerCase().endsWith('.flac')
                  ? 'flac'
                  : t.fileName?.toLowerCase().endsWith('.m4a')
                    ? 'm4a'
                    : 'mp3'),
            })),
        };
      }
    }
  } catch {
    // Fall back to fresh manifest
  }
  return {organizationMode: 'artist-album', tracks: []};
}

function writeManifest(manifest: LibraryManifest): void {
  fs.writeFileSync(MANIFEST_PATH, JSON.stringify(manifest, null, 2), 'utf-8');
}

function sanitizeSegment(input: string, fallback = 'Desconocido'): string {
  const cleaned = (input || '')
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, 120) || fallback;
}

function padTrackNumber(num: number): string {
  const n = Number.isFinite(num) && num > 0 ? Math.floor(num) : 1;
  return String(n).padStart(2, '0');
}

function computeRelativePath(
  track: Pick<
    LibraryTrack,
    'title' | 'artist' | 'albumArtist' | 'album' | 'trackNumber' | 'playlistName'
  > & {outputFormat?: OutputFormat},
  mode: OrganizationMode,
): {folderPath: string; fileName: string; relativePath: string} {
  const primaryArtist = sanitizeSegment(track.albumArtist || track.artist, 'Artista Desconocido');
  const trackArtist = sanitizeSegment(track.artist, 'Artista Desconocido');
  const album = sanitizeSegment(track.album, 'Sencillos');
  const title = sanitizeSegment(track.title, 'Pista sin título');
  const num = padTrackNumber(track.trackNumber);
  const playlist = sanitizeSegment(track.playlistName || 'Importados', 'Importados');
  const ext =
    track.outputFormat === 'flac'
      ? 'flac'
      : track.outputFormat === 'm4a'
        ? 'm4a'
        : 'mp3';

  let folderPath = '';
  let fileName = '';

  switch (mode) {
    case 'artist':
      folderPath = primaryArtist;
      fileName = `${title} - ${album}.${ext}`;
      break;
    case 'album':
      folderPath = album;
      fileName = `${num} - ${trackArtist} - ${title}.${ext}`;
      break;
    case 'playlist':
      folderPath = path.posix.join('Playlists', playlist);
      fileName = `${num} - ${trackArtist} - ${title}.${ext}`;
      break;
    case 'artist-album':
    default:
      folderPath = path.posix.join(primaryArtist, album);
      fileName = `${num} - ${title}.${ext}`;
      break;
  }

  return {
    folderPath,
    fileName,
    relativePath: path.posix.join(folderPath, fileName),
  };
}

function resolveUniqueDiskPath(baseRelPath: string, excludeAbsPath?: string): {
  folderPath: string;
  fileName: string;
  relativePath: string;
  absPath: string;
} {
  const parsed = path.posix.parse(baseRelPath);
  let candidateRel = baseRelPath;
  let candidateAbs = path.join(FILES_DIR, ...candidateRel.split('/'));
  let counter = 2;

  while (
    fs.existsSync(candidateAbs) &&
    (!excludeAbsPath || path.resolve(candidateAbs) !== path.resolve(excludeAbsPath))
  ) {
    const nextName = `${parsed.name} (${counter})${parsed.ext}`;
    candidateRel = parsed.dir ? path.posix.join(parsed.dir, nextName) : nextName;
    candidateAbs = path.join(FILES_DIR, ...candidateRel.split('/'));
    counter++;
  }

  const finalParsed = path.posix.parse(candidateRel);
  return {
    folderPath: finalParsed.dir,
    fileName: finalParsed.base,
    relativePath: candidateRel,
    absPath: candidateAbs,
  };
}

function removeEmptyDirs(dir: string): void {
  if (!fs.existsSync(dir) || path.resolve(dir) === path.resolve(FILES_DIR)) {
    return;
  }
  const entries = fs.readdirSync(dir);
  for (const entry of entries) {
    const full = path.join(dir, entry);
    if (fs.statSync(full).isDirectory()) {
      removeEmptyDirs(full);
    }
  }
  if (fs.readdirSync(dir).length === 0) {
    fs.rmdirSync(dir);
  }
}

function getRedirectUri(req?: Request): string {
  if (process.env.APP_URL && !process.env.APP_URL.includes('MY_APP_URL')) {
    return `${process.env.APP_URL.replace(/\/$/, '')}/auth/callback`;
  }
  if (req) {
    const proto = (req.headers['x-forwarded-proto'] as string) || req.protocol || 'https';
    const host = (req.headers['x-forwarded-host'] as string) || req.get('host');
    if (host) {
      return `${proto}://${host}/auth/callback`;
    }
  }
  return 'http://localhost:3000/auth/callback';
}

function getSessionCookieOptions(req: Request) {
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || '');
  const isHttps = req.secure || proto.includes('https');
  return {
    httpOnly: true,
    secure: isHttps,
    sameSite: (isHttps ? 'none' : 'lax') as 'none' | 'lax',
    maxAge: 7 * 24 * 60 * 60 * 1000,
  };
}

function isSpotifyConfigured(): boolean {
  return Boolean(process.env.SPOTIFY_CLIENT_ID && process.env.SPOTIFY_CLIENT_SECRET);
}

async function getSpotifyClientCredentialsToken(): Promise<string | null> {
  if (!isSpotifyConfigured()) {
    return null;
  }
  if (clientCredsCache && Date.now() < clientCredsCache.expiresAt - 60_000) {
    return clientCredsCache.token;
  }
  const creds = Buffer.from(
    `${process.env.SPOTIFY_CLIENT_ID}:${process.env.SPOTIFY_CLIENT_SECRET}`,
  ).toString('base64');
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${creds}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({grant_type: 'client_credentials'}),
  });
  if (!res.ok) {
    return null;
  }
  const data = (await res.json()) as {access_token: string; expires_in: number};
  clientCredsCache = {
    token: data.access_token,
    expiresAt: Date.now() + data.expires_in * 1000,
  };
  return clientCredsCache.token;
}

async function getValidUserAccessToken(req: Request): Promise<{token: string; session: SpotifySession} | null> {
  const sid = req.cookies?.sonora_sid as string | undefined;
  if (!sid) {
    return null;
  }
  const session = spotifySessions.get(sid);
  if (!session) {
    return null;
  }
  if (Date.now() < session.expiresAt - 60_000) {
    return {token: session.accessToken, session};
  }
  if (!isSpotifyConfigured() || !session.refreshToken) {
    return null;
  }
  const creds = Buffer.from(
    `${process.env.SPOTIFY_CLIENT_ID}:${process.env.SPOTIFY_CLIENT_SECRET}`,
  ).toString('base64');
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${creds}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: session.refreshToken,
    }),
  });
  if (!res.ok) {
    spotifySessions.delete(sid);
    return null;
  }
  const refreshed = (await res.json()) as {
    access_token: string;
    expires_in: number;
    refresh_token?: string;
  };
  session.accessToken = refreshed.access_token;
  session.expiresAt = Date.now() + refreshed.expires_in * 1000;
  if (refreshed.refresh_token) {
    session.refreshToken = refreshed.refresh_token;
  }
  return {token: session.accessToken, session};
}

function mapSpotifyApiTrack(raw: any, fallbackAlbum?: any, playlistName?: string): SpotifyTrackItem {
  const albumObj = raw.album || fallbackAlbum || {};
  const artists = Array.isArray(raw.artists)
    ? raw.artists.map((a: any) => a.name).filter(Boolean)
    : [];
  const albumArtists = Array.isArray(albumObj.artists)
    ? albumObj.artists.map((a: any) => a.name).filter(Boolean)
    : artists;
  const images = Array.isArray(albumObj.images) ? albumObj.images : [];
  const coverUrl = images[0]?.url || '';
  const releaseDate = String(albumObj.release_date || '');
  const year = releaseDate.slice(0, 4) || '';

  return {
    id: raw.id || crypto.randomUUID(),
    spotifyUrl: raw.external_urls?.spotify || `https://open.spotify.com/track/${raw.id || ''}`,
    title: raw.name || 'Pista sin título',
    artist: artists.join(', ') || 'Artista Desconocido',
    albumArtist: albumArtists[0] || artists[0] || 'Artista Desconocido',
    album: albumObj.name || 'Sencillos',
    year,
    trackNumber: Number(raw.track_number) || 1,
    totalTracks: Number(albumObj.total_tracks) || 1,
    discNumber: Number(raw.disc_number) || 1,
    genre: Array.isArray(albumObj.genres) && albumObj.genres[0] ? albumObj.genres[0] : '',
    isrc: raw.external_ids?.isrc || '',
    durationMs: Number(raw.duration_ms) || 0,
    coverUrl,
    previewUrl: raw.preview_url || null,
    playlistName,
  };
}

async function enrichTrackFromDeezer(
  title: string,
  artist: string,
): Promise<Partial<SpotifyTrackItem>> {
  try {
    const q = encodeURIComponent(`${artist} ${title}`.trim());
    const res = await fetch(`https://api.deezer.com/search?q=${q}&limit=3`);
    if (!res.ok) {
      return {};
    }
    const data = (await res.json()) as {data?: any[]};
    const match = data.data?.[0];
    if (!match) {
      return {};
    }
    let isrc = '';
    let releaseDate = '';
    let trackNumber = 1;
    let totalTracks = 1;
    let genre = '';
    try {
      const detailRes = await fetch(`https://api.deezer.com/track/${match.id}`);
      if (detailRes.ok) {
        const detail = (await detailRes.json()) as any;
        isrc = detail.isrc || '';
        releaseDate = detail.release_date || detail.album?.release_date || '';
        trackNumber = Number(detail.track_position) || 1;
      }
      if (match.album?.id) {
        const albumRes = await fetch(`https://api.deezer.com/album/${match.album.id}`);
        if (albumRes.ok) {
          const albumDetail = (await albumRes.json()) as any;
          totalTracks = Number(albumDetail.nb_tracks) || 1;
          releaseDate = releaseDate || albumDetail.release_date || '';
          genre = albumDetail.genres?.data?.[0]?.name || '';
        }
      }
    } catch {
      // Optional deep metadata enrichment
    }
    return {
      album: match.album?.title || undefined,
      coverUrl: match.album?.cover_xl || match.album?.cover_big || undefined,
      previewUrl: match.preview || undefined,
      isrc: isrc || undefined,
      year: releaseDate ? releaseDate.slice(0, 4) : undefined,
      trackNumber,
      totalTracks,
      genre: genre || undefined,
      durationMs: match.duration ? Number(match.duration) * 1000 : undefined,
    };
  } catch {
    return {};
  }
}

function parseSpotifyUri(input: string): {type: 'track' | 'album' | 'playlist' | 'artist'; id: string} | null {
  const trimmed = input.trim();
  const urlMatch = trimmed.match(
    /open\.spotify\.com\/(?:intl-[a-z-]+\/)?(track|album|playlist|artist)\/([A-Za-z0-9]+)/i,
  );
  if (urlMatch) {
    return {type: urlMatch[1].toLowerCase() as any, id: urlMatch[2]};
  }
  const uriMatch = trimmed.match(/^spotify:(track|album|playlist|artist):([A-Za-z0-9]+)$/i);
  if (uriMatch) {
    return {type: uriMatch[1].toLowerCase() as any, id: uriMatch[2]};
  }
  return null;
}

async function resolvePublicSpotifyEmbed(
  type: 'track' | 'album' | 'playlist' | 'artist',
  id: string,
): Promise<SpotifyCollection> {
  const canonicalUrl = `https://open.spotify.com/${type}/${id}`;
  const embedUrl = `https://open.spotify.com/embed/${type}/${id}`;
  const htmlRes = await fetch(embedUrl, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
      Accept: 'text/html,application/xhtml+xml',
    },
  });

  if (!htmlRes.ok) {
    throw new Error(`No se pudo consultar Spotify público (${htmlRes.status})`);
  }

  const html = await htmlRes.text();
  const nextDataMatch = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/i);

  if (nextDataMatch) {
    try {
      const nextJson = JSON.parse(nextDataMatch[1]);
      const entity = nextJson?.props?.pageProps?.state?.data?.entity;
      if (entity) {
        const entityCover =
          entity.coverArt?.sources?.[0]?.url ||
          entity.visualIdentity?.image?.[0]?.url ||
          '';

        if (type === 'track') {
          const artists = (entity.artists || []).map((a: any) => a.name).filter(Boolean);
          const artistStr = artists.join(', ') || entity.subtitle || 'Artista Desconocido';
          const title = entity.name || entity.title || 'Pista sin título';
          const enriched = await enrichTrackFromDeezer(title, artists[0] || artistStr);
          const item: SpotifyTrackItem = {
            id: entity.id || id,
            spotifyUrl: canonicalUrl,
            title,
            artist: artistStr,
            albumArtist: artists[0] || artistStr,
            album: enriched.album || title,
            year: entity.releaseDate?.isoString?.slice(0, 4) || enriched.year || '',
            trackNumber: enriched.trackNumber || 1,
            totalTracks: enriched.totalTracks || 1,
            discNumber: 1,
            genre: enriched.genre || '',
            isrc: enriched.isrc || '',
            durationMs: Number(entity.duration) || enriched.durationMs || 0,
            coverUrl: entityCover || enriched.coverUrl || '',
            previewUrl: entity.audioPreview?.url || enriched.previewUrl || null,
          };
          return {
            id,
            type,
            name: item.title,
            subtitle: `${item.artist} · ${item.album}`,
            coverUrl: item.coverUrl,
            spotifyUrl: canonicalUrl,
            tracks: [item],
          };
        }

        const rawTrackList: any[] = Array.isArray(entity.trackList) ? entity.trackList : [];
        const collectionTitle = entity.name || entity.title || 'Colección de Spotify';
        const collectionSubtitle =
          entity.subtitle ||
          (type === 'playlist' ? 'Playlist de Spotify' : type === 'album' ? 'Álbum de Spotify' : 'Artista');

        const tracks: SpotifyTrackItem[] = await Promise.all(
          rawTrackList.slice(0, 60).map(async (tr, idx) => {
            const trTitle = tr.title || tr.name || `Pista ${idx + 1}`;
            const trArtist = tr.subtitle || collectionSubtitle || 'Artista Desconocido';
            const trId = tr.uri?.split(':').pop() || `${id}-${idx + 1}`;
            // Enrich first 15 tracks deeply to keep response crisp
            const enriched = idx < 15 ? await enrichTrackFromDeezer(trTitle, trArtist.split(',')[0]) : {};
            return {
              id: trId,
              spotifyUrl: `https://open.spotify.com/track/${trId}`,
              title: trTitle,
              artist: trArtist,
              albumArtist:
                type === 'album'
                  ? collectionSubtitle.split(',')[0].trim()
                  : trArtist.split(',')[0].trim(),
              album:
                type === 'album'
                  ? collectionTitle
                  : enriched.album || collectionTitle,
              year: enriched.year || '',
              trackNumber: idx + 1,
              totalTracks: rawTrackList.length || 1,
              discNumber: 1,
              genre: enriched.genre || '',
              isrc: enriched.isrc || '',
              durationMs: Number(tr.duration) || enriched.durationMs || 0,
              coverUrl: entityCover || enriched.coverUrl || '',
              previewUrl: tr.audioPreview?.url || enriched.previewUrl || null,
              playlistName: type === 'playlist' ? collectionTitle : undefined,
            };
          }),
        );

        return {
          id,
          type,
          name: collectionTitle,
          subtitle: collectionSubtitle,
          coverUrl: entityCover,
          spotifyUrl: canonicalUrl,
          tracks,
        };
      }
    } catch {
      // Fallback to oEmbed below
    }
  }

  // Fallback to Spotify oEmbed
  const oembedRes = await fetch(
    `https://open.spotify.com/oembed?url=${encodeURIComponent(canonicalUrl)}`,
  );
  if (!oembedRes.ok) {
    throw new Error('No se encontraron metadatos públicos para este enlace de Spotify.');
  }
  const oembed = (await oembedRes.json()) as {
    title?: string;
    thumbnail_url?: string;
  };
  const title = oembed.title || 'Contenido de Spotify';
  const enriched = await enrichTrackFromDeezer(title, '');
  const singleTrack: SpotifyTrackItem = {
    id,
    spotifyUrl: canonicalUrl,
    title,
    artist: 'Artista de Spotify',
    albumArtist: 'Artista de Spotify',
    album: enriched.album || title,
    year: enriched.year || '',
    trackNumber: 1,
    totalTracks: 1,
    discNumber: 1,
    genre: enriched.genre || '',
    isrc: enriched.isrc || '',
    durationMs: enriched.durationMs || 0,
    coverUrl: oembed.thumbnail_url || enriched.coverUrl || '',
    previewUrl: enriched.previewUrl || null,
  };
  return {
    id,
    type,
    name: title,
    subtitle: 'Importado desde Spotify',
    coverUrl: singleTrack.coverUrl,
    spotifyUrl: canonicalUrl,
    tracks: [singleTrack],
  };
}

async function prepareCoverJpegBuffer(coverUrl?: string): Promise<{buffer: Buffer; fromRemote: boolean}> {
  if (coverUrl && /^https?:\/\//i.test(coverUrl)) {
    const tmpIn = path.join(os.tmpdir(), `sonora-cover-in-${crypto.randomUUID()}`);
    const tmpOut = path.join(os.tmpdir(), `sonora-cover-out-${crypto.randomUUID()}.jpg`);
    try {
      const res = await fetch(coverUrl);
      if (res.ok) {
        const arrBuf = await res.arrayBuffer();
        fs.writeFileSync(tmpIn, Buffer.from(arrBuf));
        await execFileAsync(
          FFMPEG_BIN,
          ['-y', '-i', tmpIn, '-vf', 'scale=640:640:force_original_aspect_ratio=increase,crop=640:640', '-q:v', '2', tmpOut],
          {timeout: 15_000},
        );
        const jpegBuf = fs.readFileSync(tmpOut);
        return {buffer: jpegBuf, fromRemote: true};
      }
    } catch {
      // Fall back to local default cover
    } finally {
      if (fs.existsSync(tmpIn)) fs.unlinkSync(tmpIn);
      if (fs.existsSync(tmpOut)) fs.unlinkSync(tmpOut);
    }
  }
  if (fs.existsSync(DEFAULT_COVER_PATH)) {
    return {buffer: fs.readFileSync(DEFAULT_COVER_PATH), fromRemote: false};
  }
  return {buffer: Buffer.alloc(0), fromRemote: false};
}

async function probeMp3DurationSeconds(mp3Path: string): Promise<number> {
  try {
    const {stdout} = await execFileAsync(
      FFPROBE_BIN,
      ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', mp3Path],
      {timeout: 10_000},
    );
    const val = parseFloat(stdout.trim());
    return Number.isFinite(val) ? Math.round(val) : 0;
  } catch {
    return 0;
  }
}

async function fetchLyricsFromLrclib(
  title: string,
  artist: string,
  album: string,
  durationSec?: number,
): Promise<string> {
  if (!title || title === 'Pista sin título' || !artist || artist === 'Artista Desconocido') {
    return '';
  }
  const primaryArtist = artist.split(',')[0].trim();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 2500);
  try {
    const params = new URLSearchParams({
      track_name: title,
      artist_name: primaryArtist,
    });
    if (album && album !== 'Sencillos' && album !== 'Capturas') {
      params.set('album_name', album);
    }
    if (durationSec && durationSec > 0) {
      params.set('duration', String(Math.round(durationSec)));
    }
    const res = await fetch(`https://lrclib.net/api/get?${params.toString()}`, {
      signal: controller.signal,
      headers: {'User-Agent': 'SonoraMP3/1.0'},
    });
    if (!res.ok) return '';
    const data = (await res.json()) as {syncedLyrics?: string; plainLyrics?: string};
    return String(data.syncedLyrics || data.plainLyrics || '').trim();
  } catch {
    return '';
  } finally {
    clearTimeout(timer);
  }
}

function buildNodeId3Tags(meta: {
  title: string;
  artist: string;
  albumArtist: string;
  album: string;
  year: string;
  trackNumber: number;
  totalTracks: number;
  discNumber: number;
  genre: string;
  isrc: string;
  comment: string;
  lyrics?: string;
  coverBuffer?: Buffer;
}): NodeID3.Tags {
  const tags: NodeID3.Tags = {
    title: meta.title || 'Pista sin título',
    artist: meta.artist || 'Artista Desconocido',
    album: meta.album || 'Sencillos',
    performerInfo: meta.albumArtist || meta.artist || 'Artista Desconocido',
    year: meta.year ? meta.year.slice(0, 4) : '',
    trackNumber: `${meta.trackNumber || 1}/${meta.totalTracks || 1}`,
    partOfSet: String(meta.discNumber || 1),
    genre: meta.genre || undefined,
    ISRC: meta.isrc || undefined,
    comment: {
      language: 'spa',
      text: meta.comment || 'Convertido con Sonora MP3',
    },
  };

  if (meta.lyrics) {
    tags.unsynchronisedLyrics = {
      language: 'spa',
      text: meta.lyrics,
    };
  }

  if (meta.coverBuffer && meta.coverBuffer.length > 0) {
    tags.image = {
      mime: 'image/jpeg',
      type: {id: 3, name: 'front cover'},
      description: 'Album Cover',
      imageBuffer: meta.coverBuffer,
    };
  }
  return tags;
}

async function startServer() {
  await initAudioBinaries();
  const app = express();
  const upload = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, cb) => cb(null, os.tmpdir()),
      filename: (_req, file, cb) => {
        const ext = path.extname(file.originalname || '') || '.webm';
        cb(null, `sonora-upload-${crypto.randomUUID()}${ext}`);
      },
    }),
    limits: {fileSize: 300 * 1024 * 1024},
  });

  app.use(express.json({limit: '10mb'}));
  app.use(cookieParser());

  // =========================================================================
  // 1. SPOTIFY OAUTH 2.0 ENDPOINTS
  // =========================================================================
  app.get('/api/auth/spotify/status', async (req: Request, res: Response) => {
    dotenv.config({override: true});
    const valid = await getValidUserAccessToken(req);
    res.json({
      configured: isSpotifyConfigured(),
      connected: Boolean(valid),
      isPremium: valid?.session.user.product === 'premium',
      user: valid?.session.user,
      redirectUri: getRedirectUri(req),
    });
  });

  app.post('/api/auth/spotify/reload', (req: Request, res: Response) => {
    dotenv.config({override: true});
    clientCredsCache = null;
    const sid = req.cookies?.sonora_sid as string | undefined;
    if (sid) {
      spotifySessions.delete(sid);
    }
    const {maxAge: _ignoredMaxAge, ...clearOpts} = getSessionCookieOptions(req);
    res.clearCookie('sonora_sid', clearOpts);
    res.json({
      configured: isSpotifyConfigured(),
      connected: false,
      isPremium: false,
      redirectUri: getRedirectUri(req),
    });
  });

  app.get('/api/auth/spotify/token', async (req: Request, res: Response) => {
    const valid = await getValidUserAccessToken(req);
    if (!valid) {
      res.status(401).json({error: 'No autenticado con Spotify'});
      return;
    }
    res.json({
      accessToken: valid.token,
      product: valid.session.user.product || 'free',
    });
  });

  app.get('/api/auth/spotify/url', (req: Request, res: Response) => {
    if (!isSpotifyConfigured()) {
      res.status(400).json({
        error:
          'Faltan SPOTIFY_CLIENT_ID y SPOTIFY_CLIENT_SECRET en las variables de entorno del servidor.',
        redirectUri: getRedirectUri(req),
      });
      return;
    }
    const redirectUri = getRedirectUri(req);
    const state = crypto.randomBytes(16).toString('hex');
    const scopes = [
      'streaming',
      'user-read-private',
      'user-read-email',
      'user-library-read',
      'playlist-read-private',
      'playlist-read-collaborative',
      'user-read-currently-playing',
      'user-read-playback-state',
      'user-modify-playback-state',
    ].join(' ');

    const params = new URLSearchParams({
      client_id: process.env.SPOTIFY_CLIENT_ID!,
      response_type: 'code',
      redirect_uri: redirectUri,
      scope: scopes,
      state,
      show_dialog: 'true',
    });
    res.json({url: `https://accounts.spotify.com/authorize?${params.toString()}`});
  });

  const handleSpotifyCallback = async (req: Request, res: Response) => {
    const code = req.query.code as string | undefined;
    const error = req.query.error as string | undefined;

    if (error || !code) {
      res.status(400).send(`
        <html><body style="background:#121212;color:#fff;font-family:sans-serif;padding:32px;">
          <p>Autorización cancelada o fallida (${error || 'sin código'}).</p>
          <script>setTimeout(() => window.close(), 1500);</script>
        </body></html>
      `);
      return;
    }

    try {
      const redirectUri = getRedirectUri(req);
      const creds = Buffer.from(
        `${process.env.SPOTIFY_CLIENT_ID}:${process.env.SPOTIFY_CLIENT_SECRET}`,
      ).toString('base64');

      const tokenRes = await fetch('https://accounts.spotify.com/api/token', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${creds}`,
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          code,
          redirect_uri: redirectUri,
        }),
      });

      if (!tokenRes.ok) {
        const text = await tokenRes.text();
        throw new Error(`Token exchange failed: ${text}`);
      }

      const tokenJson = (await tokenRes.json()) as {
        access_token: string;
        refresh_token: string;
        expires_in: number;
      };

      const meRes = await fetch('https://api.spotify.com/v1/me', {
        headers: {Authorization: `Bearer ${tokenJson.access_token}`},
      });
      if (!meRes.ok) {
        const meErr = await meRes.text();
        throw new Error(`Spotify /v1/me (${meRes.status}): ${meErr}`);
      }
      const meJson = (await meRes.json()) as any;

      const user: SpotifyUserProfile = {
        id: meJson.id,
        displayName: meJson.display_name || meJson.id || 'Usuario Spotify',
        email: meJson.email,
        avatarUrl: meJson.images?.[0]?.url,
        product: meJson.product,
      };

      const sid = crypto.randomUUID();
      spotifySessions.set(sid, {
        accessToken: tokenJson.access_token,
        refreshToken: tokenJson.refresh_token,
        expiresAt: Date.now() + tokenJson.expires_in * 1000,
        user,
      });

      res.cookie('sonora_sid', sid, getSessionCookieOptions(req));

      res.send(`
        <html>
          <body style="background:#121212;color:#fff;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh;margin:0;">
            <div style="text-align:center;">
              <p style="font-size:16px;margin-bottom:8px;">Conectado con Spotify correctamente.</p>
              <p style="font-size:13px;color:#b3b3b3;">Esta ventana se cerrará automáticamente.</p>
            </div>
            <script>
              if (window.opener) {
                window.opener.postMessage({ type: 'OAUTH_AUTH_SUCCESS' }, '*');
                window.close();
              } else {
                window.location.href = '/';
              }
            </script>
          </body>
        </html>
      `);
    } catch (err: any) {
      res.status(500).send(`
        <html><body style="background:#121212;color:#fff;font-family:sans-serif;padding:32px;">
          <p>Error conectando con Spotify: ${err?.message || 'Error desconocido'}</p>
        </body></html>
      `);
    }
  };

  app.get(['/auth/callback', '/auth/callback/'], handleSpotifyCallback);

  app.post('/api/auth/spotify/logout', (req: Request, res: Response) => {
    const sid = req.cookies?.sonora_sid as string | undefined;
    if (sid) {
      spotifySessions.delete(sid);
    }
    clientCredsCache = null;
    const {maxAge: _ignoredMaxAge, ...clearOpts} = getSessionCookieOptions(req);
    res.clearCookie('sonora_sid', clearOpts);
    res.json({ok: true});
  });

  app.post('/api/spotify/transfer', async (req: Request, res: Response) => {
    const auth = await getValidUserAccessToken(req);
    if (!auth) {
      res.status(401).json({error: 'No autenticado con Spotify'});
      return;
    }
    const deviceId = String(req.body?.deviceId || '').trim();
    if (!deviceId) {
      res.status(400).json({error: 'Falta deviceId.'});
      return;
    }
    try {
      const trRes = await fetch('https://api.spotify.com/v1/me/player', {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${auth.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          device_ids: [deviceId],
          play: false,
        }),
      });
      res.json({ok: trRes.ok || trRes.status === 204, status: trRes.status});
    } catch {
      res.json({ok: false});
    }
  });

  const handleSpotifyPlay = async (req: Request, res: Response) => {
    const auth = await getValidUserAccessToken(req);
    if (!auth) {
      res.status(401).json({error: 'No autenticado con Spotify'});
      return;
    }
    const {deviceId, uris, positionMs} = req.body || {};
    if (!Array.isArray(uris) || uris.length === 0) {
      res.status(400).json({error: 'Se requiere al menos un URI de Spotify.'});
      return;
    }

    const delay = (ms: number) => new Promise((r) => setTimeout(r, ms));
    const cleanDeviceId = deviceId ? String(deviceId).trim() : '';

    const attemptPlay = async () => {
      const targetUrl = cleanDeviceId
        ? `https://api.spotify.com/v1/me/player/play?device_id=${encodeURIComponent(cleanDeviceId)}`
        : 'https://api.spotify.com/v1/me/player/play';
      return fetch(targetUrl, {
        method: 'PUT',
        headers: {
          Authorization: `Bearer ${auth.token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          uris,
          position_ms: Number(positionMs) || 0,
        }),
      });
    };

    try {
      let playRes = await attemptPlay();

      // Spotify Web Playback SDK devices often require an explicit transfer + brief propagation delay
      if (playRes.status === 404 && cleanDeviceId) {
        for (const waitMs of [650, 1100]) {
          await fetch('https://api.spotify.com/v1/me/player', {
            method: 'PUT',
            headers: {
              Authorization: `Bearer ${auth.token}`,
              'Content-Type': 'application/json',
            },
            body: JSON.stringify({
              device_ids: [cleanDeviceId],
              play: false,
            }),
          }).catch(() => {});

          await delay(waitMs);
          playRes = await attemptPlay();
          if (playRes.ok || playRes.status === 204) {
            break;
          }
        }
      }

      if (!playRes.ok && playRes.status !== 204) {
        const errText = await playRes.text();
        if (playRes.status === 404) {
          res.status(404).json({
            error:
              'Spotify no encontró el reproductor web activo (Device not found). Si estás dentro del visor integrado, abre la app en una pestaña nueva del navegador o recarga la página (F5) para activar el reproductor DRM de Spotify.',
            raw: errText,
          });
          return;
        }
        res.status(playRes.status).json({
          error: `Spotify rechazó la reproducción (${playRes.status}): ${errText}`,
        });
        return;
      }
      res.json({ok: true});
    } catch (err: any) {
      res.status(500).json({error: err?.message || 'Error al iniciar reproducción en Spotify'});
    }
  };

  app.post('/api/spotify/play', handleSpotifyPlay);
  app.put('/api/spotify/play', handleSpotifyPlay);

  app.post('/api/spotify/pause', async (req: Request, res: Response) => {
    const auth = await getValidUserAccessToken(req);
    if (!auth) {
      res.status(401).json({error: 'No autenticado con Spotify'});
      return;
    }
    try {
      const deviceId = req.body?.deviceId;
      const targetUrl = deviceId
        ? `https://api.spotify.com/v1/me/player/pause?device_id=${encodeURIComponent(String(deviceId))}`
        : 'https://api.spotify.com/v1/me/player/pause';
      await fetch(targetUrl, {
        method: 'PUT',
        headers: {Authorization: `Bearer ${auth.token}`},
      });
      res.json({ok: true});
    } catch {
      res.json({ok: false});
    }
  });

  async function fetchSpotifyPlayerSnapshot(token: string) {
    const [playerRes, devicesRes] = await Promise.all([
      fetch('https://api.spotify.com/v1/me/player', {
        headers: {Authorization: `Bearer ${token}`},
      }),
      fetch('https://api.spotify.com/v1/me/player/devices', {
        headers: {Authorization: `Bearer ${token}`},
      }),
    ]);

    const playerJson = playerRes.status === 200 ? ((await playerRes.json()) as any) : null;
    const devicesJson = devicesRes.ok ? ((await devicesRes.json()) as any) : {devices: []};

    const devices = Array.isArray(devicesJson.devices)
      ? devicesJson.devices
          .filter((d: any) => d && d.id)
          .map((d: any) => ({
            id: String(d.id),
            name: String(d.name || 'Dispositivo Spotify'),
            type: String(d.type || 'Computer'),
            isActive: Boolean(d.is_active),
            volumePercent: typeof d.volume_percent === 'number' ? d.volume_percent : null,
            supportsVolume: d.supports_volume !== false,
          }))
      : [];

    const activeFromPlayer = playerJson?.device?.id
      ? {
          id: String(playerJson.device.id),
          name: String(playerJson.device.name || 'Dispositivo Spotify'),
          type: String(playerJson.device.type || 'Computer'),
          isActive: true,
          volumePercent:
            typeof playerJson.device.volume_percent === 'number'
              ? playerJson.device.volume_percent
              : null,
          supportsVolume: playerJson.device.supports_volume !== false,
        }
      : null;

    const activeDevice =
      activeFromPlayer || devices.find((d: any) => d.isActive) || devices[0] || null;

    return {
      activeDevice,
      devices,
      shuffleState: Boolean(playerJson?.shuffle_state),
      repeatState: (playerJson?.repeat_state || 'off') as 'off' | 'track' | 'context',
      isPlaying: Boolean(playerJson?.is_playing),
    };
  }

  app.get('/api/spotify/player/state', async (req: Request, res: Response) => {
    const auth = await getValidUserAccessToken(req);
    if (!auth) {
      res.status(401).json({error: 'No autenticado con Spotify'});
      return;
    }
    try {
      const snapshot = await fetchSpotifyPlayerSnapshot(auth.token);
      res.json(snapshot);
    } catch (err: any) {
      res.status(500).json({error: err?.message || 'Error consultando estado de Spotify'});
    }
  });

  app.post('/api/spotify/player/configure', async (req: Request, res: Response) => {
    const auth = await getValidUserAccessToken(req);
    if (!auth) {
      res.status(401).json({error: 'No autenticado con Spotify'});
      return;
    }

    const {deviceId, volumePercent, shuffle, repeat, transfer} = req.body || {};
    const cleanDeviceId = deviceId ? String(deviceId).trim() : '';
    const deviceQs = cleanDeviceId ? `&device_id=${encodeURIComponent(cleanDeviceId)}` : '';
    const applied: string[] = [];
    const warnings: string[] = [];

    try {
      if (transfer && cleanDeviceId) {
        const trRes = await fetch('https://api.spotify.com/v1/me/player', {
          method: 'PUT',
          headers: {
            Authorization: `Bearer ${auth.token}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            device_ids: [cleanDeviceId],
            play: false,
          }),
        });
        if (trRes.ok || trRes.status === 204) {
          applied.push('dispositivo');
        } else if (trRes.status !== 404) {
          warnings.push(`Transferencia de dispositivo (${trRes.status})`);
        }
      }

      if (typeof volumePercent === 'number' && Number.isFinite(volumePercent)) {
        const clampedVol = Math.max(0, Math.min(100, Math.round(volumePercent)));
        const volRes = await fetch(
          `https://api.spotify.com/v1/me/player/volume?volume_percent=${clampedVol}${deviceQs}`,
          {
            method: 'PUT',
            headers: {Authorization: `Bearer ${auth.token}`},
          },
        );
        if (volRes.ok || volRes.status === 204) {
          applied.push(`volumen=${clampedVol}%`);
        } else if (volRes.status !== 404 && volRes.status !== 403) {
          warnings.push(`Volumen (${volRes.status})`);
        }
      }

      if (typeof shuffle === 'boolean') {
        const shRes = await fetch(
          `https://api.spotify.com/v1/me/player/shuffle?state=${shuffle}${deviceQs}`,
          {
            method: 'PUT',
            headers: {Authorization: `Bearer ${auth.token}`},
          },
        );
        if (shRes.ok || shRes.status === 204) {
          applied.push(`aleatorio=${shuffle ? 'on' : 'off'}`);
        } else if (shRes.status !== 404 && shRes.status !== 403) {
          warnings.push(`Aleatorio (${shRes.status})`);
        }
      }

      if (repeat === 'off' || repeat === 'track' || repeat === 'context') {
        const rpRes = await fetch(
          `https://api.spotify.com/v1/me/player/repeat?state=${repeat}${deviceQs}`,
          {
            method: 'PUT',
            headers: {Authorization: `Bearer ${auth.token}`},
          },
        );
        if (rpRes.ok || rpRes.status === 204) {
          applied.push(`repetir=${repeat}`);
        } else if (rpRes.status !== 404 && rpRes.status !== 403) {
          warnings.push(`Repetir (${rpRes.status})`);
        }
      }

      const snapshot = await fetchSpotifyPlayerSnapshot(auth.token);
      res.json({ok: true, applied, warnings, state: snapshot});
    } catch (err: any) {
      res.status(500).json({error: err?.message || 'Error configurando parámetros de Spotify'});
    }
  });

  // =========================================================================
  // 2. SPOTIFY API PROXIES & PUBLIC LINK RESOLVER
  // =========================================================================
  app.get('/api/spotify/me/playlists', async (req: Request, res: Response) => {
    const auth = await getValidUserAccessToken(req);
    if (!auth) {
      res.status(401).json({error: 'No autenticado con Spotify'});
      return;
    }
    try {
      const apiRes = await fetch('https://api.spotify.com/v1/me/playlists?limit=30', {
        headers: {Authorization: `Bearer ${auth.token}`},
      });
      if (!apiRes.ok) {
        const errTxt = await apiRes.text();
        res.status(apiRes.status).json({error: errTxt || 'Error cargando playlists de Spotify'});
        return;
      }
      const data = (await apiRes.json()) as {items?: any[]};
      const playlists = (data.items || []).map((pl) => ({
        id: pl.id,
        name: pl.name,
        owner: pl.owner?.display_name || 'Spotify',
        trackCount: pl.tracks?.total || 0,
        coverUrl: pl.images?.[0]?.url || '',
        spotifyUrl: pl.external_urls?.spotify || `https://open.spotify.com/playlist/${pl.id}`,
      }));
      res.json({playlists});
    } catch (err: any) {
      res.status(500).json({error: err?.message || 'Error al cargar playlists'});
    }
  });

  app.get('/api/spotify/me/tracks', async (req: Request, res: Response) => {
    const auth = await getValidUserAccessToken(req);
    if (!auth) {
      res.status(401).json({error: 'No autenticado con Spotify'});
      return;
    }
    try {
      const apiRes = await fetch('https://api.spotify.com/v1/me/tracks?limit=50', {
        headers: {Authorization: `Bearer ${auth.token}`},
      });
      if (!apiRes.ok) {
        const errTxt = await apiRes.text();
        res.status(apiRes.status).json({error: errTxt || 'Error cargando Tus Me Gusta'});
        return;
      }
      const data = (await apiRes.json()) as {items?: any[]};
      const tracks = (data.items || [])
        .map((item) => item.track)
        .filter(Boolean)
        .map((tr) => mapSpotifyApiTrack(tr, tr.album, 'Tus Me Gusta'));

      const collection: SpotifyCollection = {
        id: 'liked-songs',
        type: 'playlist',
        name: 'Tus Me Gusta',
        subtitle: `${tracks.length} canciones guardadas en tu cuenta`,
        coverUrl: tracks[0]?.coverUrl || '',
        spotifyUrl: 'https://open.spotify.com/collection/tracks',
        tracks,
      };
      res.json(collection);
    } catch (err: any) {
      res.status(500).json({error: err?.message || 'Error al cargar tus Me Gusta'});
    }
  });

  app.get('/api/spotify/me/currently-playing', async (req: Request, res: Response) => {
    const auth = await getValidUserAccessToken(req);
    if (!auth) {
      res.status(401).json({error: 'No autenticado con Spotify'});
      return;
    }
    try {
      const apiRes = await fetch('https://api.spotify.com/v1/me/player/currently-playing', {
        headers: {Authorization: `Bearer ${auth.token}`},
      });
      if (apiRes.status === 204) {
        res.json({isPlaying: false, track: null});
        return;
      }
      if (!apiRes.ok) {
        res.json({isPlaying: false, track: null});
        return;
      }
      const data = (await apiRes.json()) as any;
      if (!data.item) {
        res.json({isPlaying: false, track: null});
        return;
      }
      res.json({
        isPlaying: Boolean(data.is_playing),
        progressMs: Number(data.progress_ms) || 0,
        track: mapSpotifyApiTrack(data.item),
      });
    } catch {
      res.json({isPlaying: false, track: null});
    }
  });

  app.get('/api/spotify/search', async (req: Request, res: Response) => {
    const q = String(req.query.q || '').trim();
    if (!q) {
      res.status(400).json({error: 'Introduce un término de búsqueda'});
      return;
    }

    const userAuth = await getValidUserAccessToken(req);
    const token = userAuth?.token || (await getSpotifyClientCredentialsToken());

    if (token) {
      try {
        const apiRes = await fetch(
          `https://api.spotify.com/v1/search?q=${encodeURIComponent(q)}&type=track&limit=25`,
          {headers: {Authorization: `Bearer ${token}`}},
        );
        if (apiRes.ok) {
          const data = (await apiRes.json()) as any;
          const tracks = (data.tracks?.items || []).map((tr: any) => mapSpotifyApiTrack(tr));
          const collection: SpotifyCollection = {
            id: `search-${q}`,
            type: 'search',
            name: `Resultados para "${q}"`,
            subtitle: `${tracks.length} pistas encontradas en Spotify`,
            coverUrl: tracks[0]?.coverUrl || '',
            spotifyUrl: `https://open.spotify.com/search/${encodeURIComponent(q)}`,
            tracks,
          };
          res.json(collection);
          return;
        }
      } catch {
        // Fall back to public catalog search below
      }
    }

    // Real public catalog search via Deezer API when Spotify API credentials are not configured
    try {
      const dzRes = await fetch(`https://api.deezer.com/search?q=${encodeURIComponent(q)}&limit=20`);
      if (!dzRes.ok) {
        throw new Error('Error en búsqueda pública');
      }
      const dzJson = (await dzRes.json()) as {data?: any[]};
      const tracks: SpotifyTrackItem[] = (dzJson.data || []).map((item, idx) => ({
        id: String(item.id),
        spotifyUrl: `https://open.spotify.com/search/${encodeURIComponent(`${item.artist?.name || ''} ${item.title || ''}`)}`,
        title: item.title || `Pista ${idx + 1}`,
        artist: item.artist?.name || 'Artista Desconocido',
        albumArtist: item.artist?.name || 'Artista Desconocido',
        album: item.album?.title || 'Sencillos',
        year: '',
        trackNumber: idx + 1,
        totalTracks: dzJson.data?.length || 1,
        discNumber: 1,
        genre: '',
        isrc: '',
        durationMs: (Number(item.duration) || 0) * 1000,
        coverUrl: item.album?.cover_xl || item.album?.cover_big || '',
        previewUrl: item.preview || null,
      }));
      const collection: SpotifyCollection = {
        id: `search-${q}`,
        type: 'search',
        name: `Resultados para "${q}"`,
        subtitle: `${tracks.length} pistas con previsualización y metadatos listos`,
        coverUrl: tracks[0]?.coverUrl || '',
        spotifyUrl: `https://open.spotify.com/search/${encodeURIComponent(q)}`,
        tracks,
      };
      res.json(collection);
    } catch (err: any) {
      res.status(500).json({error: err?.message || 'Error al buscar música'});
    }
  });

  app.post('/api/spotify/resolve', async (req: Request, res: Response) => {
    const url = String(req.body?.url || '').trim();
    const parsed = parseSpotifyUri(url);
    if (!parsed) {
      res.status(400).json({
        error:
          'Enlace no válido. Pega una URL de Spotify (canción, álbum, playlist o artista).',
      });
      return;
    }

    const userAuth = await getValidUserAccessToken(req);
    const token = userAuth?.token || (await getSpotifyClientCredentialsToken());

    if (token) {
      try {
        if (parsed.type === 'track') {
          const r = await fetch(`https://api.spotify.com/v1/tracks/${parsed.id}`, {
            headers: {Authorization: `Bearer ${token}`},
          });
          if (r.ok) {
            const tr = await r.json();
            const mapped = mapSpotifyApiTrack(tr);
            res.json({
              id: parsed.id,
              type: 'track',
              name: mapped.title,
              subtitle: `${mapped.artist} · ${mapped.album}`,
              coverUrl: mapped.coverUrl,
              spotifyUrl: mapped.spotifyUrl,
              tracks: [mapped],
            } satisfies SpotifyCollection);
            return;
          }
        } else if (parsed.type === 'album') {
          const r = await fetch(`https://api.spotify.com/v1/albums/${parsed.id}`, {
            headers: {Authorization: `Bearer ${token}`},
          });
          if (r.ok) {
            const alb = (await r.json()) as any;
            const tracks = (alb.tracks?.items || []).map((tr: any) =>
              mapSpotifyApiTrack(tr, alb),
            );
            res.json({
              id: parsed.id,
              type: 'album',
              name: alb.name,
              subtitle: `${(alb.artists || []).map((a: any) => a.name).join(', ')} · ${(alb.release_date || '').slice(0, 4)}`,
              coverUrl: alb.images?.[0]?.url || '',
              spotifyUrl: alb.external_urls?.spotify || url,
              tracks,
            } satisfies SpotifyCollection);
            return;
          }
        } else if (parsed.type === 'playlist') {
          const r = await fetch(`https://api.spotify.com/v1/playlists/${parsed.id}`, {
            headers: {Authorization: `Bearer ${token}`},
          });
          if (r.ok) {
            const pl = (await r.json()) as any;
            const plName = pl.name || 'Playlist de Spotify';
            const tracks = (pl.tracks?.items || [])
              .map((it: any, idx: number) => {
                if (!it.track) return null;
                const mapped = mapSpotifyApiTrack(it.track, it.track.album, plName);
                mapped.trackNumber = idx + 1;
                mapped.totalTracks = pl.tracks?.items?.length || mapped.totalTracks;
                return mapped;
              })
              .filter(Boolean) as SpotifyTrackItem[];
            res.json({
              id: parsed.id,
              type: 'playlist',
              name: plName,
              subtitle: `Playlist de ${pl.owner?.display_name || 'Spotify'} · ${tracks.length} canciones`,
              coverUrl: pl.images?.[0]?.url || tracks[0]?.coverUrl || '',
              spotifyUrl: pl.external_urls?.spotify || url,
              tracks,
            } satisfies SpotifyCollection);
            return;
          }
        } else if (parsed.type === 'artist') {
          const [artRes, topRes] = await Promise.all([
            fetch(`https://api.spotify.com/v1/artists/${parsed.id}`, {
              headers: {Authorization: `Bearer ${token}`},
            }),
            fetch(`https://api.spotify.com/v1/artists/${parsed.id}/top-tracks?market=ES`, {
              headers: {Authorization: `Bearer ${token}`},
            }),
          ]);
          if (artRes.ok && topRes.ok) {
            const art = (await artRes.json()) as any;
            const top = (await topRes.json()) as any;
            const tracks = (top.tracks || []).map((tr: any) => mapSpotifyApiTrack(tr));
            res.json({
              id: parsed.id,
              type: 'artist',
              name: art.name,
              subtitle: `Éxitos principales · ${(art.genres || []).slice(0, 2).join(', ') || 'Artista'}`,
              coverUrl: art.images?.[0]?.url || tracks[0]?.coverUrl || '',
              spotifyUrl: art.external_urls?.spotify || url,
              tracks,
            } satisfies SpotifyCollection);
            return;
          }
        }
      } catch {
        // Fall back to public embed resolver below
      }
    }

    try {
      const collection = await resolvePublicSpotifyEmbed(parsed.type, parsed.id);
      res.json(collection);
    } catch (err: any) {
      res.status(502).json({
        error: err?.message || 'No se pudo resolver el enlace de Spotify.',
      });
    }
  });

  // =========================================================================
  // 3. REAL AUDIO -> MP3 (320k/V0) & M4A (AAC 320k HD / ALAC LOSSLESS) + TAGS
  // =========================================================================
  app.post('/api/upload/chunk', upload.single('chunk'), async (req: Request, res: Response) => {
    const chunkPath = req.file?.path || '';
    try {
      const uploadId = String(req.body?.uploadId || '').trim();
      const chunkIndex = Number(req.body?.chunkIndex);
      const rawExt = String(req.body?.uploadExt || '.wav').trim().toLowerCase();
      const safeExt = /^\.[a-z0-9]{1,8}$/.test(rawExt) ? rawExt : '.wav';

      if (!/^[a-f0-9-]{16,64}$/i.test(uploadId)) {
        res.status(400).json({error: 'Identificador de subida inválido.'});
        return;
      }
      if (!chunkPath || !Number.isInteger(chunkIndex) || chunkIndex < 0) {
        res.status(400).json({error: 'Fragmento de audio inválido.'});
        return;
      }

      const assembledPath = path.join(os.tmpdir(), `sonora-upload-assembled-${uploadId}${safeExt}`);
      const chunkBuf = fs.readFileSync(chunkPath);
      if (chunkIndex === 0) {
        fs.writeFileSync(assembledPath, chunkBuf);
      } else {
        fs.appendFileSync(assembledPath, chunkBuf);
      }

      res.json({ok: true, chunkIndex, receivedBytes: chunkBuf.length});
    } catch (err: any) {
      res.status(500).json({error: err?.message || 'Error guardando fragmento de audio.'});
    } finally {
      if (chunkPath && fs.existsSync(chunkPath)) {
        fs.unlinkSync(chunkPath);
      }
    }
  });

  app.post('/api/convert', upload.single('audio'), async (req: Request, res: Response) => {
    let tempInputPath = req.file?.path || '';
    const tempCoverPath = path.join(os.tmpdir(), `sonora-cover-${crypto.randomUUID()}.jpg`);
    let tempOutputPath = '';

    try {
      const body = req.body || {};
      const title = String(body.title || 'Pista sin título').trim();
      const artist = String(body.artist || 'Artista Desconocido').trim();
      const albumArtist = String(body.albumArtist || artist).trim();
      const album = String(body.album || 'Sencillos').trim();
      const year = String(body.year || '').trim().slice(0, 4);
      const trackNumber = Number(body.trackNumber) || 1;
      const totalTracks = Number(body.totalTracks) || 1;
      const discNumber = Number(body.discNumber) || 1;
      const genre = String(body.genre || '').trim();
      const isrc = String(body.isrc || '').trim();
      const comment = String(body.comment || 'Capturado y etiquetado con Sonora MP3').trim();
      const playlistName = String(body.playlistName || 'Importados').trim();
      const spotifyUrl = String(body.spotifyUrl || '').trim();
      const coverUrl = String(body.coverUrl || '').trim();
      const audioPreset = (String(body.audioPreset || body.quality || 'mp3-320') as AudioPreset);
      const dynamicsMode = String(body.dynamicsMode || 'original') === 'peak-headroom' ? 'peak-headroom' : 'original';
      const captureSource = (body.captureSource || 'tab-capture') as LibraryTrack['captureSource'];
      const previewUrl = String(body.previewUrl || '').trim();
      const uploadId = String(body.uploadId || '').trim();
      const rawUploadExt = String(body.uploadExt || '.wav').trim().toLowerCase();
      const safeUploadExt = /^\.[a-z0-9]{1,8}$/.test(rawUploadExt) ? rawUploadExt : '.wav';

      const outputFormat: OutputFormat =
        audioPreset === 'flac-lossless'
          ? 'flac'
          : audioPreset === 'm4a-aac-320' || audioPreset === 'm4a-alac'
            ? 'm4a'
            : 'mp3';
      tempOutputPath = path.join(os.tmpdir(), `sonora-out-${crypto.randomUUID()}.${outputFormat}`);

      if (!tempInputPath && uploadId && /^[a-f0-9-]{16,64}$/i.test(uploadId)) {
        const assembledPath = path.join(
          os.tmpdir(),
          `sonora-upload-assembled-${uploadId}${safeUploadExt}`,
        );
        if (fs.existsSync(assembledPath)) {
          tempInputPath = assembledPath;
        }
      }

      if (!tempInputPath) {
        if (!previewUrl || !/^https?:\/\//i.test(previewUrl)) {
          res.status(400).json({
            error: 'No se recibió audio para convertir. Graba una captura o adjunta un archivo de audio.',
          });
          return;
        }
        const dlPath = path.join(os.tmpdir(), `sonora-stream-${crypto.randomUUID()}.audio`);
        const audioRes = await fetch(previewUrl);
        if (!audioRes.ok) {
          throw new Error(`No se pudo descargar el audio fuente (${audioRes.status})`);
        }
        const buf = Buffer.from(await audioRes.arrayBuffer());
        fs.writeFileSync(dlPath, buf);
        tempInputPath = dlPath;
      }

      // Optional pure-linear headroom gain (measures max_volume without any compressor/limiter)
      let audioFilterChain = 'aresample=resampler=soxr:precision=28';
      if (dynamicsMode === 'peak-headroom') {
        try {
          const probe = await execFileAsync(
            FFMPEG_BIN,
            ['-i', tempInputPath, '-af', 'volumedetect', '-f', 'null', '-'],
            {timeout: 30_000},
          );
          const detectText = `${probe.stderr || ''}\n${probe.stdout || ''}`;
          const maxVolMatch = detectText.match(/max_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/i);
          if (maxVolMatch) {
            const maxVolDb = parseFloat(maxVolMatch[1]);
            if (Number.isFinite(maxVolDb) && maxVolDb < -0.5 && maxVolDb > -36) {
              const boostDb = Math.min(18, Number((-0.3 - maxVolDb).toFixed(2)));
              if (boostDb > 0.2) {
                audioFilterChain = `volume=${boostDb}dB,${audioFilterChain}`;
              }
            }
          }
        } catch {
          // Proceed with untouched signal if volumedetect fails
        }
      }

      const inputDurationSec = await probeMp3DurationSeconds(tempInputPath);
      const [{buffer: coverBuffer, fromRemote}, lyricsText] = await Promise.all([
        prepareCoverJpegBuffer(coverUrl),
        fetchLyricsFromLrclib(title, artist, album, inputDurationSec),
      ]);
      if (coverBuffer.length > 0) {
        fs.writeFileSync(tempCoverPath, coverBuffer);
      }

      let bitrateLabel = '320 kbps CBR';
      let sampleRateHz = 48000;

      if (outputFormat === 'flac') {
        bitrateLabel = 'FLAC 24-bit Lossless';
        sampleRateHz = 48000;

        const ffArgs: string[] = ['-y', '-i', tempInputPath];
        if (coverBuffer.length > 0) {
          ffArgs.push('-i', tempCoverPath, '-map', '0:a', '-map', '1:v');
        } else {
          ffArgs.push('-vn');
        }
        ffArgs.push(
          '-af',
          audioFilterChain,
          '-c:a',
          'flac',
          '-compression_level',
          '8',
          '-sample_fmt',
          's32',
          '-bits_per_raw_sample:a',
          '24',
          '-ar',
          '48000',
          '-ac',
          '2',
        );
        if (coverBuffer.length > 0) {
          ffArgs.push('-c:v', 'mjpeg', '-disposition:v:0', 'attached_pic');
        }
        ffArgs.push(
          '-metadata',
          `title=${title}`,
          '-metadata',
          `artist=${artist}`,
          '-metadata',
          `album_artist=${albumArtist}`,
          '-metadata',
          `album=${album}`,
          '-metadata',
          `track=${trackNumber}/${totalTracks}`,
          '-metadata',
          `disc=${discNumber}`,
          '-metadata',
          `comment=${comment}`,
        );
        if (year) ffArgs.push('-metadata', `date=${year}`);
        if (genre) ffArgs.push('-metadata', `genre=${genre}`);
        if (isrc) ffArgs.push('-metadata', `isrc=${isrc}`);
        if (lyricsText) ffArgs.push('-metadata', `lyrics=${lyricsText}`);
        ffArgs.push(tempOutputPath);

        await execFileAsync(FFMPEG_BIN, ffArgs, {timeout: 120_000});
      } else if (outputFormat === 'm4a') {
        const isAlac = audioPreset === 'm4a-alac';
        bitrateLabel = isAlac ? 'ALAC Lossless' : 'AAC 320 kbps HD';
        sampleRateHz = 48000;

        const ffArgs: string[] = ['-y', '-i', tempInputPath];
        if (coverBuffer.length > 0) {
          ffArgs.push('-i', tempCoverPath, '-map', '0:a', '-map', '1:v');
        } else {
          ffArgs.push('-vn');
        }
        ffArgs.push(
          '-af',
          audioFilterChain,
          '-c:a',
          isAlac ? 'alac' : 'aac',
          ...(isAlac ? [] : ['-aac_coder', 'twoloop', '-cutoff', '20000', '-b:a', '320k']),
          '-ar',
          '48000',
          '-ac',
          '2',
        );
        if (coverBuffer.length > 0) {
          ffArgs.push('-c:v', 'mjpeg', '-disposition:v:0', 'attached_pic');
        }
        ffArgs.push(
          '-metadata',
          `title=${title}`,
          '-metadata',
          `artist=${artist}`,
          '-metadata',
          `album_artist=${albumArtist}`,
          '-metadata',
          `album=${album}`,
          '-metadata',
          `track=${trackNumber}/${totalTracks}`,
          '-metadata',
          `disc=${discNumber}`,
          '-metadata',
          `comment=${comment}`,
        );
        if (year) ffArgs.push('-metadata', `date=${year}`);
        if (genre) ffArgs.push('-metadata', `genre=${genre}`);
        if (lyricsText) ffArgs.push('-metadata', `lyrics=${lyricsText}`);
        ffArgs.push('-movflags', '+faststart', tempOutputPath);

        await execFileAsync(FFMPEG_BIN, ffArgs, {timeout: 120_000});
      } else {
        const isV0 = audioPreset === ('mp3-v0' as AudioPreset) || (audioPreset as string) === 'v0';
        const is256 = (audioPreset as string) === '256k';
        const qualityArgs = isV0
          ? ['-q:a', '0']
          : is256
            ? ['-b:a', '256k']
            : ['-b:a', '320k', '-cutoff', '20500'];
        sampleRateHz = isV0 ? 44100 : 48000;
        bitrateLabel = isV0
          ? 'VBR V0 (~245 kbps)'
          : is256
            ? '256 kbps CBR'
            : '320 kbps CBR';

        await execFileAsync(
          FFMPEG_BIN,
          [
            '-y',
            '-i',
            tempInputPath,
            '-vn',
            '-af',
            audioFilterChain,
            '-acodec',
            'libmp3lame',
            '-compression_level',
            '0',
            ...qualityArgs,
            '-ar',
            String(sampleRateHz),
            '-ac',
            '2',
            '-joint_stereo',
            '1',
            '-id3v2_version',
            '3',
            tempOutputPath,
          ],
          {timeout: 120_000},
        );

        const id3Tags = buildNodeId3Tags({
          title,
          artist,
          albumArtist,
          album,
          year,
          trackNumber,
          totalTracks,
          discNumber,
          genre,
          isrc,
          comment,
          lyrics: lyricsText,
          coverBuffer,
        });

        const writeOk = NodeID3.write(id3Tags, tempOutputPath);
        if (writeOk !== true) {
          throw new Error('Error al escribir encabezados ID3v2.3 en el archivo MP3.');
        }
      }

      const manifest = readManifest();
      const orgMode = (body.organizationMode as OrganizationMode) || manifest.organizationMode;
      const basePath = computeRelativePath(
        {title, artist, albumArtist, album, trackNumber, playlistName, outputFormat},
        orgMode,
      );
      const finalDest = resolveUniqueDiskPath(basePath.relativePath);
      fs.mkdirSync(path.dirname(finalDest.absPath), {recursive: true});
      fs.copyFileSync(tempOutputPath, finalDest.absPath);

      const stats = fs.statSync(finalDest.absPath);
      const durationSec = await probeMp3DurationSeconds(finalDest.absPath);

      const newTrack: LibraryTrack = {
        id: crypto.randomUUID(),
        title,
        artist,
        albumArtist,
        album,
        year,
        trackNumber,
        totalTracks,
        discNumber,
        genre,
        isrc,
        comment,
        playlistName,
        spotifyUrl,
        coverUrl: fromRemote ? coverUrl : '/src/assets/images/default_album_cover_1795087988671.jpg',
        hasEmbeddedCover: coverBuffer.length > 0,
        hasLyrics: Boolean(lyricsText),
        outputFormat,
        bitrateLabel,
        sampleRateHz,
        durationSec,
        fileSizeBytes: stats.size,
        relativePath: finalDest.relativePath,
        folderPath: finalDest.folderPath,
        fileName: finalDest.fileName,
        captureSource,
        createdAt: new Date().toISOString(),
      };

      manifest.tracks.unshift(newTrack);
      writeManifest(manifest);

      res.json({track: newTrack});
    } catch (err: any) {
      res.status(500).json({
        error: err?.message || 'Error al convertir y etiquetar el archivo de audio.',
      });
    } finally {
      if (tempInputPath && fs.existsSync(tempInputPath)) fs.unlinkSync(tempInputPath);
      if (tempOutputPath && fs.existsSync(tempOutputPath)) fs.unlinkSync(tempOutputPath);
      if (fs.existsSync(tempCoverPath)) fs.unlinkSync(tempCoverPath);
    }
  });

  // =========================================================================
  // 4. ORGANIZED LIBRARY, REORGANIZATION, ID3 RE-TAGGING, STREAMING & ZIP
  // =========================================================================
  app.get('/api/library', (_req: Request, res: Response) => {
    const manifest = readManifest();
    writeManifest(manifest);
    res.json(manifest);
  });

  app.post('/api/library/reorganize', (req: Request, res: Response) => {
    const mode = req.body?.mode as OrganizationMode;
    if (!['artist-album', 'artist', 'album', 'playlist'].includes(mode)) {
      res.status(400).json({error: 'Modo de organización inválido.'});
      return;
    }
    const manifest = readManifest();
    manifest.organizationMode = mode;

    for (const track of manifest.tracks) {
      const currentAbs = path.join(FILES_DIR, ...track.relativePath.split('/'));
      if (!fs.existsSync(currentAbs)) continue;

      const targetBase = computeRelativePath(track, mode);
      const resolved = resolveUniqueDiskPath(targetBase.relativePath, currentAbs);
      if (path.resolve(resolved.absPath) !== path.resolve(currentAbs)) {
        fs.mkdirSync(path.dirname(resolved.absPath), {recursive: true});
        fs.renameSync(currentAbs, resolved.absPath);
      }
      track.relativePath = resolved.relativePath;
      track.folderPath = resolved.folderPath;
      track.fileName = resolved.fileName;
    }

    removeEmptyDirs(FILES_DIR);
    writeManifest(manifest);
    res.json(manifest);
  });

  app.patch('/api/library/:id', async (req: Request, res: Response) => {
    const manifest = readManifest();
    const idx = manifest.tracks.findIndex((t) => t.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({error: 'Pista no encontrada en la biblioteca.'});
      return;
    }

    const existing = manifest.tracks[idx];
    const currentAbs = path.join(FILES_DIR, ...existing.relativePath.split('/'));
    if (!fs.existsSync(currentAbs)) {
      res.status(404).json({error: 'Archivo MP3 no encontrado en disco.'});
      return;
    }

    const updated: LibraryTrack = {
      ...existing,
      title: String(req.body.title ?? existing.title).trim() || existing.title,
      artist: String(req.body.artist ?? existing.artist).trim() || existing.artist,
      albumArtist: String(req.body.albumArtist ?? existing.albumArtist).trim() || existing.albumArtist,
      album: String(req.body.album ?? existing.album).trim() || existing.album,
      year: String(req.body.year ?? existing.year).trim().slice(0, 4),
      trackNumber: Number(req.body.trackNumber ?? existing.trackNumber) || 1,
      totalTracks: Number(req.body.totalTracks ?? existing.totalTracks) || 1,
      discNumber: Number(req.body.discNumber ?? existing.discNumber) || 1,
      genre: String(req.body.genre ?? existing.genre).trim(),
      isrc: String(req.body.isrc ?? existing.isrc).trim(),
      comment: String(req.body.comment ?? existing.comment).trim(),
      playlistName: String(req.body.playlistName ?? existing.playlistName).trim() || 'Importados',
      coverUrl: String(req.body.coverUrl ?? existing.coverUrl).trim() || existing.coverUrl,
    };

    try {
      if (existing.outputFormat === 'm4a' || existing.outputFormat === 'flac') {
        const ext = existing.outputFormat;
        const tmpRemux = path.join(os.tmpdir(), `sonora-remux-${crypto.randomUUID()}.${ext}`);
        const tmpCover = path.join(os.tmpdir(), `sonora-remux-cov-${crypto.randomUUID()}.jpg`);
        try {
          const ffArgs: string[] = ['-y', '-i', currentAbs];
          const updateCover = Boolean(req.body.coverUrl && req.body.coverUrl !== existing.coverUrl);
          if (updateCover) {
            const prepared = await prepareCoverJpegBuffer(updated.coverUrl);
            if (prepared.buffer.length > 0) {
              fs.writeFileSync(tmpCover, prepared.buffer);
              updated.hasEmbeddedCover = true;
              ffArgs.push('-i', tmpCover, '-map', '0:a', '-map', '1:v', '-c:a', 'copy', '-c:v', 'mjpeg', '-disposition:v:0', 'attached_pic');
            } else {
              ffArgs.push('-map', '0', '-c', 'copy');
            }
          } else {
            ffArgs.push('-map', '0', '-c', 'copy');
          }
          ffArgs.push(
            '-metadata',
            `title=${updated.title}`,
            '-metadata',
            `artist=${updated.artist}`,
            '-metadata',
            `album_artist=${updated.albumArtist}`,
            '-metadata',
            `album=${updated.album}`,
            '-metadata',
            `track=${updated.trackNumber}/${updated.totalTracks}`,
            '-metadata',
            `disc=${updated.discNumber}`,
            '-metadata',
            `comment=${updated.comment}`,
            '-metadata',
            `date=${updated.year}`,
            '-metadata',
            `genre=${updated.genre}`,
          );
          if (ext === 'm4a') {
            ffArgs.push('-movflags', '+faststart');
          }
          ffArgs.push(tmpRemux);
          await execFileAsync(FFMPEG_BIN, ffArgs, {timeout: 30_000});
          fs.copyFileSync(tmpRemux, currentAbs);
        } finally {
          if (fs.existsSync(tmpRemux)) fs.unlinkSync(tmpRemux);
          if (fs.existsSync(tmpCover)) fs.unlinkSync(tmpCover);
        }
      } else {
        let coverBuffer: Buffer | undefined;
        if (req.body.coverUrl && req.body.coverUrl !== existing.coverUrl) {
          const prepared = await prepareCoverJpegBuffer(updated.coverUrl);
          coverBuffer = prepared.buffer;
          updated.hasEmbeddedCover = coverBuffer.length > 0;
        } else {
          const currentTags = NodeID3.read(currentAbs);
          if (currentTags?.image && typeof currentTags.image === 'object' && 'imageBuffer' in currentTags.image) {
            coverBuffer = currentTags.image.imageBuffer;
          }
        }

        const id3Tags = buildNodeId3Tags({
          title: updated.title,
          artist: updated.artist,
          albumArtist: updated.albumArtist,
          album: updated.album,
          year: updated.year,
          trackNumber: updated.trackNumber,
          totalTracks: updated.totalTracks,
          discNumber: updated.discNumber,
          genre: updated.genre,
          isrc: updated.isrc,
          comment: updated.comment,
          coverBuffer,
        });

        const ok = NodeID3.write(id3Tags, currentAbs);
        if (ok !== true) {
          throw new Error('No se pudieron actualizar las etiquetas ID3.');
        }
      }

      const targetBase = computeRelativePath(updated, manifest.organizationMode);
      const resolved = resolveUniqueDiskPath(targetBase.relativePath, currentAbs);
      if (path.resolve(resolved.absPath) !== path.resolve(currentAbs)) {
        fs.mkdirSync(path.dirname(resolved.absPath), {recursive: true});
        fs.renameSync(currentAbs, resolved.absPath);
        removeEmptyDirs(FILES_DIR);
      }

      updated.relativePath = resolved.relativePath;
      updated.folderPath = resolved.folderPath;
      updated.fileName = resolved.fileName;
      updated.fileSizeBytes = fs.statSync(resolved.absPath).size;

      manifest.tracks[idx] = updated;
      writeManifest(manifest);
      res.json({track: updated});
    } catch (err: any) {
      res.status(500).json({error: err?.message || 'Error al actualizar etiquetas.'});
    }
  });

  app.delete('/api/library/:id', (req: Request, res: Response) => {
    const manifest = readManifest();
    const idx = manifest.tracks.findIndex((t) => t.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({error: 'Pista no encontrada.'});
      return;
    }
    const target = manifest.tracks[idx];
    const absPath = path.join(FILES_DIR, ...target.relativePath.split('/'));
    if (fs.existsSync(absPath)) {
      fs.unlinkSync(absPath);
      removeEmptyDirs(FILES_DIR);
    }
    manifest.tracks.splice(idx, 1);
    writeManifest(manifest);
    res.json({ok: true});
  });

  app.get('/api/library/:id/stream', (req: Request, res: Response) => {
    const manifest = readManifest();
    const track = manifest.tracks.find((t) => t.id === req.params.id);
    if (!track) {
      res.status(404).end();
      return;
    }
    const absPath = path.join(FILES_DIR, ...track.relativePath.split('/'));
    if (!fs.existsSync(absPath)) {
      res.status(404).end();
      return;
    }
    const stat = fs.statSync(absPath);
    const total = stat.size;
    const range = req.headers.range;
    const contentType =
      track.outputFormat === 'flac'
        ? 'audio/flac'
        : track.outputFormat === 'm4a'
          ? 'audio/mp4'
          : 'audio/mpeg';

    if (range) {
      const parts = range.replace(/bytes=/, '').split('-');
      const start = parseInt(parts[0], 10);
      const end = parts[1] ? parseInt(parts[1], 10) : total - 1;
      const chunksize = end - start + 1;
      res.writeHead(206, {
        'Content-Range': `bytes ${start}-${end}/${total}`,
        'Accept-Ranges': 'bytes',
        'Content-Length': chunksize,
        'Content-Type': contentType,
      });
      fs.createReadStream(absPath, {start, end}).pipe(res);
    } else {
      res.writeHead(200, {
        'Content-Length': total,
        'Content-Type': contentType,
        'Accept-Ranges': 'bytes',
      });
      fs.createReadStream(absPath).pipe(res);
    }
  });

  app.get('/api/library/:id/info', (req: Request, res: Response) => {
    const manifest = readManifest();
    const track = manifest.tracks.find((t) => t.id === req.params.id);
    if (!track) {
      res.status(404).json({error: 'Pista no encontrada.'});
      return;
    }
    const absPath = path.join(FILES_DIR, ...track.relativePath.split('/'));
    if (!fs.existsSync(absPath)) {
      res.status(404).json({error: 'Archivo de audio no encontrado.'});
      return;
    }
    const stat = fs.statSync(absPath);
    res.json({
      id: track.id,
      fileName: track.fileName,
      outputFormat: track.outputFormat,
      fileSizeBytes: stat.size,
    });
  });

  app.get('/api/library/:id/download', (req: Request, res: Response) => {
    const manifest = readManifest();
    const track = manifest.tracks.find((t) => t.id === req.params.id);
    if (!track) {
      res.status(404).json({error: 'Pista no encontrada.'});
      return;
    }
    const absPath = path.join(FILES_DIR, ...track.relativePath.split('/'));
    if (!fs.existsSync(absPath)) {
      res.status(404).json({error: 'Archivo de audio no encontrado.'});
      return;
    }

    if (req.query.chunkStart !== undefined) {
      const stat = fs.statSync(absPath);
      const total = stat.size;
      const start = Math.max(0, Number(req.query.chunkStart) || 0);
      const requestedEnd =
        req.query.chunkEnd !== undefined
          ? Number(req.query.chunkEnd)
          : start + 10 * 1024 * 1024 - 1;
      const maxSliceEnd = start + 16 * 1024 * 1024 - 1;
      const end = Math.min(total - 1, Number.isFinite(requestedEnd) ? requestedEnd : total - 1, maxSliceEnd);
      if (start >= total || end < start) {
        res.status(416).json({error: 'Rango de descarga inválido.'});
        return;
      }
      const len = end - start + 1;
      res.writeHead(200, {
        'Content-Type': 'application/octet-stream',
        'Content-Length': len,
        'X-Total-Bytes': String(total),
        'Cache-Control': 'no-store',
      });
      fs.createReadStream(absPath, {start, end}).pipe(res);
      return;
    }

    res.download(absPath, track.fileName);
  });

  const preparedZipExports = new Map<string, {zipPath: string; fileName: string; totalBytes: number}>();

  app.post('/api/library/export-zip/prepare', async (req: Request, res: Response) => {
    try {
      const folderFilter = String(req.body?.folder || '').trim();
      const manifest = readManifest();
      const tracks = folderFilter
        ? manifest.tracks.filter(
            (t) => t.folderPath === folderFilter || t.folderPath.startsWith(`${folderFilter}/`),
          )
        : manifest.tracks;

      if (tracks.length === 0) {
        res.status(400).json({error: 'No hay canciones para exportar en esta carpeta.'});
        return;
      }

      const zip = new JSZip();
      for (const track of tracks) {
        const absPath = path.join(FILES_DIR, ...track.relativePath.split('/'));
        if (fs.existsSync(absPath)) {
          zip.file(track.relativePath, fs.readFileSync(absPath));
        }
      }

      const zipBuffer = await zip.generateAsync({
        type: 'nodebuffer',
        compression: 'STORE',
      });

      const zipId = crypto.randomUUID();
      const zipPath = path.join(os.tmpdir(), `sonora-export-${zipId}.zip`);
      fs.writeFileSync(zipPath, zipBuffer);

      const fileName = folderFilter
        ? `${sanitizeSegment(folderFilter.replace(/\//g, ' - '), 'Sonora-MP3')}.zip`
        : 'Sonora-MP3-Biblioteca.zip';

      preparedZipExports.set(zipId, {
        zipPath,
        fileName,
        totalBytes: zipBuffer.length,
      });

      setTimeout(() => {
        const entry = preparedZipExports.get(zipId);
        if (entry) {
          preparedZipExports.delete(zipId);
          if (fs.existsSync(entry.zipPath)) fs.unlinkSync(entry.zipPath);
        }
      }, 10 * 60 * 1000).unref?.();

      res.json({zipId, fileName, totalBytes: zipBuffer.length});
    } catch (err: any) {
      res.status(500).json({error: err?.message || 'Error preparando el archivo ZIP.'});
    }
  });

  app.get('/api/library/export-zip/chunk/:zipId', (req: Request, res: Response) => {
    const zipId = String(req.params.zipId || '');
    const entry = preparedZipExports.get(zipId);
    if (!entry || !fs.existsSync(entry.zipPath)) {
      res.status(404).json({error: 'Exportación ZIP expirada o no encontrada.'});
      return;
    }

    const total = entry.totalBytes;
    const start = Math.max(0, Number(req.query.chunkStart) || 0);
    const requestedEnd =
      req.query.chunkEnd !== undefined
        ? Number(req.query.chunkEnd)
        : start + 10 * 1024 * 1024 - 1;
    const end = Math.min(
      total - 1,
      Number.isFinite(requestedEnd) ? requestedEnd : total - 1,
      start + 16 * 1024 * 1024 - 1,
    );
    if (start >= total || end < start) {
      res.status(416).json({error: 'Rango de descarga inválido.'});
      return;
    }

    const len = end - start + 1;
    res.writeHead(200, {
      'Content-Type': 'application/octet-stream',
      'Content-Length': len,
      'X-Total-Bytes': String(total),
      'Cache-Control': 'no-store',
    });
    const stream = fs.createReadStream(entry.zipPath, {start, end});
    stream.on('end', () => {
      if (end + 1 >= total) {
        preparedZipExports.delete(zipId);
        if (fs.existsSync(entry.zipPath)) fs.unlinkSync(entry.zipPath);
      }
    });
    stream.pipe(res);
  });

  app.get('/api/library/export-zip', async (req: Request, res: Response) => {
    const folderFilter = String(req.query.folder || '').trim();
    const manifest = readManifest();
    const tracks = folderFilter
      ? manifest.tracks.filter(
          (t) =>
            t.folderPath === folderFilter || t.folderPath.startsWith(`${folderFilter}/`),
        )
      : manifest.tracks;

    if (tracks.length === 0) {
      res.status(400).json({error: 'No hay canciones para exportar en esta carpeta.'});
      return;
    }

    const zip = new JSZip();
    for (const track of tracks) {
      const absPath = path.join(FILES_DIR, ...track.relativePath.split('/'));
      if (fs.existsSync(absPath)) {
        zip.file(track.relativePath, fs.readFileSync(absPath));
      }
    }

    const zipBuffer = await zip.generateAsync({
      type: 'nodebuffer',
      compression: 'STORE',
    });

    const zipName = folderFilter
      ? `${sanitizeSegment(folderFilter.replace(/\//g, ' - '), 'Sonora-MP3')}.zip`
      : `Sonora-MP3-Biblioteca.zip`;

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="${zipName}"`);
    res.send(zipBuffer);
  });

  // Ensure unknown /api/* routes and Express/Multer errors always return JSON (never HTML)
  app.all('/api/*', (_req: Request, res: Response) => {
    res.status(404).json({error: 'Ruta de API no encontrada.'});
  });

  app.use('/api', (err: any, _req: Request, res: Response, _next: NextFunction) => {
    if (res.headersSent) return;
    const status =
      typeof err?.status === 'number'
        ? err.status
        : typeof err?.statusCode === 'number'
          ? err.statusCode
          : err?.name === 'MulterError'
            ? 400
            : 500;
    const message =
      err?.code === 'LIMIT_FILE_SIZE'
        ? 'El archivo de audio supera el límite permitido (300 MB).'
        : err?.message || 'Error interno en el servidor.';
    res.status(status).json({error: message});
  });

  const httpServer = http.createServer(app);

  // =========================================================================
  // 5. VITE MIDDLEWARE / PRODUCTION STATIC ASSETS
  // =========================================================================
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: {
        middlewareMode: {server: httpServer},
        ws: {server: httpServer},
        allowedHosts: true,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Sonora MP3 server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
