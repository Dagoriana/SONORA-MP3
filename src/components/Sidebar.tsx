import {
  FolderOpen,
  Heart,
  Library,
  ListMusic,
  ListOrdered,
  Radio,
  X,
} from 'lucide-react';
import type {LibraryTrack, OrganizationMode} from '../types';
import {buildFolderSummaries, getOrganizationLabel} from '../utils/format';

export interface UserPlaylistSummary {
  id: string;
  name: string;
  owner: string;
  trackCount: number;
  coverUrl: string;
  spotifyUrl: string;
}

interface SidebarProps {
  activeView: 'explore' | 'queue' | 'library';
  onSelectView: (view: 'explore' | 'queue' | 'library') => void;
  queueCount: number;
  isQueueRunning: boolean;
  libraryTracks: LibraryTrack[];
  organizationMode: OrganizationMode;
  selectedFolder: string | null;
  onSelectFolder: (folderPath: string | null) => void;
  spotifyConnected: boolean;
  isPremium: boolean;
  userPlaylists: UserPlaylistSummary[];
  onOpenPlaylistUrl: (url: string) => void;
  onOpenLikedSongs: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function Sidebar({
  activeView,
  onSelectView,
  queueCount,
  isQueueRunning,
  libraryTracks,
  organizationMode,
  selectedFolder,
  onSelectFolder,
  spotifyConnected,
  isPremium,
  userPlaylists,
  onOpenPlaylistUrl,
  onOpenLikedSongs,
  mobileOpen,
  onCloseMobile,
}: SidebarProps) {
  const folders = buildFolderSummaries(libraryTracks);

  const navContent = (
    <aside className="w-[264px] h-full flex flex-col gap-2 bg-black p-2 select-none">
      {/* Brand + Primary Navigation Block */}
      <div className="bg-[#121212] rounded-none p-4 border-2 border-white/20">
        <div className="flex items-center justify-between mb-4 pb-3 border-b-2 border-white/10">
          <div className="flex items-center gap-2">
            <span className="font-mono text-sm font-bold text-[#1DB954] shrink-0" aria-hidden="true">
              &gt;_
            </span>
            <span className="font-display text-sm font-bold tracking-wide text-white whitespace-nowrap">
              SONORA MP3
            </span>
          </div>
          <button
            type="button"
            onClick={onCloseMobile}
            className="lg:hidden p-1.5 text-neutral-400 hover:text-white rounded-none border border-transparent hover:border-white/20 transition-colors"
            aria-label="Cerrar menú"
          >
            <X size={18} />
          </button>
        </div>

        <nav className="flex flex-col gap-1" aria-label="Navegación principal">
          <button
            type="button"
            onClick={() => {
              onSelectView('explore');
              onCloseMobile();
            }}
            className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-none text-xs font-medium transition-colors whitespace-nowrap border ${
              activeView === 'explore'
                ? 'bg-[#242424] text-white border-[#1DB954]'
                : 'text-neutral-400 hover:text-white hover:bg-white/[0.04] border-transparent'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <span
                className={`font-mono font-bold ${
                  activeView === 'explore' ? 'text-[#1DB954]' : 'text-neutral-600'
                }`}
              >
                {activeView === 'explore' ? '>' : ' '}
              </span>
              <Radio
                size={15}
                className={activeView === 'explore' ? 'text-[#1DB954]' : 'text-neutral-400'}
              />
              <span className="truncate">Explorar y Capturar</span>
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onSelectView('queue');
              onCloseMobile();
            }}
            className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-none text-xs font-medium transition-colors whitespace-nowrap border ${
              activeView === 'queue'
                ? 'bg-[#242424] text-white border-[#1DB954]'
                : 'text-neutral-400 hover:text-white hover:bg-white/[0.04] border-transparent'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <span
                className={`font-mono font-bold ${
                  activeView === 'queue' ? 'text-[#1DB954]' : 'text-neutral-600'
                }`}
              >
                {activeView === 'queue' ? '>' : ' '}
              </span>
              <ListOrdered
                size={15}
                className={
                  activeView === 'queue' || isQueueRunning
                    ? 'text-[#1DB954]'
                    : 'text-neutral-400'
                }
              />
              <span className="truncate">Lista de espera</span>
            </span>
            <span
              className={`font-mono text-xs tabular-nums ${
                isQueueRunning ? 'text-[#1DB954] font-bold' : 'text-neutral-400'
              }`}
            >
              [{queueCount}]
            </span>
          </button>

          <button
            type="button"
            onClick={() => {
              onSelectView('library');
              onSelectFolder(null);
              onCloseMobile();
            }}
            className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-none text-xs font-medium transition-colors whitespace-nowrap border ${
              activeView === 'library' && selectedFolder === null
                ? 'bg-[#242424] text-white border-[#1DB954]'
                : 'text-neutral-400 hover:text-white hover:bg-white/[0.04] border-transparent'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <span
                className={`font-mono font-bold ${
                  activeView === 'library' && selectedFolder === null
                    ? 'text-[#1DB954]'
                    : 'text-neutral-600'
                }`}
              >
                {activeView === 'library' && selectedFolder === null ? '>' : ' '}
              </span>
              <Library
                size={15}
                className={activeView === 'library' ? 'text-[#1DB954]' : 'text-neutral-400'}
              />
              <span className="truncate">Biblioteca MP3</span>
            </span>
            <span className="font-mono text-xs text-neutral-400 tabular-nums">
              [{libraryTracks.length}]
            </span>
          </button>
        </nav>
      </div>

      {/* Scrollable Folder Tree & Spotify Account Playlists */}
      <div className="flex-1 min-h-0 bg-[#121212] rounded-none border-2 border-white/20 flex flex-col overflow-hidden">
        <div className="px-4 pt-3.5 pb-2.5 flex items-center justify-between border-b-2 border-white/10">
          <span className="text-xs font-semibold text-[#1DB954] tracking-wide">
            DIRECTORIOS · {getOrganizationLabel(organizationMode)}
          </span>
        </div>

        <div className="flex-1 overflow-y-auto px-2 py-2 space-y-1">
          {folders.length === 0 ? (
            <div className="px-3 py-4 text-xs text-neutral-500 leading-relaxed">
              Las carpetas por artista, álbum o playlist aparecerán aquí en cuanto conviertas tu
              primer tema a MP3 o M4A.
            </div>
          ) : (
            folders.map((folder) => {
              const isActive = activeView === 'library' && selectedFolder === folder.folderPath;
              return (
                <button
                  key={folder.folderPath}
                  type="button"
                  onClick={() => {
                    onSelectView('library');
                    onSelectFolder(folder.folderPath);
                    onCloseMobile();
                  }}
                  className={`w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-none text-left transition-colors border ${
                    isActive
                      ? 'bg-[#242424] text-white border-[#1DB954]'
                      : 'text-neutral-300 hover:bg-white/[0.04] hover:text-white border-transparent'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="font-mono text-xs font-bold text-[#1DB954] w-2.5 shrink-0">
                      {isActive ? '>' : ''}
                    </span>
                    <FolderOpen
                      size={14}
                      className={isActive ? 'text-[#1DB954] shrink-0' : 'text-neutral-500 shrink-0'}
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-medium truncate">{folder.label}</p>
                      {folder.parentLabel && (
                        <p className="text-[11px] text-neutral-500 truncate">{folder.parentLabel}</p>
                      )}
                    </div>
                  </div>
                  <span className="font-mono text-[11px] text-neutral-500 tabular-nums shrink-0">
                    [{folder.trackCount}]
                  </span>
                </button>
              );
            })
          )}

          {spotifyConnected && (
            <div className="pt-3 mt-3 border-t-2 border-white/10">
              <p className="px-2.5 pb-1.5 text-xs font-semibold text-[#1DB954]">
                {isPremium ? 'SPOTIFY PREMIUM' : 'CUENTA SPOTIFY'}
              </p>
              <button
                type="button"
                onClick={() => {
                  onSelectView('explore');
                  onOpenLikedSongs();
                  onCloseMobile();
                }}
                className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-none text-xs font-medium text-neutral-300 hover:bg-white/[0.04] hover:text-white transition-colors"
              >
                <Heart size={14} className="text-[#1DB954] shrink-0" />
                <span className="truncate">Tus Me Gusta</span>
              </button>
              {userPlaylists.map((pl) => (
                <button
                  key={pl.id}
                  type="button"
                  onClick={() => {
                    onSelectView('explore');
                    onOpenPlaylistUrl(pl.spotifyUrl);
                    onCloseMobile();
                  }}
                  className="w-full flex items-center justify-between gap-2 px-2.5 py-2 rounded-none text-left text-neutral-300 hover:bg-white/[0.04] hover:text-white transition-colors"
                >
                  <span className="flex items-center gap-2.5 min-w-0">
                    <ListMusic size={14} className="text-neutral-500 shrink-0" />
                    <span className="text-xs truncate">{pl.name}</span>
                  </span>
                  <span className="font-mono text-[11px] text-neutral-500 tabular-nums shrink-0">
                    [{pl.trackCount}]
                  </span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </aside>
  );

  return (
    <>
      <div className="hidden lg:block h-full shrink-0">{navContent}</div>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/85"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{navContent}</div>
        </div>
      )}
    </>
  );
}
