export type OrganizationMode = 'artist-album' | 'artist' | 'album' | 'playlist';

export type OutputFormat = 'mp3' | 'm4a' | 'flac';

export type AudioPreset = 'mp3-320' | 'mp3-v0' | 'm4a-aac-320' | 'm4a-alac' | 'flac-lossless';

export interface SpotifyTrackItem {
  id: string;
  spotifyUrl: string;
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
  durationMs: number;
  coverUrl: string;
  previewUrl?: string | null;
  playlistName?: string;
}

export interface SpotifyCollection {
  id: string;
  type: 'track' | 'album' | 'playlist' | 'artist' | 'search';
  name: string;
  subtitle: string;
  coverUrl: string;
  spotifyUrl: string;
  tracks: SpotifyTrackItem[];
}

export interface SpotifyUserProfile {
  id: string;
  displayName: string;
  email?: string;
  avatarUrl?: string;
  product?: string;
}

export interface SpotifyAuthStatus {
  configured: boolean;
  connected: boolean;
  isPremium?: boolean;
  user?: SpotifyUserProfile;
  redirectUri: string;
}

export interface LibraryTrack {
  id: string;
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
  playlistName: string;
  spotifyUrl: string;
  coverUrl: string;
  hasEmbeddedCover: boolean;
  hasLyrics?: boolean;
  outputFormat: OutputFormat;
  bitrateLabel: string;
  sampleRateHz: number;
  durationSec: number;
  fileSizeBytes: number;
  relativePath: string;
  folderPath: string;
  fileName: string;
  captureSource: 'tab-capture' | 'audio-upload' | 'preview-stream';
  createdAt: string;
}

export type QueueItemStatus =
  | 'waiting'
  | 'capturing'
  | 'encoding'
  | 'done'
  | 'error';

export type DynamicsMode = 'original' | 'peak-headroom';

export type CaptureSourceMode = 'sdk' | 'desktop';

export interface SpotifyDeviceItem {
  id: string;
  name: string;
  type: string;
  isActive: boolean;
  volumePercent: number | null;
  supportsVolume: boolean;
}

export interface SpotifyPlayerState {
  activeDevice: SpotifyDeviceItem | null;
  devices: SpotifyDeviceItem[];
  shuffleState: boolean;
  repeatState: 'off' | 'track' | 'context';
  isPlaying: boolean;
}

export interface DownloadQueueItem {
  queueId: string;
  track: SpotifyTrackItem;
  status: QueueItemStatus;
  progress: number;
  elapsedSec: number;
  modeLabel: string;
  error?: string;
  libraryTrack?: LibraryTrack;
}
