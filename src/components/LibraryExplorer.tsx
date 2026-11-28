import {
  Archive,
  ChevronLeft,
  Download,
  Folder,
  FolderTree,
  Loader2,
  Play,
  Radio,
  Search,
  Tag,
  Trash2,
} from 'lucide-react';
import {useMemo, useState} from 'react';
import type {LibraryTrack, OrganizationMode} from '../types';
import {
  buildFolderSummaries,
  formatDurationSec,
  formatFileSize,
  getOrganizationLabel,
} from '../utils/format';
import {CoverArt} from './CoverArt';

interface LibraryExplorerProps {
  tracks: LibraryTrack[];
  organizationMode: OrganizationMode;
  selectedFolder: string | null;
  onSelectFolder: (folder: string | null) => void;
  onReorganize: (mode: OrganizationMode) => Promise<void>;
  onPlayTrack: (track: LibraryTrack) => void;
  activeTrackId?: string;
  onEditId3: (track: LibraryTrack) => void;
  onDownloadTrack: (track: LibraryTrack) => Promise<void>;
  onExportZip: (folder: string | null) => Promise<void>;
  onDeleteTrack: (track: LibraryTrack) => Promise<void>;
  onGoExplore: () => void;
}

const ORG_MODES: {id: OrganizationMode; label: string}[] = [
  {id: 'artist-album', label: 'Artista / Álbum'},
  {id: 'artist', label: 'Artista'},
  {id: 'album', label: 'Álbum'},
  {id: 'playlist', label: 'Playlist'},
];

