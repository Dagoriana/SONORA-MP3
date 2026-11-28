import {useCallback, useEffect, useRef, useState} from 'react';
import {apiFetchJson} from '../utils/format';

declare global {
  interface Window {
    onSpotifyWebPlaybackSDKReady?: () => void;
    Spotify?: {
      Player: new (options: {
        name: string;
        getOAuthToken: (cb: (token: string) => void) => void;
        volume?: number;
      }) => SpotifyWebPlayerInstance;
    };
  }
}

interface SpotifyWebPlayerInstance {
  connect: () => Promise<boolean>;
  disconnect: () => void;
  activateElement?: () => Promise<void>;
  setVolume?: (volume: number) => Promise<void>;
  addListener: (event: string, cb: (state: any) => void) => void;
  removeListener: (event: string) => void;
  pause: () => Promise<void>;
  resume: () => Promise<void>;
  getCurrentState: () => Promise<any>;
}

export interface SpotifySdkState {
  ready: boolean;
  deviceId: string | null;
  error: string | null;
  isPlaying: boolean;
  currentTrackId: string | null;
  positionMs: number;
  durationMs: number;
}

export function useSpotifyWebPlayer(
  enabled: boolean,
  onTrackEnded?: (trackId: string) => void,
) {
  const [state, setState] = useState<SpotifySdkState>({
    ready: false,
    deviceId: null,
    error: null,
    isPlaying: false,
    currentTrackId: null,
    positionMs: 0,
    durationMs: 0,
  });

  const playerRef = useRef<SpotifyWebPlayerInstance | null>(null);
  const deviceIdRef = useRef<string | null>(null);
  const lastPlayingTrackRef = useRef<{id: string; durationMs: number; positionMs: number} | null>(
    null,
  );
  const onTrackEndedRef = useRef(onTrackEnded);
  onTrackEndedRef.current = onTrackEnded;

  useEffect(() => {
    if (!enabled) {
      if (playerRef.current) {
        playerRef.current.disconnect();
        playerRef.current = null;
      }
      setState({
        ready: false,
        deviceId: null,
        error: null,
        isPlaying: false,
        currentTrackId: null,
        positionMs: 0,
        durationMs: 0,
      });
      return;
    }

    let cancelled = false;

    const initPlayer = () => {
      if (cancelled || !window.Spotify?.Player) return;

      const player = new window.Spotify.Player({
        name: 'Sonora MP3 Studio',
        getOAuthToken: async (cb) => {
          try {
            const data = await apiFetchJson<{accessToken?: string}>(
              '/api/auth/spotify/token',
            );
            if (data.accessToken) cb(data.accessToken);
          } catch {
            // Token fetch failed
          }
        },
        volume: 1.0,
      });

      player.addListener('ready', ({device_id}: {device_id: string}) => {
        if (cancelled) return;
        deviceIdRef.current = device_id;
        player.setVolume?.(1.0).catch(() => {});
        setState((prev) => ({...prev, ready: true, deviceId: device_id, error: null}));
        // Pre-register the browser Web Playback SDK device in Spotify Connect
        fetch('/api/spotify/transfer', {
          method: 'POST',
          credentials: 'same-origin',
          headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({deviceId: device_id}),
        }).catch(() => {});
      });

      player.addListener('not_ready', () => {
        if (cancelled) return;
        deviceIdRef.current = null;
        setState((prev) => ({...prev, ready: false, deviceId: null}));
      });

      player.addListener('initialization_error', ({message}: {message: string}) => {
        if (cancelled) return;
        setState((prev) => ({...prev, error: message}));
      });

      player.addListener('authentication_error', ({message}: {message: string}) => {
        if (cancelled) return;
        setState((prev) => ({...prev, error: message}));
      });

      player.addListener('account_error', ({message}: {message: string}) => {
        if (cancelled) return;
        setState((prev) => ({
          ...prev,
          error: `Se requiere Spotify Premium para reproducción completa (${message})`,
        }));
      });

      player.addListener('player_state_changed', (sdkState: any) => {
        if (cancelled || !sdkState) return;
        const currentTrack = sdkState.track_window?.current_track;
        const trackId: string | null = currentTrack?.id || null;
        const durationMs: number = sdkState.duration || 0;
        const positionMs: number = sdkState.position || 0;
        const paused: boolean = Boolean(sdkState.paused);

        // Detect natural end of track: was playing near end, now paused at 0
        const prevTrack = lastPlayingTrackRef.current;
        if (
          prevTrack &&
          paused &&
          positionMs === 0 &&
          prevTrack.positionMs > Math.max(2000, prevTrack.durationMs - 5000)
        ) {
          const endedId = prevTrack.id;
          lastPlayingTrackRef.current = null;
          onTrackEndedRef.current?.(endedId);
        } else if (!paused && trackId) {
          lastPlayingTrackRef.current = {id: trackId, durationMs, positionMs};
        }

        setState((prev) => ({
          ...prev,
          isPlaying: !paused,
          currentTrackId: trackId,
          positionMs,
          durationMs,
        }));
      });

      player.connect();
      playerRef.current = player;
    };

    if (window.Spotify?.Player) {
      initPlayer();
    } else {
      window.onSpotifyWebPlaybackSDKReady = initPlayer;
      if (!document.getElementById('spotify-sdk-script')) {
        const script = document.createElement('script');
        script.id = 'spotify-sdk-script';
        script.src = 'https://sdk.scdn.co/spotify-player.js';
        script.async = true;
        document.body.appendChild(script);
      }
    }

    return () => {
      cancelled = true;
      if (playerRef.current) {
        playerRef.current.disconnect();
        playerRef.current = null;
      }
    };
  }, [enabled]);

  const activatePlayer = useCallback(() => {
    try {
      playerRef.current?.activateElement?.().catch(() => {});
      if (!deviceIdRef.current && playerRef.current) {
        playerRef.current.connect().catch(() => {});
      }
    } catch {
      // Ignore activation errors outside gesture
    }
  }, []);

  const playTrackUri = useCallback(async (trackId: string, overrideDeviceId?: string) => {
    const cleanOverride = overrideDeviceId?.trim();
    let currentDeviceId = cleanOverride || deviceIdRef.current;

    if (!cleanOverride) {
      try {
        await playerRef.current?.activateElement?.();
        await playerRef.current?.setVolume?.(1.0);
      } catch {
        // Ignore if already activated
      }

      if (!currentDeviceId && playerRef.current) {
        await playerRef.current.connect().catch(() => false);
        await new Promise((r) => setTimeout(r, 1200));
        currentDeviceId = deviceIdRef.current;
      }
    }

    if (!currentDeviceId) {
      throw new Error(
        cleanOverride
          ? 'No se encontró el dispositivo Spotify de escritorio activo.'
          : 'El reproductor de Spotify Premium aún no está listo.',
      );
    }

    await apiFetchJson(
      '/api/spotify/play',
      {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          deviceId: currentDeviceId,
          uris: [`spotify:track:${trackId}`],
          positionMs: 0,
        }),
      },
      'No se pudo iniciar la pista en Spotify.',
    );
  }, []);

  const pausePlayback = useCallback(async (overrideDeviceId?: string) => {
    const currentDeviceId = overrideDeviceId?.trim() || deviceIdRef.current;
    if (!currentDeviceId) return;
    await fetch('/api/spotify/pause', {
      method: 'POST',
      credentials: 'same-origin',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify({deviceId: currentDeviceId}),
    }).catch(() => {});
  }, []);

  return {
    ...state,
    activatePlayer,
    playTrackUri,
    pausePlayback,
  };
}
