import {Monitor, Radio, RefreshCw, Sliders, Volume2} from 'lucide-react';
import {useState} from 'react';
import type {CaptureSourceMode, DynamicsMode, SpotifyPlayerState} from '../types';

interface SpotifyParamsPanelProps {
  spotifyConnected: boolean;
  isPremium: boolean;
  sdkReady: boolean;
  sdkDeviceId: string | null;
  captureSourceMode: CaptureSourceMode;
  onChangeCaptureSourceMode: (mode: CaptureSourceMode) => void;
  playerState: SpotifyPlayerState | null;
  loadingState: boolean;
  applyingParams: boolean;
  autoConfigured: boolean;
  dynamicsMode: DynamicsMode;
  onChangeDynamicsMode: (mode: DynamicsMode) => void;
  onRefreshState: () => Promise<void>;
  onConfigurePlayer: (opts: {
    deviceId?: string;
    volumePercent?: number;
    shuffle?: boolean;
    repeat?: 'off' | 'track' | 'context';
    transfer?: boolean;
  }) => Promise<void>;
  onApplyOptimalProfile: () => Promise<void>;
}

export function SpotifyParamsPanel({
  spotifyConnected,
  isPremium,
  sdkReady,
  sdkDeviceId,
  captureSourceMode,
  onChangeCaptureSourceMode,
  playerState,
  loadingState,
  applyingParams,
  autoConfigured,
  dynamicsMode,
  onChangeDynamicsMode,
  onRefreshState,
  onConfigurePlayer,
  onApplyOptimalProfile,
}: SpotifyParamsPanelProps) {
  const [expanded, setExpanded] = useState(true);
  const activeDevice = playerState?.activeDevice || null;
  const devices = playerState?.devices || [];
  const desktopDevices = devices.filter((d) => d.id !== sdkDeviceId);
  const currentVolume = activeDevice?.volumePercent ?? 100;
  const [draftVolume, setDraftVolume] = useState<number | null>(null);
  const shownVolume = draftVolume ?? currentVolume;

  if (!spotifyConnected) return null;

  return (
    <section className="bg-[#181818] border-2 border-white/20 rounded-none overflow-hidden">
      <div className="px-4 sm:px-5 py-3 bg-[#121212] border-b-2 border-white/10 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <Sliders size={15} className="text-[#1DB954] shrink-0" />
          <div className="min-w-0">
            <h2 className="font-display text-xs sm:text-sm font-bold text-white truncate">
              PARÁMETROS DE SPOTIFY Y RANGO SONORO
            </h2>
            <p className="text-[11px] font-mono text-neutral-400 truncate">
              {captureSourceMode === 'desktop'
                ? '[MODO PC] Reproducción desde App Spotify Desktop + Audio del sistema'
                : autoConfigured
                  ? '[AUTO] Volumen 100% · Aleatorio OFF · Repetir OFF'
                  : 'Configura salida de Spotify Connect y rango dinámico'}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onRefreshState}
            disabled={loadingState || applyingParams}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-none bg-[#181818] hover:bg-[#242424] border border-white/20 text-xs font-medium text-neutral-300 hover:text-white transition-colors whitespace-nowrap"
            title="Consultar estado actual de Spotify Connect"
          >
            <RefreshCw size={12} className={loadingState ? 'animate-spin text-[#1DB954]' : ''} />
            <span>Actualizar</span>
          </button>

          <button
            type="button"
            onClick={onApplyOptimalProfile}
            disabled={applyingParams}
            className="px-3 py-1.5 rounded-none bg-[#1DB954] hover:bg-[#1ED760] disabled:opacity-50 text-black text-xs font-bold transition-colors whitespace-nowrap"
            title="Fija volumen al 100%, desactiva aleatorio/repetir y selecciona el reproductor HD"
          >
            {applyingParams ? 'Aplicando...' : 'Aplicar perfil HD óptimo'}
          </button>

          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="px-2.5 py-1.5 rounded-none bg-[#181818] hover:bg-[#242424] border border-white/20 text-xs font-mono text-neutral-300 hover:text-white transition-colors whitespace-nowrap"
          >
            {expanded ? '[OCULTAR]' : '[MOSTRAR]'}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="p-4 sm:p-5 space-y-4">
          {/* Capture Source Selector: Integrated Web SDK vs Installed Spotify Desktop App */}
          <div className="bg-[#121212] border border-white/15 rounded-none p-3 flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="space-y-0.5 min-w-0">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-mono text-[#1DB954] font-semibold">
                  ORIGEN DE CAPTURA DE AUDIO
                </span>
                <span className="text-[11px] font-mono text-neutral-500">
                  {captureSourceMode === 'desktop'
                    ? desktopDevices.length > 0
                      ? `[PC DETECTADA: ${desktopDevices[0].name}]`
                      : '[ABRE SPOTIFY EN TU PC Y PULSA ACTUALIZAR]'
                    : '[REPRODUCTOR INTEGRADO EN PESTAÑA]'}
                </span>
              </div>
              <p className="text-[11px] text-neutral-400">
                {captureSourceMode === 'desktop'
                  ? 'Usa tu app de Spotify instalada en el PC (calidad Muy alta) capturando el audio del sistema.'
                  : 'Reproduce dentro de esta pestaña con silencio automático en altavoces (recomendado para grabar sin sonido ambiente).'}
              </p>
            </div>

            <div
              className="flex flex-wrap items-center gap-1.5 shrink-0"
              role="group"
              aria-label="Modo de origen de captura"
            >
              <button
                type="button"
                onClick={() => onChangeCaptureSourceMode('sdk')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-none border text-xs font-mono transition-colors whitespace-nowrap ${
                  captureSourceMode === 'sdk'
                    ? 'bg-[#242424] border-[#1DB954] text-[#1DB954] font-bold'
                    : 'bg-[#181818] border-white/20 text-neutral-400 hover:text-white'
                }`}
              >
                <Radio size={12} />
                <span>Web SDK (Silencioso)</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeCaptureSourceMode('desktop')}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-none border text-xs font-mono transition-colors whitespace-nowrap ${
                  captureSourceMode === 'desktop'
                    ? 'bg-[#242424] border-[#1DB954] text-[#1DB954] font-bold'
                    : 'bg-[#181818] border-white/20 text-neutral-400 hover:text-white'
                }`}
              >
                <Monitor size={12} />
                <span>App Spotify PC</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
            {/* 1. Active Spotify Connect Device */}
            <div className="bg-[#121212] border border-white/15 rounded-none p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-mono text-[#1DB954] font-semibold">
                  DISPOSITIVO SPOTIFY
                </span>
                <span className="text-[11px] font-mono text-neutral-500">
                  {captureSourceMode === 'desktop'
                    ? desktopDevices.length > 0
                      ? 'PC LISTA'
                      : 'SIN PC'
                    : sdkReady
                      ? 'SDK LISTO'
                      : isPremium
                        ? 'CONECTADO'
                        : 'FREE'}
                </span>
              </div>
              <select
                value={activeDevice?.id || sdkDeviceId || ''}
                disabled={applyingParams || devices.length === 0}
                onChange={(e) => {
                  const nextId = e.target.value;
                  if (nextId) {
                    onConfigurePlayer({deviceId: nextId, transfer: true});
                  }
                }}
                className="w-full bg-[#181818] border-2 border-white/20 focus:border-[#1DB954] rounded-none px-2.5 py-1.5 text-xs text-white outline-none"
                aria-label="Dispositivo activo de Spotify"
              >
                {devices.length === 0 ? (
                  <option value="">
                    {sdkReady ? 'Sonora MP3 Studio (Web SDK)' : 'Sin dispositivo activo'}
                  </option>
                ) : (
                  devices.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.type}){d.isActive ? ' *' : ''}
                    </option>
                  ))
                )}
              </select>
            </div>

            {/* 2. Spotify Output Volume (100% HD for max bit depth) */}
            <div className="bg-[#121212] border border-white/15 rounded-none p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-mono text-[#1DB954] font-semibold flex items-center gap-1">
                  <Volume2 size={12} />
                  <span>VOLUMEN SPOTIFY</span>
                </span>
                <button
                  type="button"
                  disabled={applyingParams}
                  onClick={() => {
                    setDraftVolume(null);
                    onConfigurePlayer({
                      deviceId: activeDevice?.id || sdkDeviceId || undefined,
                      volumePercent: 100,
                    });
                  }}
                  className={`font-mono text-[11px] px-1.5 py-0.5 border transition-colors ${
                    shownVolume === 100
                      ? 'border-[#1DB954] text-[#1DB954] bg-[#1DB954]/10'
                      : 'border-white/20 text-neutral-300 hover:text-white'
                  }`}
                >
                  {shownVolume}% [100% HD]
                </button>
              </div>
              <input
                type="range"
                min={0}
                max={100}
                value={shownVolume}
                disabled={applyingParams || (activeDevice ? !activeDevice.supportsVolume : false)}
                onChange={(e) => setDraftVolume(Number(e.target.value))}
                onMouseUp={() => {
                  if (draftVolume !== null) {
                    const val = draftVolume;
                    setDraftVolume(null);
                    onConfigurePlayer({
                      deviceId: activeDevice?.id || sdkDeviceId || undefined,
                      volumePercent: val,
                    });
                  }
                }}
                onTouchEnd={() => {
                  if (draftVolume !== null) {
                    const val = draftVolume;
                    setDraftVolume(null);
                    onConfigurePlayer({
                      deviceId: activeDevice?.id || sdkDeviceId || undefined,
                      volumePercent: val,
                    });
                  }
                }}
                className="w-full accent-[#1DB954] cursor-pointer"
                aria-label="Volumen de salida de Spotify"
              />
            </div>

            {/* 3. Shuffle & Repeat Controls */}
            <div className="bg-[#121212] border border-white/15 rounded-none p-3 space-y-2">
              <span className="block text-[11px] font-mono text-[#1DB954] font-semibold">
                ORDEN DE CAPTURA
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={applyingParams}
                  onClick={() =>
                    onConfigurePlayer({
                      deviceId: activeDevice?.id || sdkDeviceId || undefined,
                      shuffle: !playerState?.shuffleState,
                    })
                  }
                  className={`flex-1 px-2 py-1.5 rounded-none border text-xs font-mono transition-colors whitespace-nowrap ${
                    !playerState?.shuffleState
                      ? 'bg-[#242424] border-[#1DB954] text-[#1DB954]'
                      : 'bg-[#181818] border-white/20 text-neutral-300'
                  }`}
                >
                  Aleat: {playerState?.shuffleState ? 'ON' : 'OFF'}
                </button>
                <button
                  type="button"
                  disabled={applyingParams}
                  onClick={() => {
                    const nextRepeat =
                      playerState?.repeatState === 'off'
                        ? 'context'
                        : playerState?.repeatState === 'context'
                          ? 'track'
                          : 'off';
                    onConfigurePlayer({
                      deviceId: activeDevice?.id || sdkDeviceId || undefined,
                      repeat: nextRepeat,
                    });
                  }}
                  className={`flex-1 px-2 py-1.5 rounded-none border text-xs font-mono transition-colors whitespace-nowrap ${
                    (playerState?.repeatState || 'off') === 'off'
                      ? 'bg-[#242424] border-[#1DB954] text-[#1DB954]'
                      : 'bg-[#181818] border-white/20 text-neutral-300'
                  }`}
                >
                  Rep: {(playerState?.repeatState || 'off').toUpperCase()}
                </button>
              </div>
            </div>

            {/* 4. Audio Dynamic Range Mode on Encode */}
            <div className="bg-[#121212] border border-white/15 rounded-none p-3 space-y-2">
              <span className="block text-[11px] font-mono text-[#1DB954] font-semibold">
                RANGO DINÁMICO FINAL
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => onChangeDynamicsMode('original')}
                  className={`flex-1 px-2 py-1.5 rounded-none border text-[11px] font-mono transition-colors whitespace-nowrap ${
                    dynamicsMode === 'original'
                      ? 'bg-[#242424] border-[#1DB954] text-[#1DB954] font-bold'
                      : 'bg-[#181818] border-white/20 text-neutral-400 hover:text-white'
                  }`}
                  title="Sin compresión ni cambios de ganancia: preserva la dinámica original exacta"
                >
                  Original puro
                </button>
                <button
                  type="button"
                  onClick={() => onChangeDynamicsMode('peak-headroom')}
                  className={`flex-1 px-2 py-1.5 rounded-none border text-[11px] font-mono transition-colors whitespace-nowrap ${
                    dynamicsMode === 'peak-headroom'
                      ? 'bg-[#242424] border-[#1DB954] text-[#1DB954] font-bold'
                      : 'bg-[#181818] border-white/20 text-neutral-400 hover:text-white'
                  }`}
                  title="Sube linealmente pistas bajas hasta -0.3 dBFS sin usar compresor ni limitador"
                >
                  Pico -0.3 dB
                </button>
              </div>
            </div>
          </div>

          {captureSourceMode === 'desktop' ? (
            <p className="text-[11px] text-neutral-300 leading-relaxed border-l-2 border-[#1DB954] pl-3">
              <span className="text-[#1DB954] font-semibold">Modo App Spotify PC:</span>{' '}
              1) En Spotify PC fija <span className="text-white">Calidad de streaming: Muy alta</span>{' '}
              (320 kbps; <span className="text-amber-300">«Alta» es solo 160 kbps y corta en 15 kHz, peor que la web</span>),
              desactiva <span className="text-white">Ajustar calidad automáticamente</span> y{' '}
              <span className="text-white">Normalizar el volumen</span> (si ya habías reproducido la
              canción antes, borra la caché en Spotify). 2) En Windows desactiva mejoras de audio/DSP
              y usa 48 kHz. 3) Al iniciar la bajada, elige{' '}
              <span className="text-white">Toda la pantalla</span> +{' '}
              <span className="text-white">Compartir audio del sistema</span>.
            </p>
          ) : (
            <p className="text-[11px] text-neutral-400 leading-relaxed">
              <span className="text-[#1DB954] font-semibold">Nota técnica:</span> El reproductor web
              integrado (Web Playback SDK) entrega el flujo Premium sin limitador de normalización al
              100% en 24 bits y permite silenciar tus altavoces automáticamente al grabar. Si
              prefieres usar la app instalada en tu computadora, cambia el origen arriba a{' '}
              <span className="text-white">App Spotify PC</span>.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
