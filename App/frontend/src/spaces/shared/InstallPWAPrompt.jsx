import React, { useCallback, useEffect, useState } from 'react';
import { X, Share, MoreVertical, PlusSquare, Download } from 'lucide-react';

const DISMISS_KEY = 'cdar_pwa_install_dismissed_at';
const DISMISS_DAYS = 14;

const isStandalone = () =>
  window.matchMedia?.('(display-mode: standalone)').matches ||
  window.navigator.standalone === true;

const isIos = () => {
  const ua = window.navigator.userAgent || '';
  return (
    /iphone|ipad|ipod/i.test(ua) ||
    (window.navigator.platform === 'MacIntel' && window.navigator.maxTouchPoints > 1)
  );
};

const wasRecentlyDismissed = () => {
  try {
    const raw = localStorage.getItem(DISMISS_KEY);
    if (!raw) return false;
    const ts = Number(raw);
    if (!Number.isFinite(ts)) return false;
    const elapsedDays = (Date.now() - ts) / (1000 * 60 * 60 * 24);
    return elapsedDays < DISMISS_DAYS;
  } catch {
    return false;
  }
};

/**
 * Bandeau discret proposant d'installer l'application CDAR sur mobile.
 *
 * Le bouton « Installer » est toujours présent et cliquable :
 * - si le navigateur a fourni l'invite native (Android/Chrome), il la déclenche ;
 * - sinon (iOS Safari ou invite non disponible), il déplie la marche à suivre manuelle.
 *
 * L'invite native est captée dès le chargement dans index.html (window.__cdarInstallPrompt)
 * car beforeinstallprompt se déclenche souvent avant le montage de React.
 */
export default function InstallPWAPrompt({ hasBottomNav = false }) {
  const [deferredPrompt, setDeferredPrompt] = useState(null);
  const [visible, setVisible] = useState(false);
  const [showSteps, setShowSteps] = useState(false);

  useEffect(() => {
    if (isStandalone() || wasRecentlyDismissed()) return;

    setDeferredPrompt(window.__cdarInstallPrompt || null);
    setVisible(true);

    const onInstallable = () => setDeferredPrompt(window.__cdarInstallPrompt || null);
    const onInstalled = () => {
      window.__cdarInstallPrompt = null;
      setVisible(false);
      setDeferredPrompt(null);
    };

    window.addEventListener('cdar:installable', onInstallable);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('cdar:installable', onInstallable);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const dismiss = useCallback(() => {
    try {
      localStorage.setItem(DISMISS_KEY, String(Date.now()));
    } catch {
      // Ignore storage errors
    }
    setVisible(false);
  }, []);

  const handleInstall = useCallback(async () => {
    if (!deferredPrompt) {
      setShowSteps((v) => !v);
      return;
    }

    try {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice?.outcome === 'dismissed') {
        try {
          localStorage.setItem(DISMISS_KEY, String(Date.now()));
        } catch {
          // Ignore storage errors
        }
      }
    } finally {
      window.__cdarInstallPrompt = null;
      setDeferredPrompt(null);
      setVisible(false);
    }
  }, [deferredPrompt]);

  if (!visible) return null;

  const ios = isIos();
  const bottomClass = hasBottomNav ? 'bottom-20' : 'bottom-4';

  return (
    <div
      role="dialog"
      aria-label="Installer l'application CDAR"
      className={`lg:hidden fixed ${bottomClass} left-3 right-3 z-[55] rounded-2xl border border-slate-200 dark:border-orange-500/30 bg-white/95 dark:bg-[#151522]/95 px-3 py-2.5 shadow-xl dark:shadow-glow-orange backdrop-blur-xl transition-colors`}
    >
      <div className="flex items-center gap-3">
        <img
          src="/android-chrome-192x192.png"
          alt="CDAR"
          className="h-9 w-9 shrink-0 rounded-xl shadow-sm"
        />

        <p className="min-w-0 flex-1 truncate text-xs text-slate-600 dark:text-gray-300">
          <span className="font-bold text-slate-900 dark:text-white">Installer CDAR</span>
          {' · '}accès plus rapide
        </p>

        <button
          type="button"
          onClick={handleInstall}
          aria-expanded={!deferredPrompt ? showSteps : undefined}
          className="inline-flex shrink-0 items-center gap-1.5 rounded-xl bg-gradient-to-r from-[#FF5500] to-[#FF8C00] px-3 py-1.5 text-xs font-extrabold text-white shadow-md transition hover:brightness-110 active:scale-95"
        >
          <Download className="h-3.5 w-3.5" />
          Installer
        </button>

        <button
          type="button"
          onClick={dismiss}
          aria-label="Masquer"
          className="shrink-0 p-1 text-slate-400 dark:text-gray-400 transition-colors hover:text-slate-700 dark:hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {showSteps && !deferredPrompt && (
        <ol className="mt-2.5 space-y-1.5 border-t border-slate-100 dark:border-white/10 pt-2.5 text-xs text-slate-600 dark:text-gray-300">
          <li className="flex items-center gap-1.5">
            <span className="font-bold text-[#FF7A00]">1.</span>
            <span>Appuie sur</span>
            {ios ? (
              <Share className="h-3.5 w-3.5 text-[#FF7A00] shrink-0" />
            ) : (
              <MoreVertical className="h-3.5 w-3.5 text-[#FF7A00] shrink-0" />
            )}
            <span className="font-semibold text-slate-800 dark:text-gray-100">
              {ios ? 'Partager' : 'Menu du navigateur'}
            </span>
          </li>
          <li className="flex items-center gap-1.5">
            <span className="font-bold text-[#FF7A00]">2.</span>
            <span>Choisis</span>
            <PlusSquare className="h-3.5 w-3.5 text-[#FF7A00] shrink-0" />
            <span className="font-semibold text-slate-800 dark:text-gray-100">
              {ios ? "« Sur l'écran d'accueil »" : "« Ajouter à l'écran d'accueil »"}
            </span>
          </li>
        </ol>
      )}
    </div>
  );
}
