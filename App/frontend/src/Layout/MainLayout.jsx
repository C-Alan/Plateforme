import React from 'react';
import Navbar from './Navbar';
import ScreenCaptureGuard from '../spaces/shared/ScreenCaptureGuard';

/**
 * Page Layout racine de la plateforme CDAR :
 * - Protège l'affichage via ScreenCaptureGuard
 * - Rend la barre supérieure globale (Navbar)
 * - Encadre le conteneur principal (<main>) et les surcouches globales (modales, lecteur audio, barre mobile)
 */
export default function MainLayout({
  currentUser,
  theme = 'dark',
  navbarProps = {},
  overlays = null,
  children,
}) {
  return (
    <div
      className={`min-h-screen flex flex-col font-['Plus_Jakarta_Sans',sans-serif] transition-colors duration-300 bg-transparent ${
        theme === 'light' ? 'text-slate-900' : 'text-gray-100'
      }`}
    >
      <ScreenCaptureGuard currentUser={currentUser} />
      <Navbar currentUser={currentUser} theme={theme} {...navbarProps} />

      <main className={`flex-1 w-full mx-auto p-4 sm:p-6 ${currentUser ? 'max-w-7xl' : 'max-w-5xl'}`}>
        {children}
      </main>

      {overlays}
    </div>
  );
}
