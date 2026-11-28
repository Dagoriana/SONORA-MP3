import {
  Disc3,
  Loader2,
  Mic,
  RefreshCw,
  Square,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import type {
  AudioPreset,
  CaptureSourceMode,
  DynamicsMode,
  LibraryTrack,
  OrganizationMode,
  SpotifyTrackItem,
} from '../types';
import {
  createLosslessStreamRecorder,
  type LosslessStreamRecorder,
  requestCleanAudioCaptureStream,
} from '../utils/audioCapture';
import {
  apiFetchJson,
  AUDIO_PRESETS,
  formatDurationSec,
  getPresetMeta,
  uploadAudioAndConvert,
} from '../utils/format';
import {CoverArt} from './CoverArt';

interface CaptureStudioProps {
  armedTrack: SpotifyTrackItem | null;
  collectionTracks?: SpotifyTrackItem[];
  onUpdateArmedTrack: (track: SpotifyTrackItem) => void;
  audioPreset: AudioPreset;
  onChangePreset: (p: AudioPreset) => void;
  dynamicsMode?: DynamicsMode;
  captureSourceMode?: CaptureSourceMode;
  onChangeCaptureSourceMode?: (mode: CaptureSourceMode) => void;
  organizationMode: OrganizationMode;
  spotifyConnected: boolean;
  onTrackConverted: (track: LibraryTrack) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function CaptureStudio({
  armedTrack,
  collectionTracks = [],
  onUpdateArmedTrack,
  audioPreset,
  onChangePreset,
  dynamicsMode = 'original',
  captureSourceMode = 'sdk',
  onChangeCaptureSourceMode,
  organizationMode,
  spotifyConnected,
  onTrackConverted,
  onNotify,
}: CaptureStudioProps) {
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [isConverting, setIsConverting] = useState(false);
  const [batchProgress, setBatchProgress] = useState<string | null>(null);
  const [syncingNowPlaying, setSyncingNowPlaying] = useState(false);
  const [autoSyncActive, setAutoSyncActive] = useState(false);
  const [silentCapture, setSilentCapture] = useState(true);
  const [isDragOver, setIsDragOver] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const losslessRecorderRef = useRef<LosslessStreamRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const animFrameRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);

  const presetMeta = getPresetMeta(audioPreset);

  const targetMeta: SpotifyTrackItem = armedTrack || {
    id: 'manual-track',
    spotifyUrl: '',
    title: 'Nueva captura de Spotify',
    artist: 'Artista Desconocido',
    albumArtist: 'Artista Desconocido',
    album: 'Capturas',
    year: String(new Date().getFullYear()),
    trackNumber: 1,
    totalTracks: 1,
    discNumber: 1,
    genre: '',
    isrc: '',
    durationMs: 0,
    coverUrl: '',
    playlistName: 'Capturas Spotify',
  };

  useEffect(() => {
    return () => {
      stopMediaResources();
    };
  }, []);

  const syncCurrentlyPlaying = async (silent = false) => {
    if (!spotifyConnected) return;
    if (!silent) setSyncingNowPlaying(true);
    try {
      const data = await apiFetchJson<{isPlaying: boolean; track: SpotifyTrackItem | null}>(
        '/api/spotify/me/currently-playing',
        {},
        'Error consultando reproducción actual.',
      );
      if (data.track) {
        onUpdateArmedTrack(data.track);
        if (!silent) {
          onNotify(`Sincronizado con "${data.track.title}" de ${data.track.artist}`);
        }
      } else if (!silent) {
        onNotify('No hay ninguna canción reproduciéndose en tu cuenta de Spotify.', true);
      }
    } catch {
      if (!silent) {
        onNotify('No se pudo consultar la reproducción actual en Spotify.', true);
      }
    } finally {
      if (!silent) setSyncingNowPlaying(false);
    }
  };

  useEffect(() => {
    if (!autoSyncActive || !spotifyConnected) return;
    syncCurrentlyPlaying(true);
    const id = window.setInterval(() => {
      syncCurrentlyPlaying(true);
    }, 5000);
    return () => window.clearInterval(id);
  }, [autoSyncActive, spotifyConnected]);

  function stopMediaResources() {
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current);
      animFrameRef.current = null;
    }
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
  }

  function drawVisualizer(analyser: AnalyserNode) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const bufferLength = analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);

    const render = () => {
      analyser.getByteFrequencyData(dataArray);
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const barCount = 24;
      const step = Math.max(1, Math.floor(bufferLength / barCount));
      const barWidth = Math.floor((canvas.width - (barCount - 1) * 2) / barCount);
      const segments = 6;
      const segHeight = 3;
      const segGap = 1;

      for (let i = 0; i < barCount; i++) {
        const val = dataArray[i * step] || 0;
        const activeSegments = Math.max(1, Math.round((val / 255) * segments));
        const x = i * (barWidth + 2);

        for (let s = 0; s < segments; s++) {
          const y = canvas.height - (s + 1) * (segHeight + segGap);
          if (s < activeSegments) {
            ctx.fillStyle = s >= segments - 1 ? '#FFFFFF' : '#1DB954';
          } else {
            ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
          }
          ctx.fillRect(x, y, barWidth, segHeight);
        }
      }

      animFrameRef.current = requestAnimationFrame(render);
    };

    render();
  }

  async function convertBlobOrFile(
    fileOrBlob: Blob,
    filename: string,
    captureSource: LibraryTrack['captureSource'],
    metaOverride?: SpotifyTrackItem,
    silentNotify = false,
  ) {
    const meta = metaOverride || targetMeta;
    const data = await uploadAudioAndConvert<{track: LibraryTrack}>(
      fileOrBlob,
      filename,
      {
        title: meta.title,
        artist: meta.artist,
        albumArtist: meta.albumArtist || meta.artist,
        album: meta.album,
        year: meta.year,
        trackNumber: String(meta.trackNumber || 1),
        totalTracks: String(meta.totalTracks || 1),
        discNumber: String(meta.discNumber || 1),
        genre: meta.genre || '',
        isrc: meta.isrc || '',
        playlistName: meta.playlistName || 'Capturas Spotify',
        spotifyUrl: meta.spotifyUrl || '',
        coverUrl: meta.coverUrl || '',
        audioPreset,
        dynamicsMode,
        organizationMode,
        captureSource,
      },
      'Fallo al codificar el audio.',
    );

    onTrackConverted(data.track as LibraryTrack);
    if (!silentNotify) {
      onNotify(`Convertido (${data.track.bitrateLabel}): ${data.track.relativePath}`);
    }
  }

  const finalizeManualCapture = async () => {
    const recorder = losslessRecorderRef.current;
    if (!recorder) return;
    losslessRecorderRef.current = null;
    setIsRecording(false);

    try {
      const recorded = await recorder.stop();
      stopMediaResources();
      if (recorded.blob.size > 1024) {
        setIsConverting(true);
        await convertBlobOrFile(
          recorded.blob,
          `spotify-capture-hd.${recorded.extension}`,
          'tab-capture',
        );
      }
    } catch (err: any) {
      stopMediaResources();
      onNotify(err?.message || 'Error al convertir el audio.', true);
    } finally {
      setIsConverting(false);
    }
  };

  const startTabCapture = async () => {
    try {
      const capture = await requestCleanAudioCaptureStream(silentCapture, captureSourceMode);
      const audioStream = capture.stream;
      const audioTracks = [capture.audioTrack];
      streamRef.current = audioStream;

      const recorder = await createLosslessStreamRecorder(audioStream, {
        onAnalyserReady: (analyser) => drawVisualizer(analyser),
      });

      audioTracks[0].onended = () => {
        if (losslessRecorderRef.current?.isActive()) {
          finalizeManualCapture();
        }
      };

      losslessRecorderRef.current = recorder;
      setRecordingSec(0);
      setIsRecording(true);
      timerRef.current = window.setInterval(() => {
        setRecordingSec((s) => s + 1);
      }, 1000);
    } catch (err: any) {
      stopMediaResources();
      setIsRecording(false);
      if (err?.name !== 'AbortError' && err?.name !== 'NotAllowedError') {
        onNotify(err?.message || 'No se pudo iniciar la captura de audio.', true);
      }
    }
  };

  const stopTabCapture = () => {
    finalizeManualCapture();
  };

  const handleFilesSelected = async (files: FileList | File[]) => {
    const list = Array.from(files);
    if (list.length === 0) return;

    setIsConverting(true);
    try {
      if (list.length === 1) {
        await convertBlobOrFile(list[0], list[0].name, 'audio-upload');
      } else {
        // Match multiple local audio files to imported Spotify tracks (or use filename as title)
        let okCount = 0;
        for (let i = 0; i < list.length; i++) {
          const file = list[i];
          setBatchProgress(`${i + 1}/${list.length}`);
          const baseName = file.name.replace(/\.[^/.]+$/, '').toLowerCase();
          const matched =
            collectionTracks.find((t) =>
              baseName.includes(t.title.toLowerCase()),
            ) || collectionTracks[i];

          const meta: SpotifyTrackItem = matched || {
            ...targetMeta,
            title: file.name.replace(/\.[^/.]+$/, ''),
            trackNumber: i + 1,
            totalTracks: list.length,
          };

          try {
            await convertBlobOrFile(file, file.name, 'audio-upload', meta, true);
            okCount++;
          } catch {
            // Continue remaining files
          }
        }
        onNotify(
          `Conversión instantánea completada: ${okCount} de ${list.length} archivos guardados en ${presetMeta.shortLabel}.`,
        );
      }
    } catch (err: any) {
      onNotify(err?.message || 'Error durante la conversión.', true);
    } finally {
      setBatchProgress(null);
      setIsConverting(false);
    }
  };

  return (
    <section
      className={`bg-[#181818] border-2 rounded-none p-5 transition-colors ${
        isDragOver ? 'border-[#1DB954] bg-[#1DB954]/5' : 'border-white/20'
      }`}
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragOver(true);
      }}
      onDragLeave={() => setIsDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragOver(false);
        if (e.dataTransfer.files?.length) {
          handleFilesSelected(e.dataTransfer.files);
        }
      }}
    >
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-5">
        {/* Armed Spotify Track Target */}
        <div className="flex items-start gap-4 min-w-0 flex-1">
          <CoverArt
            src={targetMeta.coverUrl}
            alt={targetMeta.title}
            className="w-16 h-16 rounded-none border-2 border-white/20"
            iconSize={26}
          />
          <div className="min-w-0 flex-1 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-medium text-[#1DB954]">
                Pista armada para etiquetado ({presetMeta.format.toUpperCase()})
              </p>
              {spotifyConnected && (
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => syncCurrentlyPlaying(false)}
                    disabled={syncingNowPlaying}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-300 hover:text-white transition-colors whitespace-nowrap"
                  >
                    <RefreshCw
                      size={12}
                      className={syncingNowPlaying ? 'animate-spin text-[#1DB954]' : ''}
                    />
                    <span>Sincronizar Spotify</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setAutoSyncActive((v) => !v)}
                    className={`px-2 py-0.5 rounded-none border text-[11px] font-medium transition-colors whitespace-nowrap ${
                      autoSyncActive
                        ? 'bg-[#1DB954]/20 text-[#1DB954] border-[#1DB954]'
                        : 'bg-black/40 text-neutral-400 hover:text-white border-white/15'
                    }`}
                  >
                    {autoSyncActive ? 'Auto-sync activo' : 'Auto-sync'}
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <input
                type="text"
                value={targetMeta.title}
                onChange={(e) =>
                  onUpdateArmedTrack({...targetMeta, title: e.target.value})
                }
                placeholder="Título de la canción"
                className="bg-[#121212] border-2 border-white/15 focus:border-[#1DB954] rounded-none px-3 py-1.5 text-xs sm:text-sm text-white outline-none transition-colors"
                aria-label="Título de la canción armada"
              />
              <input
                type="text"
                value={targetMeta.artist}
                onChange={(e) =>
                  onUpdateArmedTrack({
                    ...targetMeta,
                    artist: e.target.value,
                    albumArtist: e.target.value.split(',')[0].trim(),
                  })
                }
                placeholder="Artista"
                className="bg-[#121212] border-2 border-white/15 focus:border-[#1DB954] rounded-none px-3 py-1.5 text-xs sm:text-sm text-white outline-none transition-colors"
                aria-label="Artista de la canción armada"
              />
              <input
                type="text"
                value={targetMeta.album}
                onChange={(e) =>
                  onUpdateArmedTrack({...targetMeta, album: e.target.value})
                }
                placeholder="Álbum"
                className="bg-[#121212] border-2 border-white/15 focus:border-[#1DB954] rounded-none px-3 py-1.5 text-xs sm:text-sm text-white outline-none transition-colors"
                aria-label="Álbum de la canción armada"
              />
            </div>

            <p className="text-xs text-neutral-500">
              {targetMeta.year ? `${targetMeta.year} · ` : ''}
              Pista #{targetMeta.trackNumber || 1}
              {targetMeta.isrc ? ` · ISRC ${targetMeta.isrc}` : ''} · Salida:{' '}
              <span className="font-mono text-neutral-300">{presetMeta.detailLabel}</span>
            </p>
          </div>
        </div>

        {/* Format Selector & Capture Controls */}
        <div className="flex flex-col items-stretch sm:items-end gap-2.5 shrink-0">
          {onChangeCaptureSourceMode && (
            <div
              className="flex flex-wrap items-center bg-[#121212] p-1 rounded-none border-2 border-white/20 gap-1"
              role="group"
              aria-label="Origen de captura: Web o App PC"
            >
              <span className="px-2 text-[11px] font-mono text-neutral-400">Origen:</span>
              <button
                type="button"
                onClick={() => onChangeCaptureSourceMode('sdk')}
                className={`px-2.5 py-1 rounded-none text-xs font-mono font-medium transition-colors whitespace-nowrap border ${
                  captureSourceMode === 'sdk'
                    ? 'bg-[#242424] text-[#1DB954] border-[#1DB954]'
                    : 'text-neutral-400 hover:text-white border-transparent'
                }`}
              >
                Web (Silencioso)
              </button>
              <button
                type="button"
                onClick={() => onChangeCaptureSourceMode('desktop')}
                className={`px-2.5 py-1 rounded-none text-xs font-mono font-medium transition-colors whitespace-nowrap border ${
                  captureSourceMode === 'desktop'
                    ? 'bg-[#242424] text-[#1DB954] border-[#1DB954]'
                    : 'text-neutral-400 hover:text-white border-transparent'
                }`}
              >
                App Spotify PC
              </button>
            </div>
          )}

          {/* Format & Quality Selector (MP3 & M4A HD / Lossless) */}
          <div
            className="flex flex-wrap items-center bg-[#121212] p-1 rounded-none border-2 border-white/20 gap-1"
            role="group"
            aria-label="Formato y calidad de salida"
          >
            {AUDIO_PRESETS.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => onChangePreset(opt.id)}
                className={`px-2.5 py-1.5 rounded-none text-xs font-mono font-medium transition-colors whitespace-nowrap shrink-0 border ${
                  audioPreset === opt.id
                    ? 'bg-[#242424] text-[#1DB954] border-[#1DB954]'
                    : 'text-neutral-400 hover:text-white border-transparent'
                }`}
              >
                {opt.shortLabel}
              </button>
            ))}
          </div>

          {isRecording ? (
            <div className="flex flex-wrap items-center gap-3 bg-[#121212] border-2 border-[#1DB954] rounded-none px-3 py-2">
              <canvas
                ref={canvasRef}
                width={150}
                height={28}
                className="w-[150px] h-[28px]"
              />
              <span className="font-mono text-xs text-[#1DB954] tabular-nums">
                {formatDurationSec(recordingSec)}
              </span>
              <button
                type="button"
                onClick={stopTabCapture}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-none bg-red-600 hover:bg-red-500 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <Square size={12} fill="currentColor" />
                <span>Detener y guardar</span>
              </button>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-end gap-2">
              {captureSourceMode === 'sdk' && (
                <button
                  type="button"
                  onClick={() => setSilentCapture((v) => !v)}
                  className={`inline-flex items-center gap-1.5 px-3 py-2.5 rounded-none border-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                    silentCapture
                      ? 'bg-[#1DB954]/15 border-[#1DB954]/60 text-[#1DB954]'
                      : 'bg-[#121212] border-white/20 text-neutral-400 hover:text-white'
                  }`}
                  title="Silencia los altavoces automáticamente mientras graba el audio directo y limpio"
                >
                  {silentCapture ? <VolumeX size={14} /> : <Volume2 size={14} />}
                  <span>{silentCapture ? 'Silencio: Activado' : 'Silencio: Desactivado'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={startTabCapture}
                disabled={isConverting}
                className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-none bg-[#1DB954] hover:bg-[#1ED760] disabled:opacity-50 text-black text-xs font-bold transition-colors whitespace-nowrap shrink-0 shadow-[2px_2px_0_#FFFFFF]"
              >
                {isConverting ? (
                  <>
                    <Loader2 size={15} className="animate-spin" />
                    <span>
                      {batchProgress
                        ? `Procesando ${batchProgress}...`
                        : `Codificando ${presetMeta.format.toUpperCase()}...`}
                    </span>
                  </>
                ) : (
                  <>
                    <Mic size={15} />
                    <span>Capturar audio HD</span>
                  </>
                )}
              </button>

              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="audio/*,.wav,.flac,.m4a,.aiff,.ogg,.webm,.mp3,.aac"
                className="hidden"
                onChange={(e) => {
                  if (e.target.files?.length) {
                    handleFilesSelected(e.target.files);
                  }
                  e.target.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isConverting}
                className="inline-flex items-center justify-center gap-2 px-3.5 py-2.5 rounded-none bg-[#242424] hover:bg-[#2e2e2e] border-2 border-white/20 disabled:opacity-50 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                title="Convierte al instante archivos WAV, FLAC, M4A o MP3 sin reproducir"
              >
                <Upload size={14} />
                <span>Subir audio (sin reproducir)</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Subtle status & capture guidance */}
      <div className="mt-3 pt-3 border-t-2 border-white/10 flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-500">
        {captureSourceMode === 'desktop' ? (
          <span>
            <span className="text-[#1DB954] font-medium">Modo App Spotify PC:</span> al pulsar{' '}
            <span className="text-neutral-300">Capturar audio HD</span>, selecciona{' '}
            <span className="text-neutral-300">Toda la pantalla</span> y activa{' '}
            <span className="text-neutral-300">Compartir audio del sistema</span> para grabar el
            sonido de tu app instalada de Spotify a 48 kHz (sin silenciar altavoces).
          </span>
        ) : (
          <span>
            <span className="text-neutral-300 font-medium">Modo silencio activo por defecto:</span>{' '}
            al compartir <span className="text-neutral-300">Sonora MP3 / Esta pestaña</span> con
            audio, la aplicación silencia automáticamente los altavoces y captura la señal digital
            limpia a 48 kHz. También puedes arrastrar archivos FLAC/WAV aquí.
          </span>
        )}
        {isConverting && (
          <span className="inline-flex items-center gap-1.5 text-[#1DB954] font-medium">
            <Disc3 size={13} className="animate-spin" />
            Procesando audio HD y metadatos...
          </span>
        )}
      </div>
    </section>
  );
}
