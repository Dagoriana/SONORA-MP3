import {
  AlertCircle,
  CheckCircle2,
  LogOut,
  Menu,
  Music2,
  X,
} from 'lucide-react';
import {useCallback, useEffect, useRef, useState} from 'react';
import {Id3EditorDrawer} from './components/Id3EditorDrawer';
import {LibraryExplorer} from './components/LibraryExplorer';
import {ActiveAudioTrack, PlayerBar} from './components/PlayerBar';
import {OfflineIndicator, PWAInstallButton} from './components/PWAInstallButton';
import {QueueExplorer} from './components/QueueExplorer';
import {Sidebar, UserPlaylistSummary} from './components/Sidebar';
import {SpotifyExplorer} from './components/SpotifyExplorer';
import {useSpotifyWebPlayer} from './hooks/useSpotifyWebPlayer';
import type {
  AudioPreset,
  CaptureSourceMode,
  DownloadQueueItem,
  DynamicsMode,
  LibraryTrack,
  OrganizationMode,
  SpotifyAuthStatus,
  SpotifyCollection,
  SpotifyPlayerState,
  SpotifyTrackItem,
} from './types';
import {
  createLosslessStreamRecorder,
  type LosslessStreamRecorder,
  type RecordedAudioOutput,
  requestCleanAudioCaptureStream,
} from './utils/audioCapture';
import {
  apiFetchJson,
  downloadLibraryTrack,
  downloadLibraryZip,
  getPresetMeta,
  uploadAudioAndConvert,
} from './utils/format';

interface ToastMessage {
  id: string;
  text: string;
  isError: boolean;
}

