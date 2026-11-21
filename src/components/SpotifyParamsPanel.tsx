import {RefreshCw, Sliders, Volume2} from 'lucide-react';
import {useState} from 'react';
import type {DynamicsMode, SpotifyPlayerState} from '../types';

interface SpotifyParamsPanelProps {
  spotifyConnected: boolean;
  isPremium: boolean;
  sdkReady: boolean;
  sdkDeviceId: string | null;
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
              {autoConfigured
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
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3">
            {/* 1. Active Spotify Connect Device */}
            <div className="bg-[#121212] border border-white/15 rounded-none p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-mono text-[#1DB954] font-semibold">
                  DISPOSITIVO SPOTIFY
                </span>
                <span className="text-[11px] font-mono text-neutral-500">
                  {sdkReady ? 'SDK LISTO' : isPremium ? 'CONECTADO' : 'FREE'}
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

          <p className="text-[11px] text-neutral-400 leading-relaxed">
            <span className="text-[#1DB954] font-semibold">Nota técnica:</span> El reproductor web
            integrado (Web Playback SDK) ya entrega el flujo Premium sin limitador de normalización
            al 100% en 24 bits. Si capturas manualmente desde la app de escritorio de Spotify,
            desactiva <span className="text-white">Normalizar el volumen</span> y fija{' '}
            <span className="text-white">Calidad de streaming: Muy alta</span> dentro de Spotify
            Desktop (Spotify no permite modificar preferencias locales de escritorio por API).
          </p>
        </div>
      )}
    </section>
  );
}
