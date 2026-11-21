import {Check, Loader2, Tag, X} from 'lucide-react';
import {useEffect, useState} from 'react';
import type {LibraryTrack} from '../types';
import {apiFetchJson} from '../utils/format';
import {CoverArt} from './CoverArt';

interface Id3EditorDrawerProps {
  track: LibraryTrack | null;
  onClose: () => void;
  onSaved: (updated: LibraryTrack) => void;
  onNotify: (msg: string, isError?: boolean) => void;
}

export function Id3EditorDrawer({
  track,
  onClose,
  onSaved,
  onNotify,
}: Id3EditorDrawerProps) {
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    title: '',
    artist: '',
    albumArtist: '',
    album: '',
    playlistName: '',
    year: '',
    trackNumber: 1,
    totalTracks: 1,
    discNumber: 1,
    genre: '',
    isrc: '',
    comment: '',
    coverUrl: '',
  });

  useEffect(() => {
    if (!track) return;
    setForm({
      title: track.title,
      artist: track.artist,
      albumArtist: track.albumArtist,
      album: track.album,
      playlistName: track.playlistName,
      year: track.year,
      trackNumber: track.trackNumber,
      totalTracks: track.totalTracks,
      discNumber: track.discNumber,
      genre: track.genre,
      isrc: track.isrc,
      comment: track.comment,
      coverUrl: track.coverUrl,
    });
  }, [track]);

  if (!track) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const data = await apiFetchJson<{track: LibraryTrack}>(
        `/api/library/${track.id}`,
        {
          method: 'PATCH',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify(form),
        },
        'Error guardando metadatos.',
      );
      onSaved(data.track as LibraryTrack);
      const tagType = track.outputFormat === 'm4a' ? 'Metadatos MP4' : 'Etiquetas ID3v2.3';
      onNotify(`${tagType} actualizados en "${data.track.fileName}".`);
      onClose();
    } catch (err: any) {
      onNotify(err?.message || 'No se pudieron guardar los metadatos.', true);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="fixed inset-0 bg-black/85"
        onClick={onClose}
        aria-hidden="true"
      />
      <div className="relative z-10 w-full max-w-md bg-[#121212] border-l-2 border-white/25 h-full flex flex-col">
        <div className="px-6 py-4 border-b-2 border-white/15 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Tag size={17} className="text-[#1DB954]" />
            <h2 className="font-display text-sm sm:text-base font-bold text-white">
              {track.outputFormat === 'm4a'
                ? 'Editor de metadatos M4A / MP4'
                : 'Editor de etiquetas ID3v2.3'}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-neutral-400 hover:text-white rounded-none border border-transparent hover:border-white/20 transition-colors"
            aria-label="Cerrar editor ID3"
          >
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-6 space-y-4">
          <div className="flex items-center gap-4 pb-4 border-b-2 border-white/10">
            <CoverArt
              src={form.coverUrl}
              alt={form.title}
              className="w-20 h-20 rounded-none border-2 border-white/20"
              iconSize={28}
            />
            <div className="min-w-0 flex-1">
              <p className="text-xs text-[#1DB954]">Archivo en biblioteca</p>
              <p className="font-mono text-xs text-neutral-200 break-all mt-0.5">
                {track.relativePath}
              </p>
              <p className="font-mono text-[11px] text-neutral-500 mt-1">
                {track.bitrateLabel} · {(track.sampleRateHz / 1000).toFixed(1)} kHz
              </p>
            </div>
          </div>

          <div className="space-y-3">
            <div>
              <label className="block text-xs text-neutral-400 mb-1">Título (TIT2)</label>
              <input
                type="text"
                required
                value={form.title}
                onChange={(e) => setForm({...form, title: e.target.value})}
                className="w-full bg-[#181818] border-2 border-white/15 focus:border-[#1DB954] rounded-none px-3 py-2 text-xs sm:text-sm text-white outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-neutral-400 mb-1">Artista (TPE1)</label>
                <input
                  type="text"
                  required
                  value={form.artist}
                  onChange={(e) => setForm({...form, artist: e.target.value})}
                  className="w-full bg-[#181818] border-2 border-white/15 focus:border-[#1DB954] rounded-none px-3 py-2 text-xs sm:text-sm text-white outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-neutral-400 mb-1">
                  Artista del álbum (TPE2)
                </label>
                <input
                  type="text"
                  value={form.albumArtist}
                  onChange={(e) => setForm({...form, albumArtist: e.target.value})}
                  className="w-full bg-[#181818] border-2 border-white/15 focus:border-[#1DB954] rounded-none px-3 py-2 text-xs sm:text-sm text-white outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-neutral-400 mb-1">Álbum (TALB)</label>
                <input
                  type="text"
                  value={form.album}
                  onChange={(e) => setForm({...form, album: e.target.value})}
                  className="w-full bg-[#181818] border-2 border-white/15 focus:border-[#1DB954] rounded-none px-3 py-2 text-xs sm:text-sm text-white outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-neutral-400 mb-1">
                  Carpeta de Playlist
                </label>
                <input
                  type="text"
                  value={form.playlistName}
                  onChange={(e) => setForm({...form, playlistName: e.target.value})}
                  className="w-full bg-[#181818] border-2 border-white/15 focus:border-[#1DB954] rounded-none px-3 py-2 text-xs sm:text-sm text-white outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-4 gap-2.5">
              <div>
                <label className="block text-xs text-neutral-400 mb-1">Pista</label>
                <input
                  type="number"
                  min={1}
                  value={form.trackNumber}
                  onChange={(e) =>
                    setForm({...form, trackNumber: parseInt(e.target.value || '1', 10)})
                  }
                  className="w-full bg-[#181818] border-2 border-white/15 focus:border-[#1DB954] rounded-none px-2.5 py-2 text-xs sm:text-sm font-mono text-white outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-neutral-400 mb-1">Total</label>
                <input
                  type="number"
                  min={1}
                  value={form.totalTracks}
                  onChange={(e) =>
                    setForm({...form, totalTracks: parseInt(e.target.value || '1', 10)})
                  }
                  className="w-full bg-[#181818] border-2 border-white/15 focus:border-[#1DB954] rounded-none px-2.5 py-2 text-xs sm:text-sm font-mono text-white outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-neutral-400 mb-1">Disco</label>
                <input
                  type="number"
                  min={1}
                  value={form.discNumber}
                  onChange={(e) =>
                    setForm({...form, discNumber: parseInt(e.target.value || '1', 10)})
                  }
                  className="w-full bg-[#181818] border-2 border-white/15 focus:border-[#1DB954] rounded-none px-2.5 py-2 text-xs sm:text-sm font-mono text-white outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-neutral-400 mb-1">Año</label>
                <input
                  type="text"
                  maxLength={4}
                  value={form.year}
                  onChange={(e) => setForm({...form, year: e.target.value})}
                  className="w-full bg-[#181818] border-2 border-white/15 focus:border-[#1DB954] rounded-none px-2.5 py-2 text-xs sm:text-sm font-mono text-white outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-neutral-400 mb-1">Género (TCON)</label>
                <input
                  type="text"
                  value={form.genre}
                  onChange={(e) => setForm({...form, genre: e.target.value})}
                  className="w-full bg-[#181818] border-2 border-white/15 focus:border-[#1DB954] rounded-none px-3 py-2 text-xs sm:text-sm text-white outline-none"
                />
              </div>
              <div>
                <label className="block text-xs text-neutral-400 mb-1">ISRC (TSRC)</label>
                <input
                  type="text"
                  value={form.isrc}
                  onChange={(e) => setForm({...form, isrc: e.target.value})}
                  className="w-full bg-[#181818] border-2 border-white/15 focus:border-[#1DB954] rounded-none px-3 py-2 text-xs sm:text-sm font-mono text-white outline-none"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs text-neutral-400 mb-1">
                URL de portada (APIC embebida)
              </label>
              <input
                type="text"
                value={form.coverUrl}
                onChange={(e) => setForm({...form, coverUrl: e.target.value})}
                className="w-full bg-[#181818] border-2 border-white/15 focus:border-[#1DB954] rounded-none px-3 py-2 text-xs font-mono text-neutral-200 outline-none"
              />
            </div>

            <div>
              <label className="block text-xs text-neutral-400 mb-1">Comentario (COMM)</label>
              <input
                type="text"
                value={form.comment}
                onChange={(e) => setForm({...form, comment: e.target.value})}
                className="w-full bg-[#181818] border-2 border-white/15 focus:border-[#1DB954] rounded-none px-3 py-2 text-xs sm:text-sm text-white outline-none"
              />
            </div>
          </div>

          <div className="pt-4 border-t-2 border-white/15 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-none border-2 border-white/20 text-xs font-medium text-neutral-300 hover:text-white hover:bg-white/[0.06] transition-colors"
            >
              Cancelar
            </button>
            <button
              type="submit"
              disabled={saving}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-none bg-[#1DB954] hover:bg-[#1ED760] disabled:opacity-50 text-black text-xs font-bold transition-colors shadow-[2px_2px_0_#FFFFFF]"
            >
              {saving ? (
                <>
                  <Loader2 size={14} className="animate-spin" />
                  <span>Escribiendo metadatos...</span>
                </>
              ) : (
                <>
                  <Check size={14} />
                  <span>Guardar metadatos</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
