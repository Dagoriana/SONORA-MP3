import type {AudioPreset, LibraryTrack, OrganizationMode} from '../types';

export const DEFAULT_COVER_URL = '/src/assets/images/default_album_cover_1795087988671.jpg';
export const HERO_BANNER_URL = '/src/assets/images/studio_vinyl_hero_1795087989141.jpg';

export const AUDIO_PRESETS: {
  id: AudioPreset;
  format: 'mp3' | 'm4a';
  shortLabel: string;
  detailLabel: string;
}[] = [
  {
    id: 'mp3-320',
    format: 'mp3',
    shortLabel: 'MP3 320k',
    detailLabel: 'MP3 320 kbps CBR · 48 kHz · ID3v2.3',
  },
  {
    id: 'm4a-aac-320',
    format: 'm4a',
    shortLabel: 'M4A HD 320k',
    detailLabel: 'M4A AAC 320 kbps · 48 kHz · Metadatos MP4',
  },
  {
    id: 'm4a-alac',
    format: 'm4a',
    shortLabel: 'M4A Lossless',
    detailLabel: 'M4A ALAC Sin pérdida · 48 kHz · Metadatos MP4',
  },
  {
    id: 'mp3-v0',
    format: 'mp3',
    shortLabel: 'MP3 V0',
    detailLabel: 'MP3 VBR V0 · 44.1 kHz · ID3v2.3',
  },
];

export function getPresetMeta(preset: AudioPreset) {
  return AUDIO_PRESETS.find((p) => p.id === preset) || AUDIO_PRESETS[0];
}

