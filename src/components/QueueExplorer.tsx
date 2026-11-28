import {
  ArrowUp,
  CheckCircle2,
  Download,
  Loader2,
  Music2,
  Pause,
  Play,
  Radio,
  Tag,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {useState} from 'react';
import type {
  AudioPreset,
  CaptureSourceMode,
  DownloadQueueItem,
  LibraryTrack,
} from '../types';
import {
  AUDIO_PRESETS,
  formatDurationMs,
  formatDurationSec,
  formatFileSize,
  getPresetMeta,
} from '../utils/format';
import {CoverArt} from './CoverArt';

interface QueueExplorerProps {
  queue: DownloadQueueItem[];
  isQueueRunning: boolean;
  hasActiveTabStream: boolean;
  silentCapture: boolean;
  localAudioSuppressed: boolean | null;
  onToggleSilentCapture: () => void;
  autoDownloadToDevice: boolean;
  onToggleAutoDownload: () => void;
  audioPreset: AudioPreset;
  onChangePreset: (p: AudioPreset) => void;
  captureSourceMode: CaptureSourceMode;
  onChangeCaptureSourceMode: (mode: CaptureSourceMode) => void;
  desktopDeviceName: string | null;
  spotifyConnected: boolean;
  isPremium: boolean;
  sdkReady: boolean;
  sdkError?: string | null;
  onConnectSpotify: () => void;
  onStartQueue: () => void;
  onStopQueue: () => void;
  onRemoveItem: (queueId: string) => void;
  onMoveUp: (queueId: string) => void;
  onClearCompleted: () => void;
  onPlayLibraryTrack: (track: LibraryTrack) => void;
  onDownloadTrack: (track: LibraryTrack) => Promise<void>;
  onEditId3: (track: LibraryTrack) => void;
  onGoExplore: () => void;
}

export function QueueExplorer({
  queue,
  isQueueRunning,
  hasActiveTabStream,
  silentCapture,
  localAudioSuppressed,
  onToggleSilentCapture,
  autoDownloadToDevice,
  onToggleAutoDownload,
  audioPreset,
  onChangePreset,
  captureSourceMode,
  onChangeCaptureSourceMode,
  desktopDeviceName,
  spotifyConnected,
  isPremium,
  sdkReady,
  sdkError,
  onConnectSpotify,
  onStartQueue,
  onStopQueue,
  onRemoveItem,
  onMoveUp,
  onClearCompleted,
  onPlayLibraryTrack,
  onDownloadTrack,
  onEditId3,
  onGoExplore,
}: QueueExplorerProps) {
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const waitingCount = queue.filter((q) => q.status === 'waiting').length;
  const activeCount = queue.filter(
    (q) => q.status === 'capturing' || q.status === 'encoding',
  ).length;
  const doneCount = queue.filter((q) => q.status === 'done').length;
  const presetMeta = getPresetMeta(audioPreset);

  return (
    <div className="space-y-6 pb-8">
      {/* Queue Header & Spotify Premium Status */}
      <section className="bg-[#181818] border-2 border-white/20 rounded-none p-5 flex flex-col gap-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="min-w-0">
            <p
              className={`text-xs font-medium ${
                sdkError && captureSourceMode === 'sdk' ? 'text-amber-400' : 'text-[#1DB954]'
              }`}
            >
              {spotifyConnected && isPremium
                ? captureSourceMode === 'desktop'
                  ? desktopDeviceName
                    ? `Modo App Spotify PC (${desktopDeviceName}) · Salida: ${presetMeta.detailLabel}`
                    : 'Modo App Spotify PC activo · Abre Spotify Desktop en tu PC y pulsa Actualizar'
                  : sdkReady
                    ? `Reproductor web Premium integrado activo · Salida: ${presetMeta.detailLabel}`
                    : sdkError
                      ? `Reproductor DRM bloqueado o pendiente (${sdkError}) · Abre la app en una pestaña nueva del navegador`
                      : 'Spotify Premium conectado · Inicializando reproductor web integrado...'
                : spotifyConnected
                  ? 'Cuenta gratuita detectada · Se requiere Spotify Premium para pista completa HD'
                  : 'Sin sesión Spotify · Conversión directa de streams disponibles o archivos locales'}
            </p>
            <h1 className="font-display text-lg sm:text-2xl font-bold text-white mt-1">
              Lista de espera y descargas
            </h1>
            <p className="text-xs text-neutral-400 mt-1 font-mono tabular-nums">
              [{waitingCount} en espera] · [{activeCount} en proceso] · [{doneCount} completadas]
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {(!spotifyConnected || !isPremium) && (
              <button
                type="button"
                onClick={onConnectSpotify}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-none bg-[#242424] hover:bg-[#2e2e2e] border-2 border-white/20 text-xs font-semibold text-white transition-colors whitespace-nowrap"
              >
                <Music2 size={14} className="text-[#1DB954]" />
                <span>Iniciar sesión Spotify Premium</span>
              </button>
            )}

            {captureSourceMode === 'sdk' && (
              <button
                type="button"
                onClick={onToggleSilentCapture}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-none text-xs font-medium border-2 transition-colors whitespace-nowrap ${
                  silentCapture
                    ? 'bg-[#1DB954]/15 border-[#1DB954]/60 text-[#1DB954]'
                    : 'bg-[#121212] border-white/20 text-neutral-400 hover:text-white'
                }`}
                title="Silencia automáticamente los altavoces mientras captura el audio digital directo"
              >
                {silentCapture ? <VolumeX size={13} /> : <Volume2 size={13} />}
                <span>
                  {silentCapture ? 'Silencio al bajar: Activado' : 'Silencio al bajar: Desactivado'}
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={onToggleAutoDownload}
              className={`px-3 py-2 rounded-none text-xs font-medium border-2 transition-colors whitespace-nowrap ${
                autoDownloadToDevice
                  ? 'bg-[#1DB954]/15 border-[#1DB954]/60 text-[#1DB954]'
                  : 'bg-[#121212] border-white/20 text-neutral-400 hover:text-white'
              }`}
            >
              {autoDownloadToDevice
                ? `Auto-descarga .${presetMeta.format}: Activada`
                : `Auto-descarga .${presetMeta.format}: Desactivada`}
            </button>

            {doneCount > 0 && (
              <button
                type="button"
                onClick={onClearCompleted}
                className="px-3 py-2 rounded-none bg-[#121212] hover:bg-white/[0.06] border-2 border-white/20 text-xs font-medium text-neutral-300 transition-colors whitespace-nowrap"
              >
                Limpiar completadas
              </button>
            )}

            {isQueueRunning ? (
              <button
                type="button"
                onClick={onStopQueue}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-none bg-red-600 hover:bg-red-500 text-white text-xs font-bold transition-colors whitespace-nowrap border-2 border-black shadow-[2px_2px_0_#FFFFFF]"
              >
                <Pause size={14} />
                <span>Detener cola</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onStartQueue}
                disabled={waitingCount === 0}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-none bg-[#1DB954] hover:bg-[#1ED760] disabled:opacity-40 text-black text-xs font-bold transition-colors whitespace-nowrap border-2 border-black shadow-[2px_2px_0_#FFFFFF]"
              >
                <Play size={14} fill="currentColor" />
                <span>
                  {spotifyConnected && isPremium && !hasActiveTabStream
                    ? 'Capturar cola HD (Premium)'
                    : 'Iniciar cola de descarga'}
                </span>
              </button>
            )}
          </div>
        </div>

        {/* Source & Output Format Switcher */}
        <div className="pt-3 border-t-2 border-white/10 flex flex-wrap items-center justify-between gap-3">
          <div
            className="flex flex-wrap items-center bg-[#121212] p-1 rounded-none border-2 border-white/20 gap-1"
            role="group"
            aria-label="Origen de captura en lista de espera"
          >
            <span className="px-2 text-[11px] font-mono text-neutral-400">Origen:</span>
            <button
              type="button"
              disabled={isQueueRunning}
              onClick={() => onChangeCaptureSourceMode('sdk')}
              className={`px-2.5 py-1 rounded-none text-xs font-mono font-medium transition-colors whitespace-nowrap border disabled:opacity-50 ${
                captureSourceMode === 'sdk'
                  ? 'bg-[#242424] text-[#1DB954] border-[#1DB954]'
                  : 'text-neutral-400 hover:text-white border-transparent'
              }`}
            >
              Web SDK (Silencioso)
            </button>
            <button
              type="button"
              disabled={isQueueRunning}
              onClick={() => onChangeCaptureSourceMode('desktop')}
              className={`px-2.5 py-1 rounded-none text-xs font-mono font-medium transition-colors whitespace-nowrap border disabled:opacity-50 ${
                captureSourceMode === 'desktop'
                  ? 'bg-[#242424] text-[#1DB954] border-[#1DB954]'
                  : 'text-neutral-400 hover:text-white border-transparent'
              }`}
            >
              App Spotify PC
            </button>
          </div>

          <div
            className="flex flex-wrap items-center bg-[#121212] p-1 rounded-none border-2 border-white/20 gap-1"
            role="group"
            aria-label="Formato de salida en lista de espera"
          >
            {AUDIO_PRESETS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangePreset(opt.id)}
                className={`px-3 py-1.5 rounded-none text-xs font-mono font-medium transition-colors whitespace-nowrap border ${
                  audioPreset === opt.id
                    ? 'bg-[#242424] text-[#1DB954] border-[#1DB954]'
                    : 'text-neutral-400 hover:text-white border-transparent'
                }`}
              >
                {opt.shortLabel}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Clean Capture Guidance */}
      {spotifyConnected && isPremium && (
        <div className="bg-[#181818] border-2 border-white/15 rounded-none px-5 py-3.5 text-xs text-neutral-300 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div className="flex items-start gap-2.5">
            {captureSourceMode === 'desktop' ? (
              <Volume2 size={15} className="text-[#1DB954] shrink-0 mt-0.5" />
            ) : (
              <VolumeX size={15} className="text-[#1DB954] shrink-0 mt-0.5" />
            )}
            {captureSourceMode === 'desktop' ? (
              <span>
                <strong>Modo App Spotify PC activo:</strong> al iniciar la cola, Sonora enviará la
                reproducción a tu app de Spotify instalada en el PC y te pedirá compartir{' '}
                <strong>Toda la pantalla</strong> marcando{' '}
                <strong>Compartir audio del sistema</strong> (captura el audio general del equipo a
                48 kHz; no silencia los altavoces).
              </span>
            ) : (
              <span>
                <strong>Captura limpia en silencio (por defecto):</strong> Al iniciar la cola,
                selecciona <strong>Sonora MP3 / Esta pestaña</strong> y marca{' '}
                <strong>Compartir audio</strong>. El audio digital interno se grabará directo a 48
                kHz sin micrófono ni ecos, y tus altavoces quedarán silenciados automáticamente.
              </span>
            )}
          </div>
          {hasActiveTabStream && (
            <span className="font-mono text-[#1DB954] shrink-0">
              {captureSourceMode === 'desktop'
                ? 'Audio del sistema conectado'
                : localAudioSuppressed
                  ? 'Flujo HD limpio (silenciado)'
                  : 'Flujo HD conectado'}
            </span>
          )}
        </div>
      )}

      {/* Queue List */}
      {queue.length === 0 ? (
        <div className="bg-[#181818] border-2 border-white/20 rounded-none p-10 text-center max-w-2xl mx-auto">
          <div className="w-12 h-12 rounded-none bg-[#121212] border-2 border-[#1DB954] flex items-center justify-center text-[#1DB954] mx-auto mb-4">
            <Download size={20} />
          </div>
          <h2 className="font-display text-base sm:text-lg font-bold text-white">
            No hay canciones en la lista de espera
          </h2>
          <p className="text-xs sm:text-sm text-neutral-400 mt-2 leading-relaxed">
            Busca un álbum, playlist o canción en Spotify, elige formato{' '}
            <span className="text-white font-medium">MP3 320k</span>,{' '}
            <span className="text-white font-medium">M4A HD 320k</span> o{' '}
            <span className="text-white font-medium">M4A Lossless</span>, y pulsa{' '}
            <span className="text-white font-medium">Bajar tema</span> o{' '}
            <span className="text-white font-medium">En espera</span>.
          </p>
          <button
            type="button"
            onClick={onGoExplore}
            className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-none bg-[#1DB954] hover:bg-[#1ED760] text-black text-xs font-bold transition-colors shadow-[2px_2px_0_#FFFFFF]"
          >
            <Radio size={14} />
            <span>Explorar Spotify</span>
          </button>
        </div>
      ) : (
        <section className="bg-[#181818] border-2 border-white/20 rounded-none divide-y-2 divide-white/10 overflow-hidden">
          {queue.map((item, idx) => {
            const totalSec = Math.round((item.track.durationMs || 0) / 1000);
            const isWorking = item.status === 'capturing' || item.status === 'encoding';

            return (
              <div
                key={item.queueId}
                className={`p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 transition-colors min-w-0 ${
                  isWorking ? 'bg-[#1DB954]/10' : 'hover:bg-white/[0.02]'
                }`}
              >
                <div className="flex items-center gap-3.5 min-w-0 flex-1">
                  <span className="font-mono text-xs text-neutral-500 w-6 text-right tabular-nums shrink-0">
                    {String(idx + 1).padStart(2, '0')}
                  </span>
                  <CoverArt
                    src={item.track.coverUrl}
                    alt={item.track.title}
                    className="w-12 h-12 rounded-none border-2 border-white/20"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs sm:text-sm font-semibold text-white truncate">
                      {item.track.title}
                    </p>
                    <p className="text-xs text-neutral-400 truncate mt-0.5">
                      {item.track.artist} · {item.track.album} ·{' '}
                      <span className="font-mono">{formatDurationMs(item.track.durationMs)}</span>
                    </p>

                    <div className="mt-2">
                      {item.status === 'waiting' && (
                        <p className="text-xs text-neutral-400">
                          En lista de espera · {item.modeLabel}
                        </p>
                      )}
                      {item.status === 'capturing' && (
                        <div className="space-y-1.5 max-w-md">
                          <div className="flex items-center justify-between text-xs">
                            <span className="text-[#1DB954] font-medium flex items-center gap-1.5">
                              <Loader2 size={12} className="animate-spin" />
                              <span>Capturando señal digital HD...</span>
                            </span>
                            <span className="font-mono text-neutral-300 tabular-nums">
                              {formatDurationSec(item.elapsedSec)}
                              {totalSec > 0 ? ` / ${formatDurationSec(totalSec)}` : ''}
                            </span>
                          </div>
                          <div className="h-2.5 w-full bg-black border border-white/25 rounded-none overflow-hidden p-[1px]">
                            <div
                              className="h-full retro-pixel-bar transition-all duration-300"
                              style={{width: `${Math.max(4, item.progress)}%`}}
                            />
                          </div>
                        </div>
                      )}
                      {item.status === 'encoding' && (
                        <p className="text-xs text-[#1DB954] font-medium flex items-center gap-1.5">
                          <Loader2 size={12} className="animate-spin" />
                          <span>Codificando {presetMeta.shortLabel} y escribiendo metadatos...</span>
                        </p>
                      )}
                      {item.status === 'done' && item.libraryTrack && (
                        <p className="text-xs text-neutral-300 flex items-center gap-1.5">
                          <CheckCircle2 size={13} className="text-[#1DB954] shrink-0" />
                          <span className="truncate">
                            Guardado en{' '}
                            <span className="font-mono text-white">
                              {item.libraryTrack.relativePath}
                            </span>{' '}
                            · {formatFileSize(item.libraryTrack.fileSizeBytes)} ({item.libraryTrack.bitrateLabel})
                          </span>
                        </p>
                      )}
                      {item.status === 'error' && (
                        <p className="text-xs text-red-400">{item.error}</p>
                      )}
                    </div>
                  </div>
                </div>

                {/* Actions */}
                <div className="flex flex-wrap items-center justify-end gap-1.5 shrink-0">
                  {item.status === 'waiting' && idx > 0 && (
                    <button
                      type="button"
                      onClick={() => onMoveUp(item.queueId)}
                      className="p-2 rounded-none border border-transparent hover:border-white/20 text-neutral-400 hover:text-white hover:bg-white/[0.08] transition-colors"
                      title="Subir en la lista"
                      aria-label={`Subir ${item.track.title}`}
                    >
                      <ArrowUp size={14} />
                    </button>
                  )}

                  {item.status === 'done' && item.libraryTrack && (
                    <>
                      <button
                        type="button"
                        onClick={() => onPlayLibraryTrack(item.libraryTrack!)}
                        className="p-2 rounded-none border border-transparent hover:border-[#1DB954]/50 text-neutral-300 hover:text-[#1DB954] hover:bg-white/[0.08] transition-colors"
                        title="Reproducir archivo"
                      >
                        <Play size={14} fill="currentColor" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onEditId3(item.libraryTrack!)}
                        className="p-2 rounded-none border border-transparent hover:border-white/20 text-neutral-300 hover:text-white hover:bg-white/[0.08] transition-colors"
                        title="Editar metadatos"
                      >
                        <Tag size={14} />
                      </button>
                      <button
                        type="button"
                        disabled={downloadingId === item.libraryTrack.id}
                        onClick={async () => {
                          const tr = item.libraryTrack!;
                          setDownloadingId(tr.id);
                          try {
                            await onDownloadTrack(tr);
                          } finally {
                            setDownloadingId((curr) => (curr === tr.id ? null : curr));
                          }
                        }}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-none bg-[#1DB954] hover:bg-[#1ED760] disabled:opacity-50 text-black text-xs font-bold transition-colors whitespace-nowrap"
                      >
                        {downloadingId === item.libraryTrack.id ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <Download size={13} />
                        )}
                        <span>
                          {downloadingId === item.libraryTrack.id
                            ? 'Bajando...'
                            : `Descargar .${item.libraryTrack.outputFormat}`}
                        </span>
                      </button>
                    </>
                  )}

                  {item.status !== 'capturing' && item.status !== 'encoding' && (
                    <button
                      type="button"
                      onClick={() => onRemoveItem(item.queueId)}
                      className="p-2 rounded-none border border-transparent hover:border-red-500/50 text-neutral-500 hover:text-red-400 hover:bg-white/[0.08] transition-colors"
                      title="Quitar de la lista"
                      aria-label={`Quitar ${item.track.title}`}
                    >
                      {item.status === 'done' ? <X size={14} /> : <Trash2 size={14} />}
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
}