export function LibraryExplorer({
  tracks,
  organizationMode,
  selectedFolder,
  onSelectFolder,
  onReorganize,
  onPlayTrack,
  activeTrackId,
  onEditId3,
  onDownloadTrack,
  onExportZip,
  onDeleteTrack,
  onGoExplore,
}: LibraryExplorerProps) {
  const [filterText, setFilterText] = useState('');
  const [reorganizing, setReorganizing] = useState(false);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [exportingZip, setExportingZip] = useState(false);

  const folders = useMemo(() => buildFolderSummaries(tracks), [tracks]);

  const visibleTracks = useMemo(() => {
    return tracks.filter((t) => {
      const matchesFolder = !selectedFolder || t.folderPath === selectedFolder;
      if (!matchesFolder) return false;
      if (!filterText.trim()) return true;
      const q = filterText.toLowerCase();
      return (
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.album.toLowerCase().includes(q) ||
        t.relativePath.toLowerCase().includes(q)
      );
    });
  }, [tracks, selectedFolder, filterText]);

  const handleModeChange = async (mode: OrganizationMode) => {
    if (mode === organizationMode) return;
    setReorganizing(true);
    try {
      await onReorganize(mode);
      onSelectFolder(null);
    } finally {
      setReorganizing(false);
    }
  };

  const totalSize = useMemo(
    () => visibleTracks.reduce((acc, t) => acc + t.fileSizeBytes, 0),
    [visibleTracks],
  );

  if (tracks.length === 0) {
    return (
      <div className="bg-[#181818] border-2 border-white/20 rounded-none p-10 text-center max-w-2xl mx-auto my-8">
        <div className="w-12 h-12 rounded-none bg-[#121212] border-2 border-[#1DB954] flex items-center justify-center text-[#1DB954] mx-auto mb-4">
          <FolderTree size={22} />
        </div>
        <h2 className="font-display text-lg sm:text-xl font-bold text-white">
          Tu biblioteca MP3 está vacía
        </h2>
        <p className="text-xs sm:text-sm text-neutral-400 mt-2 leading-relaxed">
          Captura audio desde Spotify Web, sube un archivo o convierte una pista importada.
          Aquí aparecerán tus MP3 o M4A HD organizados automáticamente en carpetas con
          etiquetas completas.
        </p>
        <button
          type="button"
          onClick={onGoExplore}
          className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-none bg-[#1DB954] hover:bg-[#1ED760] text-black text-xs sm:text-sm font-bold transition-colors shadow-[2px_2px_0_#FFFFFF]"
        >
          <Radio size={15} />
          <span>Ir a Explorar y Capturar</span>
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-8">
      {/* Header & Folder Organization Switcher */}
      <section className="bg-[#181818] border-2 border-white/20 rounded-none p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            {selectedFolder && (
              <button
                type="button"
                onClick={() => onSelectFolder(null)}
                className="inline-flex items-center gap-1 text-xs font-medium text-[#1DB954] hover:underline transition-colors"
              >
                <ChevronLeft size={14} />
                <span>Todas las carpetas</span>
              </button>
            )}
          </div>
          <h1 className="font-display text-lg sm:text-2xl font-bold text-white truncate mt-0.5">
            {selectedFolder ? selectedFolder : 'Biblioteca MP3 Organizada'}
          </h1>
          <p className="text-xs text-neutral-400 mt-1">
            Esquema activo: {getOrganizationLabel(organizationMode)} ·{' '}
            <span className="font-mono tabular-nums text-neutral-200">{visibleTracks.length} archivos</span> ·{' '}
            <span className="font-mono tabular-nums text-neutral-200">{formatFileSize(totalSize)}</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Segmented control for folder organization */}
          <div
            className="flex flex-wrap items-center bg-[#121212] p-1 rounded-none border-2 border-white/20 gap-1"
            role="group"
            aria-label="Organización automática de carpetas"
          >
            {ORG_MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                disabled={reorganizing}
                onClick={() => handleModeChange(m.id)}
                className={`px-3 py-1.5 rounded-none text-xs font-medium transition-colors whitespace-nowrap shrink-0 border ${
                  organizationMode === m.id
                    ? 'bg-[#242424] text-[#1DB954] border-[#1DB954]'
                    : 'text-neutral-400 hover:text-white border-transparent'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>

          {reorganizing && (
            <Loader2 size={16} className="animate-spin text-[#1DB954]" />
          )}

          <button
            type="button"
            disabled={exportingZip}
            onClick={async () => {
              setExportingZip(true);
              try {
                await onExportZip(selectedFolder);
              } finally {
                setExportingZip(false);
              }
            }}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-none bg-[#1DB954] hover:bg-[#1ED760] disabled:opacity-50 text-black text-xs font-bold transition-colors whitespace-nowrap shrink-0 shadow-[2px_2px_0_#FFFFFF]"
          >
            {exportingZip ? <Loader2 size={14} className="animate-spin" /> : <Archive size={14} />}
            <span>
              {exportingZip
                ? 'Preparando ZIP...'
                : selectedFolder
                  ? 'Exportar carpeta (.zip)'
                  : 'Descargar biblioteca (.zip)'}
            </span>
          </button>
        </div>
      </section>

      {/* Folder Grid when viewing root */}
      {!selectedFolder && folders.length > 0 && (
        <section>
          <h2 className="font-display text-xs sm:text-sm font-bold text-[#1DB954] mb-3">
            DIRECTORIOS GENERADOS [{folders.length}]
          </h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {folders.map((folder) => (
              <button
                key={folder.folderPath}
                type="button"
                onClick={() => onSelectFolder(folder.folderPath)}
                className="group bg-[#181818] hover:bg-[#242424] border-2 border-white/15 hover:border-[#1DB954] rounded-none p-3.5 text-left transition-colors flex items-center gap-3.5"
              >
                <CoverArt
                  src={folder.coverUrl}
                  alt={folder.label}
                  className="w-12 h-12 rounded-none border-2 border-white/20"
                  iconSize={20}
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <Folder size={13} className="text-[#1DB954] shrink-0" />
                    <p className="text-xs sm:text-sm font-semibold text-white truncate">
                      {folder.label}
                    </p>
                  </div>
                  {folder.parentLabel && (
                    <p className="text-xs text-neutral-400 truncate mt-0.5">
                      {folder.parentLabel}
                    </p>
                  )}
                  <p className="font-mono text-[11px] text-neutral-500 mt-1 tabular-nums">
                    {folder.trackCount} {folder.trackCount === 1 ? 'tema' : 'temas'} ·{' '}
                    {formatFileSize(folder.totalBytes)}
                  </p>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* Track List Table */}
      <section className="bg-[#181818] border-2 border-white/20 rounded-none overflow-hidden">
        <div className="px-5 py-3.5 border-b-2 border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#121212]">
          <h2 className="font-display text-xs sm:text-sm font-bold text-white">
            ARCHIVOS MP3 / M4A ETIQUETADOS
          </h2>
          <div className="relative w-full sm:w-72">
            <Search
              size={14}
              className="absolute left-3 top-1/2 -translate-y-1/2 text-neutral-500"
            />
            <input
              type="text"
              value={filterText}
              onChange={(e) => setFilterText(e.target.value)}
              placeholder="Filtrar por canción, artista o ruta..."
              className="w-full bg-[#181818] border-2 border-white/15 focus:border-[#1DB954] rounded-none pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-neutral-500 outline-none"
            />
          </div>
        </div>

        <div className="hidden md:flex items-center gap-3 px-4 sm:px-5 py-2.5 border-b-2 border-white/10 text-[11px] font-semibold text-[#1DB954] bg-black/40">
          <span className="w-8 font-mono shrink-0">#</span>
          <span className="flex-1 min-w-0">Canción</span>
          <span className="hidden xl:block w-48 shrink-0">Ruta en carpeta</span>
          <span className="hidden lg:block w-44 shrink-0">Calidad y Metadatos</span>
          <span className="w-16 text-right font-mono shrink-0">Duración</span>
          <span className="w-16 text-right font-mono shrink-0">Peso</span>
          <span className="w-36 text-right shrink-0">Acciones</span>
        </div>

        <div className="divide-y divide-white/[0.06]">
          {visibleTracks.map((tr, idx) => {
            const isActive = activeTrackId === tr.id;
            return (
              <div
                key={tr.id}
                className={`px-3 sm:px-5 py-3 flex flex-col md:flex-row md:items-center gap-2.5 md:gap-3 transition-colors min-w-0 ${
                  isActive ? 'bg-[#1DB954]/10' : 'hover:bg-white/[0.04]'
                }`}
              >
                <div className="flex items-center gap-3 min-w-0 flex-1">
                  <span className="w-6 sm:w-8 font-mono text-xs text-neutral-500 tabular-nums shrink-0">
                    {String(tr.trackNumber || idx + 1).padStart(2, '0')}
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
                        isActive ? 'text-[#1DB954]' : 'text-white'
                      }`}
                      title={tr.title}
                    >
                      {tr.title}
                    </p>
                    <p className="text-xs text-neutral-400 truncate" title={`${tr.artist} · ${tr.album}`}>
                      {tr.artist} · {tr.album}
                    </p>
                  </div>
                </div>

                <div
                  className="hidden xl:block w-48 font-mono text-xs text-neutral-400 truncate shrink-0"
                  title={tr.relativePath}
                >
                  {tr.relativePath}
                </div>

                <div className="hidden lg:block w-44 text-xs text-neutral-400 truncate shrink-0">
                  <span className="font-mono text-neutral-200">{tr.bitrateLabel}</span> ·{' '}
                  {tr.outputFormat === 'flac'
                    ? 'FLAC'
                    : tr.outputFormat === 'm4a'
                      ? 'M4A MP4'
                      : 'ID3v2.3'}
                  {tr.hasEmbeddedCover ? ' · Portada' : ''}
                  {tr.hasLyrics ? ' · Letra' : ''}
                </div>

                <div className="hidden md:block w-16 text-right font-mono text-xs text-neutral-400 tabular-nums shrink-0">
                  {formatDurationSec(tr.durationSec)}
                </div>

                <div className="hidden md:block w-16 text-right font-mono text-xs text-neutral-400 tabular-nums shrink-0">
                  {formatFileSize(tr.fileSizeBytes)}
                </div>

                <div className="flex flex-wrap items-center justify-between md:justify-end gap-1.5 shrink-0 md:w-36 pl-9 md:pl-0">
                  <span className="md:hidden font-mono text-[11px] text-neutral-400 tabular-nums">
                    {tr.bitrateLabel} · {formatDurationSec(tr.durationSec)} ·{' '}
                    {formatFileSize(tr.fileSizeBytes)}
                  </span>
                  <div className="inline-flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onPlayTrack(tr)}
                      className={`p-1.5 rounded-none border transition-colors ${
                        isActive
                          ? 'text-[#1DB954] bg-[#1DB954]/15 border-[#1DB954]/60'
                          : 'text-neutral-400 hover:text-white border-transparent hover:border-white/20 hover:bg-white/[0.06]'
                      }`}
                      title="Reproducir audio"
                      aria-label={`Reproducir ${tr.title}`}
                    >
                      <Play size={14} fill="currentColor" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onEditId3(tr)}
                      className="p-1.5 rounded-none border border-transparent hover:border-white/20 text-neutral-400 hover:text-white hover:bg-white/[0.06] transition-colors"
                      title="Editar metadatos"
                      aria-label={`Editar metadatos de ${tr.title}`}
                    >
                      <Tag size={14} />
                    </button>
                    <button
                      type="button"
                      disabled={downloadingId === tr.id}
                      onClick={async () => {
                        setDownloadingId(tr.id);
                        try {
                          await onDownloadTrack(tr);
                        } finally {
                          setDownloadingId((curr) => (curr === tr.id ? null : curr));
                        }
                      }}
                      className="p-1.5 rounded-none border border-transparent hover:border-[#1DB954]/50 text-neutral-400 hover:text-[#1DB954] hover:bg-white/[0.06] disabled:opacity-50 transition-colors"
                      title={`Descargar .${tr.outputFormat}`}
                      aria-label={`Descargar ${tr.fileName}`}
                    >
                      {downloadingId === tr.id ? (
                        <Loader2 size={14} className="animate-spin text-[#1DB954]" />
                      ) : (
                        <Download size={14} />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteTrack(tr)}
                      className="p-1.5 rounded-none border border-transparent hover:border-red-500/50 text-neutral-500 hover:text-red-400 hover:bg-white/[0.06] transition-colors"
                      title="Eliminar de biblioteca"
                      aria-label={`Eliminar ${tr.title}`}
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