export function formatDurationMs(ms?: number): string {
  if (!ms || !Number.isFinite(ms) || ms <= 0) return '0:00';
  const totalSec = Math.round(ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatDurationSec(sec?: number): string {
  if (!sec || !Number.isFinite(sec) || sec <= 0) return '0:00';
  const totalSec = Math.round(sec);
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

export function formatFileSize(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return '0 KB';
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(0)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export interface FolderSummary {
  folderPath: string;
  label: string;
  parentLabel?: string;
  trackCount: number;
  totalBytes: number;
  coverUrl: string;
}

export function buildFolderSummaries(tracks: LibraryTrack[]): FolderSummary[] {
  const map = new Map<string, FolderSummary>();
  for (const track of tracks) {
    const key = track.folderPath || 'Biblioteca';
    const existing = map.get(key);
    if (existing) {
      existing.trackCount += 1;
      existing.totalBytes += track.fileSizeBytes;
    } else {
      const parts = key.split('/').filter(Boolean);
      const label = parts[parts.length - 1] || key;
      const parentLabel = parts.length > 1 ? parts.slice(0, -1).join(' / ') : undefined;
      map.set(key, {
        folderPath: key,
        label,
        parentLabel,
        trackCount: 1,
        totalBytes: track.fileSizeBytes,
        coverUrl: track.coverUrl,
      });
    }
  }
  return Array.from(map.values()).sort((a, b) => a.folderPath.localeCompare(b.folderPath));
}

export function getOrganizationLabel(mode: OrganizationMode): string {
  switch (mode) {
    case 'artist-album':
      return 'Artista / Álbum';
    case 'artist':
      return 'Artista';
    case 'album':
      return 'Álbum';
    case 'playlist':
      return 'Playlist';
  }
}

export async function readApiJson<T = any>(
  res: Response,
  fallbackError = 'Error de comunicación con el servidor.',
): Promise<T> {
  const contentType = res.headers.get('content-type') || '';
  const text = await res.text();

  if (!text) {
    if (!res.ok) {
      throw new Error(`${fallbackError} (HTTP ${res.status})`);
    }
    return {} as T;
  }

  const trimmed = text.trim();
  const looksLikeHtml =
    contentType.includes('text/html') ||
    trimmed.startsWith('<!') ||
    trimmed.startsWith('<html');

  if (looksLikeHtml) {
    if (res.status === 413) {
      throw new Error(
        'El archivo de audio supera el límite de transferencia del servidor (32 MB). Usa MP3 o comprime la pista antes de subirla.',
      );
    }
    if (res.status === 403) {
      throw new Error(
        'El servidor de vista previa bloqueó la petición (HTTP 403). Recarga la página completa desde AI Studio (F5) o abre la app en una pestaña nueva.',
      );
    }
    if (res.status === 502 || res.status === 503 || res.status === 504) {
      throw new Error(
        `El servidor tardó demasiado en responder (HTTP ${res.status}). Intenta de nuevo en unos segundos.`,
      );
    }
    const titleMatch = trimmed.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const htmlTitle = titleMatch ? titleMatch[1].replace(/\s+/g, ' ').trim() : '';
    let endpointInfo = '';
    try {
      const parsedUrl = new URL(res.url || window.location.href);
      endpointInfo =
        parsedUrl.origin !== window.location.origin
          ? parsedUrl.origin + parsedUrl.pathname
          : parsedUrl.pathname;
    } catch {
      endpointInfo = res.url || '';
    }

    if (
      res.redirected ||
      /accounts\.google|sign in|iniciar sesión|ai studio/i.test(`${endpointInfo} ${htmlTitle}`)
    ) {
      throw new Error(
        `La sesión de vista previa expiró o redirigió la petición (${endpointInfo || 'auth'}). Recarga la página completa (F5) e inténtalo de nuevo.`,
      );
    }

    const detail = [
      `HTTP ${res.status}`,
      endpointInfo || null,
      htmlTitle ? `"${htmlTitle}"` : null,
    ]
      .filter(Boolean)
      .join(' · ');

    throw new Error(
      `El servidor devolvió una respuesta HTML inesperada (${detail}). Recarga la página e inténtalo de nuevo.`,
    );
  }

  let data: any;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(
      res.ok ? fallbackError : `${fallbackError} (HTTP ${res.status})`,
    );
  }

  if (!res.ok) {
    throw new Error(data?.error || `${fallbackError} (HTTP ${res.status})`);
  }

  return data as T;
}

export async function apiFetchJson<T = any>(
  input: string,
  init: RequestInit = {},
  fallbackError = 'Error de comunicación con el servidor.',
): Promise<T> {
  const headers = new Headers(init.headers || {});
  if (!headers.has('Accept')) {
    headers.set('Accept', 'application/json');
  }
  if (!headers.has('X-Requested-With')) {
    headers.set('X-Requested-With', 'XMLHttpRequest');
  }

  const res = await fetch(input, {
    credentials: 'same-origin',
    cache: 'no-store',
    ...init,
    headers,
  });

  return readApiJson<T>(res, fallbackError);
}

const SINGLE_REQUEST_MAX_BYTES = 16 * 1024 * 1024;
const CHUNK_SIZE_BYTES = 10 * 1024 * 1024;

export async function uploadAudioAndConvert<T = any>(
  fileOrBlob: Blob,
  fileName: string,
  fields: Record<string, string>,
  fallbackError = 'Error al codificar el audio.',
): Promise<T> {
  if (fileOrBlob.size <= SINGLE_REQUEST_MAX_BYTES) {
    const fd = new FormData();
    fd.append('audio', fileOrBlob, fileName);
    for (const [k, v] of Object.entries(fields)) {
      fd.append(k, v);
    }
    return apiFetchJson<T>('/api/convert', {method: 'POST', body: fd}, fallbackError);
  }

  const uploadId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now().toString(16)}-${Math.random().toString(16).slice(2)}-${Math.random().toString(16).slice(2)}`.slice(
          0,
          36,
        );
  const rawExt = fileName.includes('.') ? `.${fileName.split('.').pop()!.toLowerCase()}` : '.wav';
  const uploadExt = /^\.[a-z0-9]{1,8}$/.test(rawExt) ? rawExt : '.wav';
  const totalChunks = Math.ceil(fileOrBlob.size / CHUNK_SIZE_BYTES);

  for (let chunkIndex = 0; chunkIndex < totalChunks; chunkIndex++) {
    const start = chunkIndex * CHUNK_SIZE_BYTES;
    const end = Math.min(fileOrBlob.size, start + CHUNK_SIZE_BYTES);
    const chunkBlob = fileOrBlob.slice(start, end);

    const chunkForm = new FormData();
    chunkForm.append('uploadId', uploadId);
    chunkForm.append('chunkIndex', String(chunkIndex));
    chunkForm.append('totalChunks', String(totalChunks));
    chunkForm.append('uploadExt', uploadExt);
    chunkForm.append('chunk', chunkBlob, `chunk-${chunkIndex}${uploadExt}`);

    await apiFetchJson(
      '/api/upload/chunk',
      {method: 'POST', body: chunkForm},
      `Error enviando fragmento ${chunkIndex + 1}/${totalChunks}.`,
    );
  }

  return apiFetchJson<T>(
    '/api/convert',
    {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({
        ...fields,
        uploadId,
        uploadExt,
      }),
    },
    fallbackError,
  );
}
