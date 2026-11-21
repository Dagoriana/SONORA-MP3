import {
  Download,
  ExternalLink,
  Laptop,
  MonitorDown,
  Share,
  Terminal,
  WifiOff,
  X,
} from 'lucide-react';
import {useState} from 'react';
import {useOnlineStatus, usePWAInstall} from '../hooks/usePWAInstall';

export function PWAInstallButton() {
  const {isInstallable, isInstalled, isIOS, isInIframe, install} = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (!accepted) {
        setShowGuideModal(true);
      }
      return;
    }
    setShowGuideModal(true);
  };

  const standaloneUrl = typeof window !== 'undefined' ? window.location.origin : '/';

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-none bg-[#1DB954]/15 hover:bg-[#1DB954]/25 border-2 border-[#1DB954]/60 text-xs font-semibold text-[#1ED760] transition-colors whitespace-nowrap shrink-0"
        title="Instalar Sonora MP3 como aplicación independiente en tu PC"
      >
        <MonitorDown size={14} className="shrink-0" />
        <span className="hidden md:inline">
          {isInstallable ? 'Instalar App PC' : 'App PC'}
        </span>
        <span className="md:hidden">App</span>
      </button>

      {showGuideModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div
            className="fixed inset-0 bg-black/85"
            onClick={() => setShowGuideModal(false)}
            aria-hidden="true"
          />
          <div className="relative z-10 w-full max-w-lg bg-[#121212] border-2 border-white/25 rounded-none p-6 space-y-4 shadow-[4px_4px_0_#1DB954]">
            <div className="flex items-center justify-between gap-3 border-b-2 border-white/10 pb-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-none bg-[#1DB954]/15 border-2 border-[#1DB954]/50 flex items-center justify-center shrink-0">
                  <Laptop size={18} className="text-[#1DB954]" />
                </div>
                <div className="min-w-0">
                  <h2 className="font-display text-sm sm:text-base font-bold text-white truncate">
                    Instalar Sonora MP3 en tu PC
                  </h2>
                  <p className="text-xs text-neutral-400">
                    Ventana independiente con ícono propio en escritorio o menú Inicio
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="p-1 text-neutral-400 hover:text-white rounded-none border border-transparent hover:border-white/20 shrink-0"
                aria-label="Cerrar"
              >
                <X size={18} />
              </button>
            </div>

            {isInIframe && (
              <div className="bg-[#181818] border-2 border-[#1DB954]/50 rounded-none p-3.5 space-y-2.5">
                <p className="text-xs text-neutral-200 leading-relaxed">
                  Estás viendo la aplicación dentro del visor integrado. Para que Windows, macOS o
                  Linux te permitan instalarla como programa independiente (y desbloquear la captura
                  DRM de Spotify Premium sin restricciones), ábrela primero en su propia pestaña:
                </p>
                <a
                  href={standaloneUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 w-full px-4 py-2.5 rounded-none bg-[#1DB954] hover:bg-[#1ED760] text-black text-xs font-bold transition-colors border-2 border-black shadow-[2px_2px_0_#FFFFFF]"
                >
                  <ExternalLink size={14} />
                  Abrir Sonora MP3 en pestaña independiente
                </a>
              </div>
            )}

            {isIOS ? (
              <div className="bg-[#181818] border border-white/15 rounded-none p-4 space-y-2 text-xs text-neutral-300">
                <p className="font-semibold text-white">En iPhone o iPad (Safari):</p>
                <p className="flex items-center gap-2">
                  <span>1. Toca el botón</span>
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-none bg-white/[0.08] text-white font-medium border border-white/15">
                    <Share size={12} /> Compartir
                  </span>
                  <span>en la barra de Safari.</span>
                </p>
                <p>2. Elige «Añadir a pantalla de inicio» y pulsa Añadir.</p>
              </div>
            ) : (
              <div className="bg-[#181818] border border-white/15 rounded-none p-4 space-y-2.5 text-xs text-neutral-300">
                <p className="font-semibold text-white flex items-center gap-1.5">
                  <Download size={14} className="text-[#1DB954]" />
                  Cómo instalar en PC (Chrome / Edge / Brave):
                </p>
                <ol className="list-decimal list-inside space-y-1.5 leading-relaxed">
                  <li>
                    {isInIframe
                      ? 'Haz clic en «Abrir Sonora MP3 en pestaña independiente» arriba.'
                      : 'Pulsa el ícono «Instalar Sonora MP3» en la barra de direcciones (extremo derecho).'}
                  </li>
                  <li>
                    En Chrome o Edge también puedes ir al menú{' '}
                    <span className="text-white font-medium">⋮</span> →{' '}
                    <span className="text-white font-medium">
                      Guardar y compartir (o Aplicaciones)
                    </span>{' '}
                    → <span className="text-white font-medium">Instalar página como aplicación</span>.
                  </li>
                  <li>
                    Se abrirá como programa independiente en tu barra de tareas, con acceso directo
                    en el Escritorio / Menú Inicio.
                  </li>
                </ol>
              </div>
            )}

            <div className="bg-[#181818] border border-white/10 rounded-none p-3.5 text-xs text-neutral-400 space-y-1">
              <p className="font-medium text-neutral-200 flex items-center gap-1.5">
                <Terminal size={13} className="text-[#1DB954]" />
                ¿Prefieres ejecutar el servidor en tu PC 100% offline?
              </p>
              <p className="leading-relaxed">
                Si descargas el código fuente del proyecto en tu computadora con Node.js 20+ y
                FFmpeg instalados, ejecuta{' '}
                <code className="font-mono text-white">npm install && npm run dev</code> y ábrela
                en <code className="font-mono text-[#1DB954]">http://localhost:3000</code>.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2">
              {isInstallable && (
                <button
                  type="button"
                  onClick={() => install()}
                  className="px-4 py-2 rounded-none bg-[#1DB954] hover:bg-[#1ED760] text-black text-xs font-bold transition-colors"
                >
                  Instalar ahora
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="px-4 py-2 rounded-none bg-[#242424] hover:bg-[#2e2e2e] border-2 border-white/20 text-white text-xs font-semibold transition-colors"
              >
                Entendido
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export function OfflineIndicator() {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-24 left-4 z-50 flex items-center gap-2 px-3 py-2 rounded-none bg-[#121212] border-2 border-amber-500/60 text-amber-200 text-xs shadow-xl"
    >
      <WifiOff size={14} className="text-amber-400 shrink-0" />
      <span>Sin conexión — Interfaz disponible en modo aplicación</span>
    </div>
  );
}
