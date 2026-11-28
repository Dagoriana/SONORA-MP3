import {
  Download,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  Tag,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {useEffect, useRef, useState} from 'react';
import type {LibraryTrack} from '../types';
import {formatDurationSec} from '../utils/format';
import {CoverArt} from './CoverArt';

export interface ActiveAudioTrack {
  id: string;
  title: string;
  artist: string;
  coverUrl: string;
  streamUrl: string;
  formatLabel: string;
  libraryTrack?: LibraryTrack;
}

interface PlayerBarProps {
  currentTrack: ActiveAudioTrack | null;
  isPlaying: boolean;
  onTogglePlay: () => void;
  onNext: () => void;
  onPrev: () => void;
  hasNext: boolean;
  hasPrev: boolean;
  onEditId3?: (track: LibraryTrack) => void;
  onDownloadTrack?: (track: LibraryTrack) => Promise<void>;
}

export function PlayerBar({
  currentTrack,
  isPlaying,
  onTogglePlay,
  onNext,
  onPrev,
  hasNext,
  hasPrev,
  onEditId3,
  onDownloadTrack,
}: PlayerBarProps) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(0.85);
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = muted ? 0 : volume;
  }, [volume, muted]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !currentTrack) return;

    if (audio.src !== new URL(currentTrack.streamUrl, window.location.origin).href) {
      audio.src = currentTrack.streamUrl;
      setCurrentTime(0);
      setDuration(0);
    }

    if (isPlaying) {
      audio.play().catch(() => {
        // Autoplay restriction or stream interrupt handled silently
      });
    } else {
      audio.pause();
    }
  }, [currentTrack, isPlaying]);

  const handleSeek = (val: number) => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(val)) return;
    audio.currentTime = val;
    setCurrentTime(val);
  };

  const progressPct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0;

  return (
    <footer className="h-[80px] bg-black border-t-2 border-white/20 px-4 flex items-center justify-between gap-4 shrink-0">
      <audio
        ref={audioRef}
        onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
        onLoadedMetadata={(e) => setDuration(e.currentTarget.duration || 0)}
        onEnded={() => {
          if (hasNext) onNext();
          else onTogglePlay();
        }}
      />

      {/* Left: Track Info */}
      <div className="flex items-center gap-3 min-w-0 w-1/3 max-w-[340px]">
        {currentTrack ? (
          <>
            <CoverArt
              src={currentTrack.coverUrl}
              alt={currentTrack.title}
              className="w-12 h-12 rounded-none border-2 border-white/20"
            />
            <div className="min-w-0">
              <p className="text-xs sm:text-sm font-semibold text-white truncate">{currentTrack.title}</p>
              <p className="text-xs text-neutral-400 truncate">
                {currentTrack.artist} · <span className="font-mono text-[#1DB954]">{currentTrack.formatLabel}</span>
              </p>
            </div>
          </>
        ) : (
          <div className="flex items-center gap-3 text-neutral-500">
            <div className="w-12 h-12 rounded-none bg-[#121212] border-2 border-white/15" />
            <div className="hidden sm:block">
              <p className="text-xs font-medium text-neutral-400">Sin reproducción activa</p>
              <p className="text-[11px] text-neutral-500">
                Selecciona una pista MP3, M4A o preview
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Center: Playback Controls & Segmented Pixel Scrubber */}
      <div className="flex flex-col items-center justify-center flex-1 max-w-[560px]">
        <div className="flex items-center gap-4 mb-1.5">
          <button
            type="button"
            onClick={onPrev}
            disabled={!hasPrev}
            className="p-1.5 text-neutral-400 hover:text-white disabled:opacity-30 transition-colors"
            aria-label="Pista anterior"
          >
            <SkipBack size={18} />
          </button>

          <button
            type="button"
            onClick={onTogglePlay}
            disabled={!currentTrack}
            className="w-8 h-8 rounded-none bg-[#1DB954] text-black hover:bg-[#1ED760] disabled:opacity-30 flex items-center justify-center transition-colors border border-black shadow-[2px_2px_0_#FFFFFF]"
            aria-label={isPlaying ? 'Pausar' : 'Reproducir'}
          >
            {isPlaying ? <Pause size={16} fill="currentColor" /> : <Play size={16} fill="currentColor" className="ml-0.5" />}
          </button>

          <button
            type="button"
            onClick={onNext}
            disabled={!hasNext}
            className="p-1.5 text-neutral-400 hover:text-white disabled:opacity-30 transition-colors"
            aria-label="Siguiente pista"
          >
            <SkipForward size={18} />
          </button>
        </div>

        <div className="w-full flex items-center gap-2.5">
          <span className="font-mono text-[11px] text-neutral-400 w-9 text-right tabular-nums">
            {formatDurationSec(currentTime)}
          </span>
          <div className="relative flex-1 h-2.5 bg-[#121212] border border-white/25 rounded-none group cursor-pointer flex items-center p-[1px]">
            <div
              className="h-full retro-pixel-bar transition-all"
              style={{width: `${progressPct}%`}}
            />
            <input
              type="range"
              min={0}
              max={duration || 100}
              step={0.1}
              value={currentTime}
              onChange={(e) => handleSeek(parseFloat(e.target.value))}
              disabled={!currentTrack || duration <= 0}
              className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
              aria-label="Posición de reproducción"
            />
          </div>
          <span className="font-mono text-[11px] text-neutral-400 w-9 tabular-nums">
            {formatDurationSec(duration)}
          </span>
        </div>
      </div>

      {/* Right: Volume & Quick MP3 Actions */}
      <div className="hidden md:flex items-center justify-end gap-3 w-1/3 max-w-[300px]">
        {currentTrack?.libraryTrack && (
          <>
            {onEditId3 && (
              <button
                type="button"
                onClick={() => onEditId3(currentTrack.libraryTrack!)}
                className="p-2 text-neutral-400 hover:text-white rounded-none border border-transparent hover:border-white/20 transition-colors"
                title="Editar etiquetas ID3"
                aria-label="Editar etiquetas ID3"
              >
                <Tag size={16} />
              </button>
            )}
            {onDownloadTrack && (
              <button
                type="button"
                onClick={() => onDownloadTrack(currentTrack.libraryTrack!)}
                className="p-2 text-neutral-400 hover:text-[#1DB954] rounded-none border border-transparent hover:border-[#1DB954]/50 transition-colors"
                title={`Descargar archivo ${currentTrack.libraryTrack.outputFormat.toUpperCase()}`}
                aria-label={`Descargar archivo ${currentTrack.libraryTrack.outputFormat.toUpperCase()}`}
              >
                <Download size={16} />
              </button>
            )}
          </>
        )}

        <div className="flex items-center gap-2 w-28">
          <button
            type="button"
            onClick={() => setMuted((m) => !m)}
            className="text-neutral-400 hover:text-white transition-colors"
            aria-label={muted ? 'Activar sonido' : 'Silenciar'}
          >
            {muted || volume === 0 ? <VolumeX size={16} /> : <Volume2 size={16} />}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.02}
            value={muted ? 0 : volume}
            onChange={(e) => {
              setMuted(false);
              setVolume(parseFloat(e.target.value));
            }}
            className="w-full accent-[#1DB954] cursor-pointer h-1.5"
            aria-label="Volumen"
          />
        </div>
      </div>
    </footer>
  );
}
