import React, { useEffect, useState, useRef } from 'react';
import { ShieldAlert } from 'lucide-react';

/**
 * Protection anti-capture d'écran CDAR (active uniquement une fois connecté) :
 * - Bloque les raccourcis de capture d'écran (PrintScreen, Win+Shift+S, Cmd+Shift+3/4/5/6) et l'impression (Ctrl/Cmd+P)
 * - Masque l'affichage uniquement si l'onglet devient masqué (document.hidden)
 * - N'entrave ni le clic droit global, ni la sélection/copie de texte, ni les sélecteurs de fichiers ou menus natifs
 */
export default function ScreenCaptureGuard({ currentUser }) {
  const isAuthenticated = Boolean(currentUser);
  const [captureBlocked, setCaptureBlocked] = useState(false);
  const [blockReason, setBlockReason] = useState('');
  const [tabHidden, setTabHidden] = useState(false);
  const timerRef = useRef(null);

  const triggerBlackout = (reason) => {
    setBlockReason(reason || "Capture d'écran non autorisée pour les comptes connectés sur CDAR.");
    setCaptureBlocked(true);
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText('Contenu protégé CDAR — Capture non autorisée').catch(() => {});
    }
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      setCaptureBlocked(false);
    }, 3500);
  };

  useEffect(() => {
    if (!isAuthenticated) {
      document.body.classList.remove('cdar-capture-protected');
      setCaptureBlocked(false);
      setTabHidden(false);
      return;
    }

    document.body.classList.add('cdar-capture-protected');

    const handleKeyEvent = (e) => {
      const key = (e.key || '').toLowerCase();
      const code = (e.code || '').toLowerCase();
      const isCtrlOrCmd = e.ctrlKey || e.metaKey;

      // 1. Touche PrintScreen / ImpÉcr
      if (key === 'printscreen' || code === 'printscreen' || e.keyCode === 44) {
        e.preventDefault();
        e.stopPropagation();
        triggerBlackout("🚫 Capture d'écran bloquée : les captures ne sont pas autorisées une fois connecté sur CDAR.");
        return;
      }

      // 2. Raccourcis OS capture d'écran (Win+Shift+S, Cmd+Shift+3/4/5/6)
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && ['s', '3', '4', '5', '6'].includes(key)) {
        e.preventDefault();
        e.stopPropagation();
        triggerBlackout("🚫 Outil de capture système détecté et bloqué sur CDAR.");
        return;
      }

      // 3. Impression / Export PDF uniquement (sans bloquer les raccourcis d'usage courant)
      if (isCtrlOrCmd && key === 'p') {
        e.preventDefault();
        e.stopPropagation();
        triggerBlackout("🚫 L'impression de cette page protégée n'est pas autorisée.");
      }
    };

    // Bloque uniquement le glisser-déposer direct des médias protégés (vidéo / audio)
    const handleDragStart = (e) => {
      const tag = e.target?.tagName;
      if (tag === 'VIDEO' || tag === 'AUDIO') {
        e.preventDefault();
      }
    };

    const handleVisibilityChange = () => {
      setTabHidden(document.hidden);
    };

    window.addEventListener('keydown', handleKeyEvent, true);
    window.addEventListener('keyup', handleKeyEvent, true);
    document.addEventListener('dragstart', handleDragStart, true);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      document.body.classList.remove('cdar-capture-protected');
      window.removeEventListener('keydown', handleKeyEvent, true);
      window.removeEventListener('keyup', handleKeyEvent, true);
      document.removeEventListener('dragstart', handleDragStart, true);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [isAuthenticated]);

  if (!isAuthenticated) {
    return null;
  }

  return (
    <>
      {/* Voile noir bloquant uniquement en cas de capture détectée ou d'onglet masqué */}
      {(captureBlocked || tabHidden) && (
        <div
          className="fixed inset-0 z-[9999] bg-[#05050A] flex flex-col items-center justify-center p-6 text-center space-y-4 select-none"
          style={{ backdropFilter: 'blur(32px)' }}
        >
          <div className="w-16 h-16 rounded-2xl bg-rose-500/20 border border-rose-500/40 text-rose-400 flex items-center justify-center shadow-2xl">
            <ShieldAlert className="w-8 h-8" />
          </div>
          <div className="max-w-md space-y-2">
            <h2 className="text-lg sm:text-xl font-black text-white">
              Écran Protégé — Captures Interdites
            </h2>
            <p className="text-xs sm:text-sm text-gray-300 leading-relaxed">
              {captureBlocked
                ? blockReason
                : "Pour protéger les œuvres exclusives des créateurs de contenu CDAR, l'affichage est masqué lorsque l'onglet est en arrière-plan."}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              setCaptureBlocked(false);
              setTabHidden(false);
            }}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#FF5500] to-[#FF8C00] text-white font-black text-xs shadow-lg hover:brightness-110"
          >
            Revenir à la plateforme
          </button>
        </div>
      )}
    </>
  );
}
