import {
  Check,
  Clock,
  Crosshair,
  Download,
  Link2,
  ListPlus,
  Loader2,
  Music2,
  Play,
} from 'lucide-react';
import {useState} from 'react';
import type {
  AudioPreset,
  CaptureSourceMode,
  DownloadQueueItem,
  DynamicsMode,
  LibraryTrack,
  OrganizationMode,
  SpotifyCollection,
  SpotifyPlayerState,
  SpotifyTrackItem,
} from '../types';
import {formatDurationMs} from '../utils/format';
import {CaptureStudio} from './CaptureStudio';
import {CoverArt} from './CoverArt';
import {SpotifyParamsPanel} from './SpotifyParamsPanel';

interface SpotifyExplorerProps {
  collection: SpotifyCollection | null;
  loadingCollection: boolean;
  onResolveOrSearch: (queryOrUrl: string) => Promise<void>;
  armedTrack: SpotifyTrackItem | null;
  onArmTrack: (track: SpotifyTrackItem) => void;
  audioPreset: AudioPreset;
  onChangePreset: (p: AudioPreset) => void;
  dynamicsMode: DynamicsMode;
  onChangeDynamicsMode: (mode: DynamicsMode) => void;
  captureSourceMode: CaptureSourceMode;
  onChangeCaptureSourceMode: (mode: CaptureSourceMode) => void;
  organizationMode: OrganizationMode;
  spotifyConnected: boolean;
  isPremium: boolean;
  sdkReady: boolean;
  sdkDeviceId: string | null;
  playerState: SpotifyPlayerState | null;
  loadingPlayerState: boolean;
  applyingSpotifyParams: boolean;
  spotifyAutoConfigured: boolean;
  onRefreshPlayerState: () => Promise<void>;
  onConfigurePlayer: (opts: {
    deviceId?: string;
    volumePercent?: number;
    shuffle?: boolean;
    repeat?: 'off' | 'track' | 'context';
    transfer?: boolean;
  }) => Promise<void>;
  onApplyOptimalProfile: () => Promise<void>;
  onConnectSpotify: () => void;
  onShowOAuthConfig: () => void;
  onTrackConverted: (track: LibraryTrack) => void;
  onPlayPreview: (track: SpotifyTrackItem) => void;
  activeStreamId?: string;
  queue: DownloadQueueItem[];
  onDownloadTrackNow: (track: SpotifyTrackItem) => void;
  onAddToQueue: (track: SpotifyTrackItem) => void;
  onDownloadCollectionAll: (tracks: SpotifyTrackItem[], startNow: boolean) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

const QUICK_SEARCH_PRESETS = [
  'Daft Punk Random Access Memories',
  'Soda Stereo Canción Animal',
  'Tame Impala Currents',
  'Rosalía Motomami',
];

export function SpotifyExplorer({
  collection,
  loadingCollection,
  onResolveOrSearch,
  armedTrack,
  onArmTrack,
  audioPreset,
  onChangePreset,
  dynamicsMode,
  onChangeDynamicsMode,
  captureSourceMode,
  onChangeCaptureSourceMode,
  organizationMode,
  spotifyConnected,
  isPremium,
  sdkReady,
  sdkDeviceId,
  playerState,
  loadingPlayerState,
  applyingSpotifyParams,
  spotifyAutoConfigured,
  onRefreshPlayerState,
  onConfigurePlayer,
  onApplyOptimalProfile,
  onConnectSpotify,
  onShowOAuthConfig,
  onTrackConverted,
  onPlayPreview,
  activeStreamId,
  queue,
  onDownloadTrackNow,
  onAddToQueue,
  onDownloadCollectionAll,
  onNotify,
}: SpotifyExplorerProps) {
  const [inputVal, setInputVal] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputVal.trim()) return;
    await onResolveOrSearch(inputVal.trim());
  };

  const withPlaylistContext = (tr: SpotifyTrackItem): SpotifyTrackItem => ({
    ...tr,
    playlistName:
      tr.playlistName ||
      (collection?.type === 'playlist' ? collection.name : tr.album),
  });

  const getQueueState = (trackId: string) =>
    queue.find((q) => q.track.id === trackId && q.status !== 'error');

  return (
    <div className="space-y-6 pb-8">
      {/* BASIC Text-Mode Command Hero */}
      <section className="relative rounded-none overflow-hidden border-2 border-white/25 bg-[#121212]">
        <div className="absolute inset-0 retro-crt-scanlines pointer-events-none" />

        <div className="relative z-10 p-6 sm:p-8 max-w-4xl">
          <p className="text-xs font-medium text-[#1DB954] tracking-wide mb-2">
            Spotify Premium HD · MP3 320 kbps y M4A AAC / ALAC Lossless · Metadatos Completos
          </p>
          <h1 className="font-display text-xl sm:text-3xl font-bold text-white tracking-wide text-balance">
            Convierte música de Spotify a MP3 o M4A HD
          </h1>
          <p className="text-xs sm:text-sm text-neutral-300 mt-2.5 max-w-2xl leading-relaxed">
            Inicia sesión con Spotify Premium para capturar pistas completas a 48 kHz en MP3 320
            kbps, M4A AAC 320 kbps HD o M4A ALAC Lossless, o convierte archivos locales al instante
            sin reproducir.
          </p>

          <form onSubmit={handleSubmit} className="mt-5 flex flex-col sm:flex-row gap-2.5">
            <div className="relative flex-1 flex items-center bg-[#121212] border-2 border-white/25 focus-within:border-[#1DB954] rounded-none transition-colors">
              <span
                className="pl-3.5 pr-1 font-mono text-sm font-bold text-[#1DB954] select-none shrink-0"
                aria-hidden="true"
              >
                &gt;
              </span>
              <input
                type="text"
                value={inputVal}
                onChange={(e) => setInputVal(e.target.value)}
                placeholder="Pega una URL de Spotify (open.spotify.com/...) o busca canción/artista..."
                className="w-full bg-transparent px-2 py-2.5 text-xs sm:text-sm text-white placeholder:text-neutral-500 outline-none"
                aria-label="Enlace de Spotify o búsqueda de música"
              />
            </div>
            <button
              type="submit"
              disabled={loadingCollection || !inputVal.trim()}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-none bg-[#1DB954] hover:bg-[#1ED760] disabled:opacity-50 text-black text-xs sm:text-sm font-bold transition-colors whitespace-nowrap shrink-0 border-2 border-black shadow-[2px_2px_0_#FFFFFF] active:translate-x-[1px] active:translate-y-[1px] active:shadow-none"
            >
              {loadingCollection ? (
                <>
                  <Loader2 size={15} className="animate-spin" />
                  <span>Importando...</span>
                </>
              ) : (
                <>
                  <Link2 size={15} />
                  <span>Cargar música</span>
                </>
              )}
            </button>
          </form>

          <div className="mt-3.5 flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-neutral-400">
            <span className="text-[#1DB954]">Atajos:</span>
            {QUICK_SEARCH_PRESETS.map((term) => (
              <button
                key={term}
                type="button"
                onClick={() => {
                  setInputVal(term);
                  onResolveOrSearch(term);
                }}
                className="text-neutral-300 hover:text-[#1DB954] hover:underline transition-colors"
              >
                [{term}]
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Spotify Premium Quality Notice when not logged in as Premium */}
      {(!spotifyConnected || !isPremium) && (
        <section className="bg-[#181818] border-2 border-white/15 rounded-none px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs sm:text-sm font-semibold text-white">
              {spotifyConnected
                ? 'Cuenta gratuita conectada: se requiere Spotify Premium para pistas completas'
                : 'Inicia sesión con Spotify Premium para descargas completas de máxima calidad'}
            </p>
            <p className="text-xs text-neutral-400 leading-relaxed">
              Sin una cuenta Spotify Premium conectada, la API pública solo entrega fragmentos
              de 30 segundos (o debes capturar manualmente el audio desde la pestaña de Spotify).
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onShowOAuthConfig}
              className="px-3 py-2 rounded-none bg-[#121212] hover:bg-[#242424] border-2 border-white/20 text-xs font-medium text-neutral-300 hover:text-white transition-colors whitespace-nowrap"
            >
              Ver Redirect URI
            </button>
            <button
              type="button"
              onClick={onConnectSpotify}
              className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-none bg-[#1DB954] hover:bg-[#1ED760] text-black text-xs font-bold transition-colors whitespace-nowrap shadow-[2px_2px_0_#FFFFFF]"
            >
              <Music2 size={14} />
              <span>Conectar Spotify Premium</span>
            </button>
          </div>
        </section>
      )}

      {/* Spotify Live Playback & Quality Parameters (visible when connected) */}
      <SpotifyParamsPanel
        spotifyConnected={spotifyConnected}
        isPremium={isPremium}
        sdkReady={sdkReady}
        sdkDeviceId={sdkDeviceId}
        captureSourceMode={captureSourceMode}
        onChangeCaptureSourceMode={onChangeCaptureSourceMode}
        playerState={playerState}
        loadingState={loadingPlayerState}
        applyingParams={applyingSpotifyParams}
        autoConfigured={spotifyAutoConfigured}
        dynamicsMode={dynamicsMode}
        onChangeDynamicsMode={onChangeDynamicsMode}
        onRefreshState={onRefreshPlayerState}
        onConfigurePlayer={onConfigurePlayer}
        onApplyOptimalProfile={onApplyOptimalProfile}
      />

      {/* Capture Studio */}
      <CaptureStudio
        armedTrack={armedTrack}
        collectionTracks={collection?.tracks || []}
        onUpdateArmedTrack={onArmTrack}
        audioPreset={audioPreset}
        onChangePreset={onChangePreset}
        dynamicsMode={dynamicsMode}
        captureSourceMode={captureSourceMode}
        onChangeCaptureSourceMode={onChangeCaptureSourceMode}
        organizationMode={organizationMode}
        spotifyConnected={spotifyConnected}
        onTrackConverted={onTrackConverted}
        onNotify={onNotify}
      />

      {/* Imported Collection / Search Tracklist */}
      {loadingCollection ? (
        <section className="bg-[#181818] border-2 border-white/15 rounded-none p-6 space-y-3">
          <div className="h-6 w-56 bg-white/[0.08] rounded-none animate-pulse" />
          {[0, 1, 2, 3, 4].map((row) => (
            <div key={row} className="h-11 w-full bg-white/[0.04] rounded-none animate-pulse" />
          ))}
        </section>
      ) : collection ? (
        <section className="bg-[#181818] border-2 border-white/20 rounded-none overflow-hidden">
          <div className="p-6 flex flex-col lg:flex-row lg:items-end justify-between gap-4 border-b-2 border-white/10 bg-[#121212]">
            <div className="flex items-center gap-4 min-w-0">
              <CoverArt
                src={collection.coverUrl}
                alt={collection.name}
                className="w-20 h-20 rounded-none border-2 border-white/20"
                iconSize={32}
              />
              <div className="min-w-0">
                <p className="text-xs font-medium text-[#1DB954]">
                  {collection.type === 'album'
                    ? 'Álbum de Spotify'
                    : collection.type === 'playlist'
                      ? 'Playlist de Spotify'
                      : collection.type === 'track'
                        ? 'Canción de Spotify'
                        : collection.type === 'artist'
                          ? 'Artista de Spotify'
                          : 'Resultados del catálogo'}
                </p>
                <h2 className="font-display text-lg sm:text-2xl font-bold text-white truncate mt-0.5">
                  {collection.name}
                </h2>
                <p className="text-xs text-neutral-400 mt-1">
                  {collection.subtitle} ·{' '}
                  <span className="font-mono tabular-nums text-neutral-200">
                    {collection.tracks.length} pistas
                  </span>
                </p>
              </div>
            </div>

            {collection.tracks.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() =>
                    onDownloadCollectionAll(collection.tracks.map(withPlaylistContext), false)
                  }
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-none bg-[#242424] hover:bg-[#2e2e2e] border-2 border-white/20 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  <ListPlus size={14} />
                  <span>Añadir todo a lista de espera</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onDownloadCollectionAll(collection.tracks.map(withPlaylistContext), true)
                  }
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-none bg-[#1DB954] hover:bg-[#1ED760] text-black text-xs font-bold transition-colors whitespace-nowrap shadow-[2px_2px_0_#FFFFFF]"
                >
                  <Download size={14} />
                  <span>Bajar todo ({collection.tracks.length})</span>
                </button>
              </div>
            )}
          </div>

          <div className="hidden md:flex items-center gap-3 px-4 sm:px-5 py-2.5 border-b-2 border-white/10 text-[11px] font-semibold text-[#1DB954] bg-black/40">
            <span className="w-8 font-mono shrink-0">#</span>
            <span className="flex-1 min-w-0">Título</span>
            <span className="hidden xl:block w-44 shrink-0">Álbum</span>
            <span className="hidden 2xl:block w-40 shrink-0">Metadatos ID3</span>
            <span className="w-16 text-right font-mono shrink-0">Duración</span>
            <span className="w-60 text-right shrink-0">Descargar / Espera</span>
          </div>

          <div className="divide-y divide-white/[0.06]">
            {collection.tracks.map((tr, index) => {
              const enrichedTrack = withPlaylistContext(tr);
              const isArmed = armedTrack?.id === tr.id;
              const queueEntry = getQueueState(tr.id);
              const isPlayingPreview = activeStreamId === `preview-${tr.id}`;
              const canDirectOrPremium = Boolean(tr.previewUrl) || (spotifyConnected && isPremium);

              return (
                <div
                  key={`${tr.id}-${index}`}
                  className={`px-3 sm:px-5 py-3 flex flex-col md:flex-row md:items-center gap-2.5 md:gap-3 transition-colors min-w-0 ${
                    isArmed ? 'bg-[#1DB954]/10' : 'hover:bg-white/[0.04]'
                  }`}
                >
                  {/* Track Identity (Index + Cover + Title/Artist) */}
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <span className="w-6 sm:w-8 font-mono text-xs text-neutral-500 tabular-nums shrink-0">
                      {String(tr.trackNumber || index + 1).padStart(2, '0')}
                    </span>
                    <CoverArt
                      src={tr.coverUrl}
                      alt={tr.title}
                      className="w-10 h-10 rounded-none border border-white/15 shrink-0"
                      iconSize={16}
                    />
                    <div className="min-w-0 flex-1">
                      <p
                        className={`text-xs sm:text-sm font-medium truncate ${
                          isPlayingPreview ? 'text-[#1DB954]' : 'text-white'
                        }`}
                        title={tr.title}
                      >
                        {tr.title}
                      </p>
                      <p className="text-xs text-neutral-400 truncate" title={`${tr.artist} · ${tr.album}`}>
                        {tr.artist}
                        <span className="xl:hidden text-neutral-500"> · {tr.album}</span>
                      </p>
                    </div>
                    <span className="md:hidden font-mono text-[11px] text-neutral-400 tabular-nums shrink-0">
                      {formatDurationMs(tr.durationMs)}
                    </span>
                  </div>

                  {/* Album (Wide viewports) */}
                  <div
                    className="hidden xl:block w-44 text-xs text-neutral-300 truncate shrink-0"
                    title={tr.album}
                  >
                    {tr.album}
                  </div>

                  {/* ID3 Metadata (Extra-wide viewports) */}
                  <div className="hidden 2xl:block w-40 text-xs text-neutral-500 truncate shrink-0">
                    {tr.year || '—'} · <span className="font-mono">{tr.isrc || 'ID3 auto'}</span>
                  </div>

                  {/* Duration */}
                  <div className="hidden md:block w-16 text-right font-mono text-xs text-neutral-400 tabular-nums shrink-0">
                    {formatDurationMs(tr.durationMs)}
                  </div>

                  {/* Actions — always visible */}
                  <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0 md:w-60 pl-9 md:pl-0">
                    {tr.previewUrl && (
                      <button
                        type="button"
                        onClick={() => onPlayPreview(tr)}
                        className={`p-1.5 rounded-none border transition-colors ${
                          isPlayingPreview
                            ? 'text-[#1DB954] bg-[#1DB954]/15 border-[#1DB954]/60'
                            : 'text-neutral-400 hover:text-white border-transparent hover:border-white/20 hover:bg-white/[0.06]'
                        }`}
                        title="Escuchar previsualización"
                        aria-label={`Escuchar ${tr.title}`}
                      >
                        <Play size={14} fill="currentColor" />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        onArmTrack(enrichedTrack);
                        onNotify(`"${tr.title}" lista en el estudio de captura.`);
                      }}
                      className={`p-1.5 rounded-none border transition-colors ${
                        isArmed
                          ? 'text-[#1DB954] bg-[#1DB954]/15 border-[#1DB954]/60'
                          : 'text-neutral-400 hover:text-white border-transparent hover:border-white/20 hover:bg-white/[0.06]'
                      }`}
                      title="Armar en estudio de captura manual"
                      aria-label={`Armar ${tr.title}`}
                    >
                      <Crosshair size={14} />
                    </button>

                    {queueEntry ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-none border border-[#1DB954]/40 bg-[#121212] text-xs font-medium text-neutral-200 whitespace-nowrap">
                        {queueEntry.status === 'done' ? (
                          <>
                            <Check size={12} className="text-[#1DB954]" />
                            <span>Descargada</span>
                          </>
                        ) : queueEntry.status === 'capturing' ||
                          queueEntry.status === 'encoding' ? (
                          <>
                            <Loader2 size={12} className="animate-spin text-[#1DB954]" />
                            <span>Bajando...</span>
                          </>
                        ) : (
                          <>
                            <Clock size={12} className="text-[#1DB954]" />
                            <span>En lista</span>
                          </>
                        )}
                      </span>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => onAddToQueue(enrichedTrack)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-none bg-[#242424] hover:bg-[#2e2e2e] border border-white/20 text-neutral-200 text-xs font-medium transition-colors whitespace-nowrap"
                          title="Agregar a la lista de espera para bajar luego"
                        >
                          <ListPlus size={13} />
                          <span>En espera</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => onDownloadTrackNow(enrichedTrack)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-none bg-[#1DB954] hover:bg-[#1ED760] text-black text-xs font-bold transition-colors whitespace-nowrap"
                          title={
                            canDirectOrPremium
                              ? 'Bajar canción ahora'
                              : 'Requiere Spotify Premium o captura manual'
                          }
                        >
                          <Download size={13} />
                          <span>Bajar</span>
                        </button>
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : (
        <section className="bg-[#181818] border-2 border-white/15 rounded-none p-8 text-center">
          <p className="font-mono text-xs font-bold text-[#1DB954] tracking-widest mb-2">
            [ ESPERANDO ENLACE O BÚSQUEDA ]
          </p>
          <p className="font-display text-sm sm:text-base font-bold text-white">
            Importa un álbum, playlist o canción de Spotify para comenzar
          </p>
          <p className="text-xs sm:text-sm text-neutral-400 mt-2 max-w-lg mx-auto leading-relaxed">
            Conecta tu cuenta Spotify Premium arriba o pega cualquier enlace de Spotify para
            bajar canciones completas o acumularlas en la lista de espera.
          </p>
        </section>
      )}
    </div>
  );
}