export default function App() {
  const [activeView, setActiveView] = useState<'explore' | 'queue' | 'library'>('explore');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Spotify OAuth & Explorer State
  const [authStatus, setAuthStatus] = useState<SpotifyAuthStatus>({
    configured: false,
    connected: false,
    isPremium: false,
    redirectUri: `${window.location.origin}/auth/callback`,
  });
  const [showOAuthSetupInfo, setShowOAuthSetupInfo] = useState(false);
  const [userPlaylists, setUserPlaylists] = useState<UserPlaylistSummary[]>([]);
  const [collection, setCollection] = useState<SpotifyCollection | null>(null);
  const [loadingCollection, setLoadingCollection] = useState(false);
  const [armedTrack, setArmedTrack] = useState<SpotifyTrackItem | null>(null);

  // Audio Library & Conversion State
  const [audioPreset, setAudioPreset] = useState<AudioPreset>('mp3-320');
  const [dynamicsMode, setDynamicsMode] = useState<DynamicsMode>('original');
  const [captureSourceMode, setCaptureSourceMode] = useState<CaptureSourceMode>('sdk');
  const [spotifyPlayerState, setSpotifyPlayerState] = useState<SpotifyPlayerState | null>(null);
  const [loadingPlayerState, setLoadingPlayerState] = useState(false);
  const [applyingSpotifyParams, setApplyingSpotifyParams] = useState(false);
  const [spotifyAutoConfigured, setSpotifyAutoConfigured] = useState(false);
  const [organizationMode, setOrganizationMode] = useState<OrganizationMode>('artist-album');
  const [libraryTracks, setLibraryTracks] = useState<LibraryTrack[]>([]);
  const [selectedFolder, setSelectedFolder] = useState<string | null>(null);
  const [editingTrack, setEditingTrack] = useState<LibraryTrack | null>(null);

  // Download Queue / Waiting List State
  const [queue, setQueue] = useState<DownloadQueueItem[]>([]);
  const [isQueueRunning, setIsQueueRunning] = useState(false);
  const [autoDownloadToDevice, setAutoDownloadToDevice] = useState(true);
  const [silentCapture, setSilentCapture] = useState(true);
  const [hasActiveTabStream, setHasActiveTabStream] = useState(false);
  const [localAudioSuppressed, setLocalAudioSuppressed] = useState<boolean | null>(null);

  // Audio Player State
  const [playQueue, setPlayQueue] = useState<ActiveAudioTrack[]>([]);
  const [currentTrackIndex, setCurrentTrackIndex] = useState<number>(-1);
  const [isPlaying, setIsPlaying] = useState(false);

  // Notifications
  const [toast, setToast] = useState<ToastMessage | null>(null);

  // Refs for sequential async queue runner
  const queueRef = useRef<DownloadQueueItem[]>(queue);
  queueRef.current = queue;
  const isQueueRunningRef = useRef(false);
  const stopRequestedRef = useRef(false);
  const tabAudioStreamRef = useRef<MediaStream | null>(null);
  const activeRecorderRef = useRef<LosslessStreamRecorder | null>(null);
  const activeCaptureDeviceIdRef = useRef<string | null>(null);
  const trackEndedWaiterRef = useRef<{trackId: string; resolve: () => void} | null>(null);
  const audioPresetRef = useRef(audioPreset);
  audioPresetRef.current = audioPreset;
  const dynamicsModeRef = useRef(dynamicsMode);
  dynamicsModeRef.current = dynamicsMode;
  const captureSourceModeRef = useRef<CaptureSourceMode>(captureSourceMode);
  captureSourceModeRef.current = captureSourceMode;
  const spotifyPlayerStateRef = useRef<SpotifyPlayerState | null>(spotifyPlayerState);
  spotifyPlayerStateRef.current = spotifyPlayerState;
  const orgModeRef = useRef(organizationMode);
  orgModeRef.current = organizationMode;
  const autoDownloadRef = useRef(autoDownloadToDevice);
  autoDownloadRef.current = autoDownloadToDevice;
  const silentCaptureRef = useRef(silentCapture);
  silentCaptureRef.current = silentCapture;
  const autoConfiguredKeyRef = useRef<string | null>(null);

  const notify = useCallback((text: string, isError = false) => {
    const id = String(Date.now());
    setToast({id, text, isError});
    window.setTimeout(() => {
      setToast((curr) => (curr?.id === id ? null : curr));
    }, 4500);
  }, []);

  const isPremium = Boolean(authStatus.connected && authStatus.isPremium);

  const sdk = useSpotifyWebPlayer(isPremium, (endedTrackId) => {
    const waiter = trackEndedWaiterRef.current;
    if (waiter && waiter.trackId === endedTrackId) {
      trackEndedWaiterRef.current = null;
      waiter.resolve();
    }
  });

  const sdkRef = useRef(sdk);
  sdkRef.current = sdk;
  const isPremiumRef = useRef(isPremium);
  isPremiumRef.current = isPremium;

  const fetchLibrary = useCallback(async () => {
    try {
      const data = await apiFetchJson<{
        organizationMode?: OrganizationMode;
        tracks?: LibraryTrack[];
      }>('/api/library', {}, 'Error cargando biblioteca.');
      setOrganizationMode(data.organizationMode || 'artist-album');
      setLibraryTracks(Array.isArray(data.tracks) ? data.tracks : []);
    } catch {
      // Ignore transient load errors
    }
  }, []);

  const fetchAuthStatus = useCallback(async () => {
    try {
      const data = await apiFetchJson<SpotifyAuthStatus>(
        '/api/auth/spotify/status',
        {},
        'Error consultando sesión.',
      );
      setAuthStatus(data);
      if (data.connected) {
        try {
          const plData = await apiFetchJson<{playlists?: UserPlaylistSummary[]}>(
            '/api/spotify/me/playlists',
            {},
            'Error cargando playlists.',
          );
          setUserPlaylists(Array.isArray(plData.playlists) ? plData.playlists : []);
        } catch {
          // Ignore optional playlists load error
        }
      } else {
        setUserPlaylists([]);
        setSpotifyPlayerState(null);
        setSpotifyAutoConfigured(false);
        autoConfiguredKeyRef.current = null;
      }
    } catch {
      // Ignore
    }
  }, []);

  const refreshSpotifyPlayerState = useCallback(async (): Promise<SpotifyPlayerState | null> => {
    setLoadingPlayerState(true);
    try {
      const snapshot = await apiFetchJson<SpotifyPlayerState>(
        '/api/spotify/player/state',
        {},
        'Error consultando dispositivo Spotify.',
      );
      setSpotifyPlayerState(snapshot);
      spotifyPlayerStateRef.current = snapshot;
      return snapshot;
    } catch {
      return null;
    } finally {
      setLoadingPlayerState(false);
    }
  }, []);

  const resolveDesktopDevice = useCallback((stateOverride?: SpotifyPlayerState | null) => {
    const st = stateOverride ?? spotifyPlayerStateRef.current;
    if (!st) return null;
    const sdkId = sdkRef.current.deviceId;
    if (st.activeDevice && st.activeDevice.id && st.activeDevice.id !== sdkId) {
      return st.activeDevice;
    }
    const candidates = (st.devices || []).filter((d) => d.id && d.id !== sdkId);
    if (candidates.length === 0) return null;
    return (
      candidates.find((d) => d.type?.toLowerCase() === 'computer') ||
      candidates[0]
    );
  }, []);

  const configureSpotifyPlayer = useCallback(
    async (opts: {
      deviceId?: string;
      volumePercent?: number;
      shuffle?: boolean;
      repeat?: 'off' | 'track' | 'context';
      transfer?: boolean;
      silent?: boolean;
    }) => {
      setApplyingSpotifyParams(true);
      try {
        const res = await apiFetchJson<{
          ok: boolean;
          applied: string[];
          warnings?: string[];
          state: SpotifyPlayerState;
        }>(
          '/api/spotify/player/configure',
          {
            method: 'POST',
            headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({
              deviceId: opts.deviceId,
              volumePercent: opts.volumePercent,
              shuffle: opts.shuffle,
              repeat: opts.repeat,
              transfer: opts.transfer,
            }),
          },
          'No se pudieron actualizar los parámetros de Spotify.',
        );
        if (res.state) {
          setSpotifyPlayerState(res.state);
          spotifyPlayerStateRef.current = res.state;
        }
        if (!opts.silent && res.applied?.length) {
          notify(`Spotify actualizado: ${res.applied.join(', ')}.`);
        }
      } catch (err: any) {
        if (!opts.silent) {
          notify(err?.message || 'Error al configurar Spotify.', true);
        }
      } finally {
        setApplyingSpotifyParams(false);
      }
    },
    [notify],
  );

  const handleChangeCaptureSourceMode = useCallback(
    async (mode: CaptureSourceMode) => {
      setCaptureSourceMode(mode);
      captureSourceModeRef.current = mode;

      if (!isQueueRunningRef.current && tabAudioStreamRef.current) {
        tabAudioStreamRef.current.getTracks().forEach((t) => t.stop());
        tabAudioStreamRef.current = null;
        setHasActiveTabStream(false);
        setLocalAudioSuppressed(null);
      }

      if (!authStatus.connected) return;

      if (mode === 'desktop') {
        const snapshot = await refreshSpotifyPlayerState();
        const pcDevice = resolveDesktopDevice(snapshot);
        if (pcDevice) {
          await configureSpotifyPlayer({
            deviceId: pcDevice.id,
            transfer: true,
            silent: true,
          });
          notify(
            `Origen cambiado a App Spotify PC (${pcDevice.name}). Al bajar, comparte Toda la pantalla + Audio del sistema.`,
          );
        } else {
          notify(
            'Modo App Spotify PC activado. Abre Spotify en tu PC (reproduce 1 segundo) y pulsa Actualizar.',
          );
        }
      } else if (sdkRef.current.deviceId) {
        await configureSpotifyPlayer({
          deviceId: sdkRef.current.deviceId,
          transfer: true,
          silent: true,
        });
        notify('Origen cambiado al reproductor web integrado (captura silenciosa).');
      }
    },
    [authStatus.connected, configureSpotifyPlayer, notify, refreshSpotifyPlayerState, resolveDesktopDevice],
  );

  const applyOptimalSpotifyProfile = useCallback(
    async (silent = false) => {
      let targetDeviceId = sdkRef.current.deviceId || undefined;
      if (captureSourceModeRef.current === 'desktop') {
        const snapshot = await refreshSpotifyPlayerState();
        const pcDevice = resolveDesktopDevice(snapshot);
        targetDeviceId = pcDevice?.id || undefined;
      }
      await configureSpotifyPlayer({
        deviceId: targetDeviceId,
        volumePercent: 100,
        shuffle: false,
        repeat: 'off',
        transfer: Boolean(targetDeviceId),
        silent,
      });
      setSpotifyAutoConfigured(true);
    },
    [configureSpotifyPlayer, refreshSpotifyPlayerState, resolveDesktopDevice],
  );

  useEffect(() => {
    if (!authStatus.connected) return;
    const configKey = `${authStatus.user?.id || 'connected'}:${sdk.ready ? sdk.deviceId || 'sdk' : 'nosdk'}`;
    if (autoConfiguredKeyRef.current === configKey) return;
    autoConfiguredKeyRef.current = configKey;

    if (sdk.ready && sdk.deviceId) {
      applyOptimalSpotifyProfile(true);
    } else {
      refreshSpotifyPlayerState();
    }
  }, [
    authStatus.connected,
    authStatus.user?.id,
    sdk.ready,
    sdk.deviceId,
    applyOptimalSpotifyProfile,
    refreshSpotifyPlayerState,
  ]);

  useEffect(() => {
    fetchLibrary();
    fetchAuthStatus();
    return () => {
      if (tabAudioStreamRef.current) {
        tabAudioStreamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, [fetchLibrary, fetchAuthStatus]);

  // Listen for OAuth popup postMessage
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const origin = event.origin;
      if (!origin.endsWith('.run.app') && !origin.includes('localhost')) {
        return;
      }
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        fetchAuthStatus();
        notify('Sesión de Spotify iniciada correctamente.');
      }
    };
    window.addEventListener('message', handleMessage);
    return () => window.removeEventListener('message', handleMessage);
  }, [fetchAuthStatus, notify]);

  const handleConnectSpotify = async () => {
    if (!authStatus.configured) {
      setShowOAuthSetupInfo(true);
      return;
    }
    try {
      const {url} = await apiFetchJson<{url: string}>(
        '/api/auth/spotify/url',
        {},
        'No se pudo iniciar la conexión OAuth con Spotify.',
      );
      const popup = window.open(url, 'oauth_popup', 'width=600,height=700');
      if (!popup) {
        notify(
          'El navegador bloqueó la ventana emergente. Permite ventanas emergentes para iniciar sesión en Spotify.',
          true,
        );
      }
    } catch {
      setShowOAuthSetupInfo(true);
    }
  };

  const handleLogoutSpotify = async () => {
    await fetch('/api/auth/spotify/logout', {
      method: 'POST',
      credentials: 'same-origin',
    });
    await fetchAuthStatus();
    notify('Sesión de Spotify desconectada.');
  };

  const handleSwitchAccount = async () => {
    await fetch('/api/auth/spotify/logout', {
      method: 'POST',
      credentials: 'same-origin',
    });
    await fetchAuthStatus();
    await handleConnectSpotify();
  };

  const handleReloadCredentials = async () => {
    try {
      const data = await apiFetchJson<SpotifyAuthStatus>(
        '/api/auth/spotify/reload',
        {method: 'POST'},
        'Error al verificar credenciales.',
      );
      setAuthStatus(data);
      if (data.configured) {
        setShowOAuthSetupInfo(false);
        notify('Credenciales detectadas. Abriendo inicio de sesión de Spotify...');
        await handleConnectSpotify();
      } else {
        notify(
          'Aún no se detectan SPOTIFY_CLIENT_ID y SPOTIFY_CLIENT_SECRET en el entorno. Guárdalos en Secrets y reinicia si es necesario.',
          true,
        );
      }
    } catch {
      notify('Error al verificar credenciales.', true);
    }
  };

  const triggerDeviceDownload = useCallback(
    async (track: LibraryTrack) => {
      try {
        await downloadLibraryTrack(track);
      } catch (err: any) {
        notify(err?.message || `No se pudo descargar ${track.fileName}.`, true);
      }
    },
    [notify],
  );

  const handleExportZip = useCallback(
    async (folder: string | null) => {
      try {
        await downloadLibraryZip(folder);
        notify('Archivo ZIP exportado correctamente.');
      } catch (err: any) {
        notify(err?.message || 'Error al exportar biblioteca en ZIP.', true);
      }
    },
    [notify],
  );

  const updateQueueItem = (queueId: string, patch: Partial<DownloadQueueItem>) => {
    setQueue((prev) =>
      prev.map((item) => (item.queueId === queueId ? {...item, ...patch} : item)),
    );
  };

  const ensureTabAudioStream = async (): Promise<MediaStream> => {
    const existing = tabAudioStreamRef.current;
    if (existing && existing.getAudioTracks().some((t) => t.readyState === 'live')) {
      return existing;
    }

    const mode = captureSourceModeRef.current;
    const capture = await requestCleanAudioCaptureStream(silentCaptureRef.current, mode);
    capture.audioTrack.onended = () => {
      tabAudioStreamRef.current = null;
      setHasActiveTabStream(false);
      setLocalAudioSuppressed(null);
    };
    tabAudioStreamRef.current = capture.stream;
    setHasActiveTabStream(true);
    setLocalAudioSuppressed(capture.localAudioSuppressed);

    if (mode === 'sdk' && silentCaptureRef.current && !capture.localAudioSuppressed) {
      notify(
        'Audio conectado. Para silenciar los altavoces automáticamente al capturar, elige "Sonora MP3 / Esta pestaña" en el selector.',
      );
    } else if (mode === 'desktop') {
      notify('Audio del sistema conectado. Capturando directamente desde Spotify Desktop PC.');
    }
    return capture.stream;
  };

  const handleToggleSilentCapture = async () => {
    const next = !silentCapture;
    setSilentCapture(next);
    const existing = tabAudioStreamRef.current;
    const track = existing?.getAudioTracks()[0];
    if (track && track.readyState === 'live') {
      try {
        await track.applyConstraints({
          suppressLocalAudioPlayback: next,
        } as MediaTrackConstraints);
        const settings = (track.getSettings?.() || {}) as MediaTrackSettings & {
          suppressLocalAudioPlayback?: boolean;
        };
        setLocalAudioSuppressed(Boolean(settings.suppressLocalAudioPlayback));
      } catch {
        if (!isQueueRunningRef.current) {
          existing?.getTracks().forEach((t) => t.stop());
          tabAudioStreamRef.current = null;
          setHasActiveTabStream(false);
          setLocalAudioSuppressed(null);
        }
      }
    }
  };

  const captureFullTrackViaPremium = async (
    item: DownloadQueueItem,
    stream: MediaStream,
    overrideDeviceId?: string,
  ): Promise<RecordedAudioOutput> => {
    const recorder = await createLosslessStreamRecorder(stream);
    activeRecorderRef.current = recorder;
    activeCaptureDeviceIdRef.current = overrideDeviceId || null;

    try {
      await sdkRef.current.playTrackUri(item.track.id, overrideDeviceId);
    } catch (err) {
      activeRecorderRef.current = null;
      activeCaptureDeviceIdRef.current = null;
      await recorder.stop().catch(() => {});
      throw err;
    }

    const totalMs = item.track.durationMs > 0 ? item.track.durationMs : 180_000;
    const startedAt = Date.now();

    await new Promise<void>((resolve) => {
      const progressTimer = window.setInterval(() => {
        if (stopRequestedRef.current) {
          window.clearInterval(progressTimer);
          trackEndedWaiterRef.current = null;
          resolve();
          return;
        }
        const elapsedMs = Date.now() - startedAt;
        const elapsedSec = Math.floor(elapsedMs / 1000);
        const pct = Math.min(99, Math.round((elapsedMs / totalMs) * 100));
        updateQueueItem(item.queueId, {elapsedSec, progress: pct});

        if (elapsedMs >= totalMs + 2000) {
          window.clearInterval(progressTimer);
          trackEndedWaiterRef.current = null;
          resolve();
        }
      }, 500);

      trackEndedWaiterRef.current = {
        trackId: item.track.id,
        resolve: () => {
          window.clearInterval(progressTimer);
          resolve();
        },
      };
    });

    await sdkRef.current.pausePlayback(overrideDeviceId);
    activeCaptureDeviceIdRef.current = null;
    const output = await recorder.stop();
    activeRecorderRef.current = null;
    return output;
  };

  const processQueueLoop = async () => {
    if (isQueueRunningRef.current) return;
    isQueueRunningRef.current = true;
    stopRequestedRef.current = false;
    setIsQueueRunning(true);

    try {
      let premiumAudioStream: MediaStream | null = null;

      while (!stopRequestedRef.current) {
        const nextItem = queueRef.current.find((q) => q.status === 'waiting');
        if (!nextItem) break;

        const isDesktopMode = captureSourceModeRef.current === 'desktop';
        let desktopDevice = isDesktopMode ? resolveDesktopDevice() : null;
        if (isDesktopMode && isPremiumRef.current && !desktopDevice) {
          const freshState = await refreshSpotifyPlayerState();
          desktopDevice = resolveDesktopDevice(freshState);
        }

        const usePremiumCapture =
          isPremiumRef.current &&
          (isDesktopMode ? Boolean(desktopDevice?.id) : sdkRef.current.ready);

        if (isDesktopMode && isPremiumRef.current && !desktopDevice) {
          const msg =
            'No se detectó la app de Spotify en tu PC. Ábrela, pulsa play 1 segundo o haz clic en Actualizar en Parámetros de Spotify.';
          updateQueueItem(nextItem.queueId, {
            status: 'error',
            error: msg,
          });
          notify(msg, true);
          break;
        }

        if (usePremiumCapture) {
          try {
            if (!premiumAudioStream) {
              premiumAudioStream = await ensureTabAudioStream();
            }
            updateQueueItem(nextItem.queueId, {
              status: 'capturing',
              elapsedSec: 0,
              progress: 0,
              modeLabel: isDesktopMode
                ? `App Spotify PC (${getPresetMeta(audioPresetRef.current).shortLabel})`
                : `Completa Premium (${getPresetMeta(audioPresetRef.current).shortLabel})`,
            });

            const recordedAudio = await captureFullTrackViaPremium(
              nextItem,
              premiumAudioStream,
              isDesktopMode ? desktopDevice?.id : undefined,
            );
            if (stopRequestedRef.current) {
              updateQueueItem(nextItem.queueId, {
                status: 'waiting',
                elapsedSec: 0,
                progress: 0,
              });
              break;
            }

            updateQueueItem(nextItem.queueId, {status: 'encoding', progress: 100});
            const data = await uploadAudioAndConvert<{track: LibraryTrack}>(
              recordedAudio.blob,
              `${nextItem.track.id}.${recordedAudio.extension}`,
              {
                title: nextItem.track.title,
                artist: nextItem.track.artist,
                albumArtist: nextItem.track.albumArtist || nextItem.track.artist,
                album: nextItem.track.album,
                year: nextItem.track.year,
                trackNumber: String(nextItem.track.trackNumber || 1),
                totalTracks: String(nextItem.track.totalTracks || 1),
                discNumber: String(nextItem.track.discNumber || 1),
                genre: nextItem.track.genre || '',
                isrc: nextItem.track.isrc || '',
                playlistName: nextItem.track.playlistName || nextItem.track.album,
                spotifyUrl: nextItem.track.spotifyUrl || '',
                coverUrl: nextItem.track.coverUrl || '',
                audioPreset: audioPresetRef.current,
                dynamicsMode: dynamicsModeRef.current,
                organizationMode: orgModeRef.current,
                captureSource: 'tab-capture',
              },
              'Error codificando pista.',
            );

            const libTrack = data.track;
            setLibraryTracks((prev) => [libTrack, ...prev]);
            updateQueueItem(nextItem.queueId, {
              status: 'done',
              progress: 100,
              libraryTrack: libTrack,
            });
            if (autoDownloadRef.current) {
              triggerDeviceDownload(libTrack);
            }
          } catch (err: any) {
            updateQueueItem(nextItem.queueId, {
              status: 'error',
              error: err?.message || 'Error en captura Premium.',
            });
            if (
              err?.name === 'NotAllowedError' ||
              err?.message?.includes('Compartir audio')
            ) {
              break;
            }
          }
        } else if (nextItem.track.previewUrl) {
          // Non-Premium fallback: convert available 30s preview stream
          try {
            updateQueueItem(nextItem.queueId, {
              status: 'encoding',
              progress: 50,
              modeLabel: `Preview 30s (${getPresetMeta(audioPresetRef.current).shortLabel})`,
            });
            const data = await apiFetchJson<{track: LibraryTrack}>(
              '/api/convert',
              {
                method: 'POST',
                headers: {'Content-Type': 'application/json'},
                body: JSON.stringify({
                  previewUrl: nextItem.track.previewUrl,
                  title: nextItem.track.title,
                  artist: nextItem.track.artist,
                  albumArtist: nextItem.track.albumArtist || nextItem.track.artist,
                  album: nextItem.track.album,
                  year: nextItem.track.year,
                  trackNumber: nextItem.track.trackNumber,
                  totalTracks: nextItem.track.totalTracks,
                  discNumber: nextItem.track.discNumber,
                  genre: nextItem.track.genre,
                  isrc: nextItem.track.isrc,
                  playlistName: nextItem.track.playlistName || nextItem.track.album,
                  spotifyUrl: nextItem.track.spotifyUrl,
                  coverUrl: nextItem.track.coverUrl,
                  audioPreset: audioPresetRef.current,
                  dynamicsMode: dynamicsModeRef.current,
                  organizationMode: orgModeRef.current,
                  captureSource: 'preview-stream',
                }),
              },
              'Error al convertir stream.',
            );
            const libTrack = data.track;
            setLibraryTracks((prev) => [libTrack, ...prev]);
            updateQueueItem(nextItem.queueId, {
              status: 'done',
              progress: 100,
              libraryTrack: libTrack,
            });
            if (autoDownloadRef.current) {
              triggerDeviceDownload(libTrack);
            }
          } catch (err: any) {
            updateQueueItem(nextItem.queueId, {
              status: 'error',
              error: err?.message || 'Error al descargar previsualización.',
            });
          }
        } else {
          updateQueueItem(nextItem.queueId, {
            status: 'error',
            error:
              'Inicia sesión con Spotify Premium para bajar la pista completa, o ármala en el estudio de captura manual.',
          });
        }
      }
    } finally {
      isQueueRunningRef.current = false;
      setIsQueueRunning(false);
    }
  };

  const stopQueue = async () => {
    stopRequestedRef.current = true;
    if (trackEndedWaiterRef.current) {
      trackEndedWaiterRef.current.resolve();
      trackEndedWaiterRef.current = null;
    }
    if (activeRecorderRef.current && activeRecorderRef.current.isActive()) {
      await activeRecorderRef.current.stop().catch(() => {});
      activeRecorderRef.current = null;
    }
    const pauseDevice =
      activeCaptureDeviceIdRef.current ||
      (captureSourceModeRef.current === 'desktop' ? resolveDesktopDevice()?.id : undefined);
    activeCaptureDeviceIdRef.current = null;
    await sdk.pausePlayback(pauseDevice);
    isQueueRunningRef.current = false;
    setIsQueueRunning(false);
  };

  const createQueueItem = (track: SpotifyTrackItem): DownloadQueueItem => {
    const presetLabel = getPresetMeta(audioPreset).shortLabel;
    const pcDevice = captureSourceMode === 'desktop' ? resolveDesktopDevice() : null;
    return {
      queueId: `${track.id}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      track,
      status: 'waiting',
      progress: 0,
      elapsedSec: 0,
      modeLabel:
        isPremium && captureSourceMode === 'desktop'
          ? pcDevice
            ? `App Spotify PC (${presetLabel})`
            : `App Spotify PC (${presetLabel})`
          : isPremium && sdk.ready
            ? `Completa Premium (${presetLabel})`
            : track.previewUrl
              ? `Preview 30s (${presetLabel})`
              : 'Requiere Spotify Premium',
    };
  };

  const handleAddToQueue = (track: SpotifyTrackItem) => {
    if (queueRef.current.some((q) => q.track.id === track.id && q.status === 'waiting')) {
      notify(`"${track.title}" ya está en la lista de espera.`);
      return;
    }
    setQueue((prev) => [...prev, createQueueItem(track)]);
    notify(`"${track.title}" añadida a la lista de espera.`);
  };

  const handleDownloadTrackNow = (track: SpotifyTrackItem) => {
    if (captureSourceModeRef.current === 'sdk') {
      sdk.activatePlayer();
    }
    const newItem = createQueueItem(track);
    setQueue((prev) => {
      const filtered = prev.filter(
        (q) => !(q.track.id === track.id && q.status === 'waiting'),
      );
      const activeIdx = filtered.findIndex(
        (q) => q.status === 'capturing' || q.status === 'encoding',
      );
      if (activeIdx === -1) {
        return [newItem, ...filtered];
      }
      const next = [...filtered];
      next.splice(activeIdx + 1, 0, newItem);
      return next;
    });
    // Start queue loop on next tick so queueRef sees the new item
    window.setTimeout(() => {
      processQueueLoop();
    }, 30);
    if (!isQueueRunningRef.current) {
      notify(`Iniciando descarga de "${track.title}"...`);
    } else {
      notify(`"${track.title}" colocada como siguiente en la lista de espera.`);
    }
  };

  const handleDownloadCollectionAll = (tracks: SpotifyTrackItem[], startNow: boolean) => {
    if (startNow && captureSourceModeRef.current === 'sdk') sdk.activatePlayer();
    const existingIds = new Set(
      queueRef.current
        .filter((q) => q.status === 'waiting' || q.status === 'capturing' || q.status === 'encoding')
        .map((q) => q.track.id),
    );
    const items = tracks
      .filter((t) => !existingIds.has(t.id))
      .map((t) => createQueueItem(t));

    if (items.length === 0) {
      notify('Todas las pistas ya están en la lista de espera.');
      return;
    }
    setQueue((prev) => [...prev, ...items]);
    if (startNow) {
      setActiveView('queue');
      window.setTimeout(() => {
        processQueueLoop();
      }, 30);
      notify(`Descargando ${items.length} temas en cola...`);
    } else {
      notify(`${items.length} temas añadidos a la lista de espera.`);
    }
  };

  const handleResolveOrSearch = async (queryOrUrl: string) => {
    setLoadingCollection(true);
    try {
      const isSpotifyUri =
        /open\.spotify\.com\//i.test(queryOrUrl) || /^spotify:/i.test(queryOrUrl);
      const col = isSpotifyUri
        ? await apiFetchJson<SpotifyCollection>(
            '/api/spotify/resolve',
            {
              method: 'POST',
              headers: {'Content-Type': 'application/json'},
              body: JSON.stringify({url: queryOrUrl}),
            },
            'No se pudo cargar la música.',
          )
        : await apiFetchJson<SpotifyCollection>(
            `/api/spotify/search?q=${encodeURIComponent(queryOrUrl)}`,
            {},
            'No se pudo cargar la música.',
          );

      setCollection(col);
      if (col.tracks[0]) {
        setArmedTrack({
          ...col.tracks[0],
          playlistName:
            col.tracks[0].playlistName ||
            (col.type === 'playlist' ? col.name : col.tracks[0].album),
        });
      }
    } catch (err: any) {
      notify(err?.message || 'Error al consultar Spotify.', true);
    } finally {
      setLoadingCollection(false);
    }
  };

  const handleOpenLikedSongs = async () => {
    setLoadingCollection(true);
    try {
      const data = await apiFetchJson<SpotifyCollection>(
        '/api/spotify/me/tracks',
        {},
        'No se pudieron cargar Tus Me Gusta.',
      );
      setCollection(data);
      if (data.tracks?.[0]) setArmedTrack(data.tracks[0]);
    } catch (err: any) {
      notify(err?.message || 'Error al cargar Tus Me Gusta.', true);
    } finally {
      setLoadingCollection(false);
    }
  };

  const handleTrackConverted = (newTrack: LibraryTrack) => {
    setLibraryTracks((prev) => [newTrack, ...prev]);
  };

  const handleReorganize = async (mode: OrganizationMode) => {
    try {
      const data = await apiFetchJson<{
        organizationMode: OrganizationMode;
        tracks: LibraryTrack[];
      }>(
        '/api/library/reorganize',
        {
          method: 'POST',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({mode}),
        },
        'No se pudieron reorganizar las carpetas.',
      );
      setOrganizationMode(data.organizationMode);
      setLibraryTracks(data.tracks);
      notify('Carpetas de la biblioteca reorganizadas automáticamente.');
    } catch (err: any) {
      notify(err?.message || 'No se pudieron reorganizar las carpetas.', true);
    }
  };

  const handleDeleteTrack = async (track: LibraryTrack) => {
    const res = await fetch(`/api/library/${track.id}`, {method: 'DELETE'});
    if (!res.ok) {
      notify('No se pudo eliminar la pista.', true);
      return;
    }
    setLibraryTracks((prev) => prev.filter((t) => t.id !== track.id));
    notify(`"${track.title}" eliminada de la biblioteca.`);
  };

  const handlePlayLibraryTrack = (track: LibraryTrack) => {
    const pQueue: ActiveAudioTrack[] = libraryTracks.map((t) => ({
      id: t.id,
      title: t.title,
      artist: t.artist,
      coverUrl: t.coverUrl,
      streamUrl: `/api/library/${t.id}/stream`,
      formatLabel: t.bitrateLabel,
      libraryTrack: t,
    }));
    const idx = pQueue.findIndex((q) => q.id === track.id);
    setPlayQueue(pQueue);
    setCurrentTrackIndex(idx >= 0 ? idx : 0);
    setIsPlaying(true);
  };

  const handlePlayPreview = (track: SpotifyTrackItem) => {
    if (!track.previewUrl || !collection) return;
    const playable = collection.tracks.filter((t) => Boolean(t.previewUrl));
    const pQueue: ActiveAudioTrack[] = playable.map((t) => ({
      id: `preview-${t.id}`,
      title: t.title,
      artist: t.artist,
      coverUrl: t.coverUrl,
      streamUrl: t.previewUrl!,
      formatLabel: 'Preview Spotify',
    }));
    const idx = pQueue.findIndex((q) => q.id === `preview-${track.id}`);
    setPlayQueue(pQueue);
    setCurrentTrackIndex(idx >= 0 ? idx : 0);
    setIsPlaying(true);
  };

  const currentTrack =
    currentTrackIndex >= 0 && currentTrackIndex < playQueue.length
      ? playQueue[currentTrackIndex]
      : null;

  const activeQueueCount = queue.filter(
    (q) => q.status === 'waiting' || q.status === 'capturing' || q.status === 'encoding',
  ).length;

  return (
    <div className="h-dvh w-full overflow-hidden flex flex-col bg-black text-white">
      {/* Main Workspace Split */}
      <div className="flex-1 min-h-0 min-w-0 flex">
        <Sidebar
          activeView={activeView}
          onSelectView={setActiveView}
          queueCount={activeQueueCount}
          isQueueRunning={isQueueRunning}
          libraryTracks={libraryTracks}
          organizationMode={organizationMode}
          selectedFolder={selectedFolder}
          onSelectFolder={setSelectedFolder}
          spotifyConnected={authStatus.connected}
          isPremium={isPremium}
          userPlaylists={userPlaylists}
          onOpenPlaylistUrl={(url) => handleResolveOrSearch(url)}
          onOpenLikedSongs={handleOpenLikedSongs}
          mobileOpen={mobileMenuOpen}
          onCloseMobile={() => setMobileMenuOpen(false)}
        />

        {/* Right Main Viewport */}
        <div className="flex-1 min-w-0 min-h-0 flex flex-col p-2 lg:pl-0">
          <div className="flex-1 min-h-0 min-w-0 bg-[#121212] rounded-none border-2 border-white/20 flex flex-col overflow-hidden">
            {/* Clean 3-Zone Top Bar */}
            <header className="h-14 px-3 sm:px-5 border-b-2 border-white/15 flex items-center justify-between gap-2 sm:gap-4 shrink-0 bg-[#121212]">
              {/* Zone 1: Mobile toggle + Current Section */}
              <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1 lg:flex-initial">
                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(true)}
                  className="lg:hidden p-1.5 text-neutral-300 hover:text-white rounded-none border border-white/15 transition-colors shrink-0"
                  aria-label="Abrir navegación"
                >
                  <Menu size={18} />
                </button>
                <span className="font-display text-xs sm:text-sm font-bold text-white truncate tracking-wide">
                  {activeView === 'explore'
                    ? 'ESTUDIO DE CAPTURA'
                    : activeView === 'queue'
                      ? 'LISTA DE ESPERA'
                      : 'BIBLIOTECA MP3'}
                </span>
              </div>

              {/* Zone 2: Clean single-line view links (visible on wide viewports where space permits) */}
              <nav
                className="hidden xl:flex items-center gap-6 text-xs font-medium text-neutral-400 shrink-0"
                aria-label="Vistas principales"
              >
                <button
                  type="button"
                  onClick={() => setActiveView('explore')}
                  className={`whitespace-nowrap shrink-0 transition-colors hover:text-white ${
                    activeView === 'explore'
                      ? 'text-[#1DB954] underline underline-offset-4 decoration-2 decoration-[#1DB954]'
                      : ''
                  }`}
                >
                  Explorar Spotify
                </button>
                <button
                  type="button"
                  onClick={() => setActiveView('queue')}
                  className={`whitespace-nowrap shrink-0 transition-colors hover:text-white ${
                    activeView === 'queue'
                      ? 'text-[#1DB954] underline underline-offset-4 decoration-2 decoration-[#1DB954]'
                      : ''
                  }`}
                >
                  Lista de espera{activeQueueCount > 0 ? ` [${activeQueueCount}]` : ''}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setActiveView('library');
                    setSelectedFolder(null);
                  }}
                  className={`whitespace-nowrap shrink-0 transition-colors hover:text-white ${
                    activeView === 'library'
                      ? 'text-[#1DB954] underline underline-offset-4 decoration-2 decoration-[#1DB954]'
                      : ''
                  }`}
                >
                  Carpetas e ID3
                </button>
              </nav>

              {/* Zone 3: PWA Install + Spotify Auth */}
              <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 min-w-0">
                <PWAInstallButton />
                {authStatus.connected && authStatus.user ? (
                  <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                    <span className="hidden sm:inline text-xs font-medium text-neutral-200 truncate max-w-[140px] lg:max-w-[180px]">
                      {authStatus.user.displayName}
                      {isPremium ? ' · PREMIUM' : ''}
                    </span>
                    <button
                      type="button"
                      onClick={handleSwitchAccount}
                      className="px-2.5 py-1 rounded-none bg-[#181818] hover:bg-[#242424] border border-white/20 text-[11px] font-medium text-neutral-200 transition-colors whitespace-nowrap shrink-0"
                      title="Ingresar con otra cuenta o credenciales de Spotify"
                    >
                      <span className="sm:hidden">Cuenta</span>
                      <span className="hidden sm:inline">Cambiar cuenta</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleLogoutSpotify}
                      className="p-1.5 text-neutral-400 hover:text-white rounded-none border border-transparent hover:border-white/20 transition-colors shrink-0"
                      title="Desconectar cuenta de Spotify"
                      aria-label="Desconectar Spotify"
                    >
                      <LogOut size={15} />
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={handleConnectSpotify}
                    className="inline-flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-1.5 rounded-none bg-[#242424] hover:bg-[#2e2e2e] border-2 border-white/20 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0"
                  >
                    <Music2 size={14} className="text-[#1DB954] shrink-0" />
                    <span className="sm:hidden">Spotify</span>
                    <span className="hidden sm:inline">Iniciar sesión Spotify</span>
                  </button>
                )}
              </div>
            </header>

            {/* Compact View Switcher on Mobile & Tablet (< xl) */}
            <nav
              className="flex xl:hidden items-center gap-1.5 px-3 py-1.5 border-b-2 border-white/10 bg-black text-xs font-medium text-neutral-400 overflow-x-auto shrink-0"
              aria-label="Navegación rápida"
            >
              <button
                type="button"
                onClick={() => setActiveView('explore')}
                className={`px-2.5 py-1 rounded-none border whitespace-nowrap shrink-0 transition-colors ${
                  activeView === 'explore'
                    ? 'bg-[#181818] text-[#1DB954] border-[#1DB954]'
                    : 'border-transparent hover:text-white'
                }`}
              >
                Explorar
              </button>
              <button
                type="button"
                onClick={() => setActiveView('queue')}
                className={`px-2.5 py-1 rounded-none border whitespace-nowrap shrink-0 transition-colors ${
                  activeView === 'queue'
                    ? 'bg-[#181818] text-[#1DB954] border-[#1DB954]'
                    : 'border-transparent hover:text-white'
                }`}
              >
                Espera{activeQueueCount > 0 ? ` [${activeQueueCount}]` : ''}
              </button>
              <button
                type="button"
                onClick={() => {
                  setActiveView('library');
                  setSelectedFolder(null);
                }}
                className={`px-2.5 py-1 rounded-none border whitespace-nowrap shrink-0 transition-colors ${
                  activeView === 'library'
                    ? 'bg-[#181818] text-[#1DB954] border-[#1DB954]'
                    : 'border-transparent hover:text-white'
                }`}
              >
                Biblioteca [{libraryTracks.length}]
              </button>
            </nav>

            {/* Scrollable Main Content */}
            <main className="flex-1 min-h-0 min-w-0 overflow-y-auto overflow-x-hidden px-3 sm:px-6 pt-5">
              {activeView === 'explore' && (
                <SpotifyExplorer
                  collection={collection}
                  loadingCollection={loadingCollection}
                  onResolveOrSearch={handleResolveOrSearch}
                  armedTrack={armedTrack}
                  onArmTrack={setArmedTrack}
                  audioPreset={audioPreset}
                  onChangePreset={setAudioPreset}
                  dynamicsMode={dynamicsMode}
                  onChangeDynamicsMode={setDynamicsMode}
                  captureSourceMode={captureSourceMode}
                  onChangeCaptureSourceMode={handleChangeCaptureSourceMode}
                  organizationMode={organizationMode}
                  spotifyConnected={authStatus.connected}
                  isPremium={isPremium}
                  sdkReady={sdk.ready}
                  sdkDeviceId={sdk.deviceId}
                  playerState={spotifyPlayerState}
                  loadingPlayerState={loadingPlayerState}
                  applyingSpotifyParams={applyingSpotifyParams}
                  spotifyAutoConfigured={spotifyAutoConfigured}
                  onRefreshPlayerState={async () => {
                    await refreshSpotifyPlayerState();
                  }}
                  onConfigurePlayer={configureSpotifyPlayer}
                  onApplyOptimalProfile={() => applyOptimalSpotifyProfile(false)}
                  onConnectSpotify={handleConnectSpotify}
                  onShowOAuthConfig={() => setShowOAuthSetupInfo(true)}
                  onTrackConverted={handleTrackConverted}
                  onPlayPreview={handlePlayPreview}
                  activeStreamId={currentTrack?.id}
                  queue={queue}
                  onDownloadTrackNow={handleDownloadTrackNow}
                  onAddToQueue={handleAddToQueue}
                  onDownloadCollectionAll={handleDownloadCollectionAll}
                  onNotify={notify}
                />
              )}

              {activeView === 'queue' && (
                <QueueExplorer
                  queue={queue}
                  isQueueRunning={isQueueRunning}
                  hasActiveTabStream={hasActiveTabStream}
                  silentCapture={silentCapture}
                  localAudioSuppressed={localAudioSuppressed}
                  onToggleSilentCapture={handleToggleSilentCapture}
                  autoDownloadToDevice={autoDownloadToDevice}
                  onToggleAutoDownload={() => setAutoDownloadToDevice((v) => !v)}
                  audioPreset={audioPreset}
                  onChangePreset={setAudioPreset}
                  captureSourceMode={captureSourceMode}
                  onChangeCaptureSourceMode={handleChangeCaptureSourceMode}
                  desktopDeviceName={resolveDesktopDevice(spotifyPlayerState)?.name || null}
                  spotifyConnected={authStatus.connected}
                  isPremium={isPremium}
                  sdkReady={sdk.ready}
                  sdkError={sdk.error}
                  onConnectSpotify={handleConnectSpotify}
                  onStartQueue={() => {
                    if (captureSourceModeRef.current === 'sdk') {
                      sdk.activatePlayer();
                    }
                    processQueueLoop();
                  }}
                  onStopQueue={stopQueue}
                  onRemoveItem={(queueId) =>
                    setQueue((prev) => prev.filter((q) => q.queueId !== queueId))
                  }
                  onMoveUp={(queueId) =>
                    setQueue((prev) => {
                      const idx = prev.findIndex((q) => q.queueId === queueId);
                      if (idx <= 0) return prev;
                      const copy = [...prev];
                      const [item] = copy.splice(idx, 1);
                      copy.splice(idx - 1, 0, item);
                      return copy;
                    })
                  }
                  onClearCompleted={() =>
                    setQueue((prev) =>
                      prev.filter((q) => q.status !== 'done' && q.status !== 'error'),
                    )
                  }
                  onPlayLibraryTrack={handlePlayLibraryTrack}
                  onDownloadTrack={triggerDeviceDownload}
                  onEditId3={setEditingTrack}
                  onGoExplore={() => setActiveView('explore')}
                />
              )}

              {activeView === 'library' && (
                <LibraryExplorer
                  tracks={libraryTracks}
                  organizationMode={organizationMode}
                  selectedFolder={selectedFolder}
                  onSelectFolder={setSelectedFolder}
                  onReorganize={handleReorganize}
                  onPlayTrack={handlePlayLibraryTrack}
                  activeTrackId={currentTrack?.id}
                  onEditId3={setEditingTrack}
                  onDownloadTrack={triggerDeviceDownload}
                  onExportZip={handleExportZip}
                  onDeleteTrack={handleDeleteTrack}
                  onGoExplore={() => setActiveView('explore')}
                />
              )}
            </main>
          </div>
        </div>
      </div>

      {/* Persistent Spotify-style Bottom Player */}
      <PlayerBar
        currentTrack={currentTrack}
        isPlaying={isPlaying}
        onTogglePlay={() => setIsPlaying((p) => !p)}
        onNext={() => {
          if (currentTrackIndex < playQueue.length - 1) {
            setCurrentTrackIndex((i) => i + 1);
            setIsPlaying(true);
          }
        }}
        onPrev={() => {
          if (currentTrackIndex > 0) {
            setCurrentTrackIndex((i) => i - 1);
            setIsPlaying(true);
          }
        }}
        hasNext={currentTrackIndex >= 0 && currentTrackIndex < playQueue.length - 1}
        hasPrev={currentTrackIndex > 0}
        onEditId3={(tr) => setEditingTrack(tr)}
        onDownloadTrack={triggerDeviceDownload}
      />

      {/* Slide-over ID3 Editor */}
      <Id3EditorDrawer
        track={editingTrack}
        onClose={() => setEditingTrack(null)}
        onSaved={(updated) => {
          setLibraryTracks((prev) =>
            prev.map((t) => (t.id === updated.id ? updated : t)),
          );
        }}
        onNotify={notify}
      />

      {/* OAuth Configuration Guide Modal */}
      {showOAuthSetupInfo && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/85"
            onClick={() => setShowOAuthSetupInfo(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-lg bg-[#121212] border-2 border-white/25 rounded-none p-6 space-y-4 shadow-[4px_4px_0_#1DB954]">
            <div className="flex items-center justify-between border-b-2 border-white/10 pb-3">
              <h2 className="font-display text-sm sm:text-base font-bold text-white">
                Conectar inicio de sesión con Spotify Premium
              </h2>
              <button
                type="button"
                onClick={() => setShowOAuthSetupInfo(false)}
                className="p-1 text-neutral-400 hover:text-white rounded-none border border-transparent hover:border-white/20"
                aria-label="Cerrar"
              >
                <X size={18} />
              </button>
            </div>
            <p className="text-xs text-neutral-300 leading-relaxed">
              Para habilitar el inicio de sesión con tu cuenta Spotify Premium (y desbloquear
              reproducción y captura de pistas completas a 320 kbps), registra esta aplicación en
              tu panel de Spotify Developer y añade las variables de entorno del servidor:
            </p>
            <div className="bg-[#181818] border border-white/15 rounded-none p-3.5 space-y-3 text-xs">
              <div>
                <p className="text-neutral-400">
                  1. Configura estas variables en el panel <strong className="text-white">Secrets</strong> de AI Studio:
                </p>
                <p className="font-mono text-white mt-1">
                  SPOTIFY_CLIENT_ID y SPOTIFY_CLIENT_SECRET
                </p>
              </div>
              <div>
                <div className="flex items-center justify-between gap-2">
                  <p className="text-neutral-400">
                    2. Añade esta Redirect URI exacta en Settings → Redirect URIs de tu Spotify Developer Dashboard (pulsa <strong className="text-white">Add</strong> y luego <strong className="text-white">Save</strong> abajo):
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(authStatus.redirectUri);
                      notify('Redirect URI copiada al portapapeles.');
                    }}
                    className="text-[#1DB954] hover:underline font-medium shrink-0"
                  >
                    Copiar URI
                  </button>
                </div>
                <p className="font-mono text-[#1DB954] break-all mt-1 select-all">
                  {authStatus.redirectUri}
                </p>
              </div>
            </div>
            <div className="flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={handleReloadCredentials}
                className="px-4 py-2 rounded-none bg-[#242424] hover:bg-[#2e2e2e] border-2 border-white/20 text-white text-xs font-semibold transition-colors"
              >
                Verificar y conectar
              </button>
              <button
                type="button"
                onClick={() => setShowOAuthSetupInfo(false)}
                className="px-4 py-2 rounded-none bg-[#1DB954] hover:bg-[#1ED760] text-black text-xs font-bold transition-colors shadow-[2px_2px_0_#FFFFFF]"
              >
                Cerrar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Offline Indicator */}
      <OfflineIndicator />

      {/* Clean Toast Feedback */}
      {toast && (
        <div
          role="status"
          className={`fixed bottom-24 right-6 z-50 max-w-sm bg-[#121212] border-2 rounded-none px-4 py-3 shadow-[3px_3px_0_#000000] flex items-start gap-2.5 text-xs ${
            toast.isError
              ? 'border-red-500/70 text-red-200'
              : 'border-[#1DB954] text-white'
          }`}
        >
          {toast.isError ? (
            <AlertCircle size={15} className="text-red-400 shrink-0 mt-0.5" />
          ) : (
            <CheckCircle2 size={15} className="text-[#1DB954] shrink-0 mt-0.5" />
          )}
          <span className="leading-relaxed">{toast.text}</span>
        </div>
      )}
    </div>
  );
}
