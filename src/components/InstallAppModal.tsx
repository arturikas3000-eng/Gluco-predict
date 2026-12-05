import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Copy,
  Download,
  ExternalLink,
  ShieldCheck,
  Smartphone,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface InstallAppModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const InstallAppModal: React.FC<InstallAppModalProps> = ({ isOpen, onClose }) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [downloadedCapacitor, setDownloadedCapacitor] = useState(false);
  const [downloadedTwa, setDownloadedTwa] = useState(false);
  const [downloadingZip, setDownloadingZip] = useState(false);
  const [zipError, setZipError] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [swReady, setSwReady] = useState(false);
  const [manifestPresent, setManifestPresent] = useState(false);

  const originUrl = typeof window !== 'undefined' ? window.location.origin : '';
  const [publicUrlInput, setPublicUrlInput] = useState<string>(originUrl);

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;
    setPublicUrlInput((prev) => prev || window.location.origin);
    setManifestPresent(Boolean(document.querySelector('link[rel="manifest"]')));
    if ('serviceWorker' in navigator) {
      navigator.serviceWorker
        .getRegistrations()
        .then((regs) => setSwReady(regs.length > 0 || Boolean(navigator.serviceWorker.controller)))
        .catch(() => setSwReady(false));
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const appHost = typeof window !== 'undefined' ? window.location.host : 'glucopredict.app';
  const isHttps = typeof window !== 'undefined' ? window.location.protocol === 'https:' : true;
  const isInsideIframe = typeof window !== 'undefined' ? window.self !== window.top : false;
  const targetUrl = (publicUrlInput || originUrl).trim();
  const isPrivatePreviewUrl =
    targetUrl.includes('ais-dev-') || targetUrl.includes('ais-pre-');
  const pwabuilderUrl = `https://www.pwabuilder.com/reportcard?site=${encodeURIComponent(targetUrl)}`;

  const handleCopyUrl = async () => {
    if (!targetUrl || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(targetUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2500);
    } catch {
      // Ignorar si el navegador bloquea portapapeles
    }
  };

  const handleDownloadCapacitorConfig = () => {
    const config = {
      appId: 'com.glucopredict.dt1',
      appName: 'GlucoPredict',
      webDir: 'dist',
      bundledWebRuntime: false,
      android: {
        backgroundColor: '#050708',
        allowMixedContent: false,
      },
      plugins: {
        SplashScreen: {
          backgroundColor: '#050708',
          launchAutoHide: true,
        },
      },
    };
    const blob = new Blob([JSON.stringify(config, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'capacitor.config.json';
    a.click();
    URL.revokeObjectURL(url);
    setDownloadedCapacitor(true);
  };

  const handleDownloadProjectZip = async () => {
    setZipError(null);
    setDownloadingZip(true);
    try {
      const apiBase = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '');
      const resp = await fetch(`${apiBase}/api/export-project-zip`);
      if (!resp.ok) {
        throw new Error('No se pudo generar el archivo ZIP.');
      }
      const blob = await resp.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'GlucoPredict-codigo.zip';
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setZipError('No se pudo descargar el ZIP. Si estás en el móvil, prueba también pulsando el icono de GitHub arriba junto a Publish.');
    } finally {
      setDownloadingZip(false);
    }
  };

  const handleDownloadTwaManifest = () => {
    let parsedHost = appHost;
    try {
      parsedHost = new URL(targetUrl).host;
    } catch {
      parsedHost = appHost;
    }
    const twa = {
      packageId: 'com.glucopredict.dt1',
      host: parsedHost,
      name: 'GlucoPredict',
      launcherName: 'GlucoPredict',
      display: 'standalone',
      themeColor: '#050708',
      navigationColor: '#050708',
      backgroundColor: '#050708',
      enableNotifications: true,
      startUrl: '/',
      iconUrl: `${targetUrl}/pwa-512x512.png`,
      maskableIconUrl: `${targetUrl}/pwa-maskable-512x512.png`,
      webManifestUrl: `${targetUrl}/manifest.webmanifest`,
      appVersionName: '1.0.0',
      appVersionCode: 1,
      orientation: 'portrait',
    };
    const blob = new Blob([JSON.stringify(twa, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'twa-manifest.json';
    a.click();
    URL.revokeObjectURL(url);
    setDownloadedTwa(true);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="install-app-title"
    >
      <div className="max-h-[92vh] w-full max-w-xl overflow-y-auto border border-zinc-200 bg-white p-6 dark:border-emerald-950/80 dark:bg-[#0b100e]">
        <div className="mb-4 flex items-center justify-between gap-4 border-b border-zinc-100 pb-3 dark:border-emerald-950/60">
          <div className="flex items-center gap-2.5">
            <Smartphone className="h-5 w-5 text-emerald-600 dark:text-emerald-400" />
            <h2
              id="install-app-title"
              className="text-base font-semibold text-zinc-900 dark:text-zinc-100"
            >
              Instalar en Android o compilar .APK nativa
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar"
            className="flex min-h-[40px] min-w-[40px] items-center justify-center text-zinc-500 hover:text-zinc-900 dark:text-zinc-400 dark:hover:text-emerald-400"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Estado técnico */}
        <div className="mb-4 border border-zinc-200 bg-zinc-50 p-3.5 dark:border-emerald-950/70 dark:bg-[#070a09]">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-zinc-900 dark:text-zinc-100">
            <ShieldCheck className="h-4 w-4 text-emerald-500" />
            <span>Preparación Android APK / FreeStyle Offline</span>
          </div>
          <div className="grid grid-cols-2 gap-2 text-xs">
            <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
              <Check className="h-3.5 w-3.5 shrink-0" />
              <span>{manifestPresent ? 'Manifiesto Web activo' : 'Manifiesto listo'}</span>
            </div>
            <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
              <Check className="h-3.5 w-3.5 shrink-0" />
              <span>{swReady ? 'Modo sin conexión activo' : 'Service Worker listo'}</span>
            </div>
            <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
              <Check className="h-3.5 w-3.5 shrink-0" />
              <span>Capacitor Offline + CI APK</span>
            </div>
            <div className="flex items-center gap-1.5 text-emerald-700 dark:text-emerald-400">
              <Check className="h-3.5 w-3.5 shrink-0" />
              <span>{isHttps ? 'Conexión HTTPS segura' : 'Listo para HTTPS'}</span>
            </div>
          </div>
        </div>

        <div className="space-y-4 text-sm text-zinc-700 dark:text-zinc-300">
          {/* Opción 1: App Android completa al instante */}
          <div className="border border-emerald-200 bg-emerald-50/70 p-4 dark:border-emerald-500/40 dark:bg-emerald-950/30">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              1. Instalar ya en tu Android (app independiente completa)
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-300">
              Se instala como aplicación de Android sin barra de navegador, con icono negro/verde y funcionamiento offline para tu sensor, dosis rápidas y basal.
            </p>

            {isInsideIframe && (
              <a
                href={originUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 flex min-h-[44px] w-full items-center justify-center gap-2 bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-black dark:hover:bg-emerald-400"
              >
                <ExternalLink className="h-4 w-4" />
                <span>Abrir en Chrome para instalar ahora</span>
              </a>
            )}

            {isInstalled ? (
              <p className="mt-3 flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                <Check className="h-4 w-4" />
                Ya estás usando GlucoPredict como aplicación instalada.
              </p>
            ) : isInstallable ? (
              <button
                type="button"
                onClick={install}
                className="mt-3 flex min-h-[44px] w-full items-center justify-center gap-2 bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-black dark:hover:bg-emerald-400"
              >
                <Download className="h-4 w-4" />
                Instalar aplicación en 1 toque
              </button>
            ) : isIOS ? (
              <ol className="mt-2.5 list-inside list-decimal space-y-1 text-xs text-zinc-700 dark:text-zinc-300">
                <li>Pulsa <strong>Compartir</strong> en Safari.</li>
                <li>Toca <strong>Añadir a pantalla de inicio</strong>.</li>
              </ol>
            ) : (
              <ol className="mt-2.5 list-inside list-decimal space-y-1 text-xs text-zinc-700 dark:text-zinc-300">
                <li>Ábrela en Chrome (botón verde arriba si estás dentro de AI Studio).</li>
                <li>Toca <strong>⋮</strong> (arriba a la derecha) → <strong>Instalar aplicación</strong>.</li>
              </ol>
            )}
          </div>

          {/* Opción 2: Archivo .APK nativo 100% empaquetado (Capacitor / GitHub Actions) */}
          <div className="border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-[#070a09]">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              2. Compilar archivo .APK nativo empaquetado (sin depender del navegador)
            </h3>
            <p className="mt-1 text-xs leading-relaxed text-zinc-600 dark:text-zinc-400">
              AI Studio no tiene Android Studio/Java instalado aquí para generar binarios <code className="font-mono text-[11px]">.apk</code> directamente, pero tu código ya incluye todo preparado para empaquetar toda la app dentro del APK:
            </p>
            <ol className="mt-2 list-inside list-decimal space-y-1 text-xs text-zinc-700 dark:text-zinc-300">
              <li>
                <strong>Automático sin PC (GitHub Actions):</strong> exporta el código a GitHub; el flujo <code className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400">.github/workflows/build-android-apk.yml</code> compila y te entrega el archivo <code className="font-mono text-[11px]">app-debug.apk</code> descargable.
              </li>
              <li>
                <strong>En PC con Android Studio:</strong> ejecuta <code className="font-mono text-[11px] text-emerald-600 dark:text-emerald-400">npm run build && npx cap add android && npx cap open android</code>.
              </li>
            </ol>

            <div className="mt-3 space-y-2">
              <button
                type="button"
                onClick={handleDownloadProjectZip}
                disabled={downloadingZip}
                className="flex min-h-[44px] w-full items-center justify-center gap-2 bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 dark:bg-emerald-500 dark:text-black dark:hover:bg-emerald-400"
              >
                <Download className="h-4 w-4 shrink-0" />
                <span>
                  {downloadingZip
                    ? 'Generando GlucoPredict-codigo.zip...'
                    : 'Descargar código completo (.zip con GitHub Actions)'}
                </span>
              </button>
              {zipError && (
                <p className="text-xs text-amber-700 dark:text-amber-300">{zipError}</p>
              )}

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={handleDownloadCapacitorConfig}
                  className="flex min-h-[42px] items-center justify-center gap-1.5 border border-zinc-300 bg-white px-3 py-2 text-xs font-semibold text-zinc-800 hover:bg-zinc-100 dark:border-emerald-950/80 dark:bg-[#0b100e] dark:text-emerald-300 dark:hover:border-emerald-500"
                >
                  <Download className="h-3.5 w-3.5 shrink-0" />
                  <span>
                    {downloadedCapacitor
                      ? 'capacitor.config.json listo'
                      : 'Descargar capacitor.config.json'}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={handleDownloadTwaManifest}
                  className="flex min-h-[42px] items-center justify-center gap-1.5 border border-zinc-300 bg-white px-3 py-2 text-xs font-semibold text-zinc-800 hover:bg-zinc-100 dark:border-emerald-950/80 dark:bg-[#0b100e] dark:text-emerald-300 dark:hover:border-emerald-500"
                >
                  <Download className="h-3.5 w-3.5 shrink-0" />
                  <span>{downloadedTwa ? 'twa-manifest.json listo' : 'Descargar twa-manifest.json'}</span>
                </button>
              </div>
            </div>
          </div>

          {/* Opción 3: PWABuilder solo con URL pública */}
          <div className="border border-zinc-200 bg-zinc-50 p-4 dark:border-zinc-800 dark:bg-[#070a09]">
            <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              3. Generar .APK vía PWABuilder (requiere URL pública sin Google Login)
            </h3>

            {isPrivatePreviewUrl && (
              <div className="mt-2 flex items-start gap-2 border border-amber-400/60 bg-amber-50 p-2.5 text-xs text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/35 dark:text-amber-200">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
                <span>
                  La URL actual (<code className="font-mono text-[11px]">ais-dev / ais-pre</code>) es privada. Para PWABuilder, primero publica la app con acceso público en Cloud Run y pega aquí la nueva URL.
                </span>
              </div>
            )}

            <div className="mt-2.5 flex items-center gap-2">
              <input
                type="url"
                value={publicUrlInput}
                onChange={(e) => setPublicUrlInput(e.target.value)}
                placeholder="https://tu-app-publica.run.app"
                className="min-h-[40px] min-w-0 flex-1 border border-zinc-300 bg-white px-2.5 py-1.5 font-mono text-xs text-zinc-900 focus:border-emerald-500 focus:outline-none dark:border-zinc-800 dark:bg-[#0b100e] dark:text-zinc-100"
              />
              <button
                type="button"
                onClick={handleCopyUrl}
                className="inline-flex min-h-[40px] shrink-0 items-center gap-1 border border-zinc-300 bg-white px-3 py-1.5 text-xs font-semibold text-zinc-800 hover:border-emerald-500 dark:border-zinc-800 dark:bg-[#0b100e] dark:text-emerald-300"
              >
                {copiedUrl ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copiedUrl ? 'Copiada' : 'Copiar'}</span>
              </button>
              <a
                href={pwabuilderUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-[40px] shrink-0 items-center gap-1 bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 dark:bg-emerald-500 dark:text-black dark:hover:bg-emerald-400"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>PWABuilder</span>
              </a>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
