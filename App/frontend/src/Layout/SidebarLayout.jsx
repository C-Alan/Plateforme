import React, { useState } from 'react';
import { PanelLeftClose, PanelLeftOpen, Menu, X, Search } from 'lucide-react';
import SidebarNav from './SidebarNav';

/**
 * Page Layout dédiée pour la Sidebar CDAR :
 * - Orchestre l'architecture 2 colonnes (Sidebar fixe à gauche + contenu principal à droite).
 * - Gère le repli/déploiement desktop de la sidebar (mémorisé dans localStorage).
 * - Fournit un tiroir latéral (drawer) accessible sur mobile et tablette.
 */
export default function SidebarLayout({
  sidebarProps = {},
  mobileTitle = 'Menu de navigation',
  searchQuery,
  onSearchChange,
  onSearchSubmit,
  searchPlaceholder = 'Rechercher créateurs, titres, actualités...',
  bottomPaddingClass = 'pb-20 lg:pb-6',
  contentClassName = 'space-y-4',
  children,
}) {
  const [internalSearch, setInternalSearch] = useState('');
  const activeQuery = searchQuery !== undefined ? searchQuery : internalSearch;
  const handleQueryChange = (val) => {
    if (onSearchChange) {
      onSearchChange(val);
    } else {
      setInternalSearch(val);
    }
  };
  const [compact, setCompact] = useState(() => {
    try {
      return localStorage.getItem('cdar_sidebar_compact') === 'true';
    } catch {
      return false;
    }
  });
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  const toggleCompact = () => {
    const next = !compact;
    setCompact(next);
    try {
      localStorage.setItem('cdar_sidebar_compact', String(next));
    } catch {
      // Ignore storage errors
    }
  };

  // Ferme le tiroir mobile automatiquement après un clic de navigation
  const wrappedSidebarProps = {
    ...sidebarProps,
    onSelectFanTab: sidebarProps.onSelectFanTab
      ? (tab) => {
          setMobileDrawerOpen(false);
          sidebarProps.onSelectFanTab(tab);
        }
      : undefined,
    onSelectArtistTab: sidebarProps.onSelectArtistTab
      ? (tab) => {
          setMobileDrawerOpen(false);
          sidebarProps.onSelectArtistTab(tab);
        }
      : undefined,
    onSelectAdminTab: sidebarProps.onSelectAdminTab
      ? (tab) => {
          setMobileDrawerOpen(false);
          sidebarProps.onSelectAdminTab(tab);
        }
      : undefined,
    onQuickHighlight: sidebarProps.onQuickHighlight
      ? (hl) => {
          setMobileDrawerOpen(false);
          sidebarProps.onQuickHighlight(hl);
        }
      : undefined,
  };

  return (
    <div className={`w-full ${bottomPaddingClass} transition-colors`}>
      {/* Barre Mobile / Tablette : Bouton icône Sidebar uniquement + Barre de recherche */}
      <div className="lg:hidden flex items-center gap-2.5 mb-4">
        <button
          type="button"
          onClick={() => setMobileDrawerOpen(true)}
          aria-label="Ouvrir le menu"
          className="p-2.5 rounded-2xl glass-panel border border-slate-200 dark:border-white/10 shadow-sm text-slate-900 dark:text-white flex-shrink-0 hover:border-amber-500/40 transition-colors"
        >
          <Menu className="w-5 h-5 text-[#FF7A00]" />
        </button>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (onSearchSubmit) onSearchSubmit(activeQuery);
          }}
          className="relative flex-1 flex items-center"
        >
          <Search className="w-4 h-4 text-amber-500 dark:text-amber-400 absolute left-3.5 pointer-events-none" />
          <input
            type="text"
            value={activeQuery}
            onChange={(e) => handleQueryChange(e.target.value)}
            placeholder={searchPlaceholder}
            className="w-full glass-panel bg-white/85 dark:bg-[#12121E]/90 border border-slate-200 dark:border-white/10 rounded-2xl pl-10 pr-8 py-2.5 text-slate-900 dark:text-white text-xs placeholder-slate-400 dark:placeholder-gray-400 focus:outline-none focus:border-[#FF7A00] focus:ring-1 focus:ring-[#FF7A00] transition-all shadow-sm"
          />
          {activeQuery && (
            <button
              type="button"
              onClick={() => handleQueryChange('')}
              aria-label="Effacer la recherche"
              className="absolute right-2.5 w-5 h-5 rounded-full bg-slate-200 dark:bg-white/10 hover:bg-slate-300 dark:hover:bg-white/20 flex items-center justify-center text-slate-600 dark:text-gray-300"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </form>
      </div>

      {/* Tiroir Latéral Mobile / Tablette */}
      {mobileDrawerOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-sm animate-in fade-in duration-150"
            onClick={() => setMobileDrawerOpen(false)}
          />
          <div className="relative z-10 w-80 max-w-[85vw] h-full bg-white dark:bg-[#0E0E18] border-r border-slate-200 dark:border-white/10 p-4 shadow-2xl flex flex-col">
            <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-200 dark:border-white/10">
              <span className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-white">
                {mobileTitle}
              </span>
              <button
                type="button"
                onClick={() => setMobileDrawerOpen(false)}
                className="w-8 h-8 rounded-xl bg-slate-100 dark:bg-white/10 flex items-center justify-center text-slate-600 dark:text-gray-300"
                aria-label="Fermer le menu"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="flex-1 overflow-y-auto no-scrollbar">
              <SidebarNav {...wrappedSidebarProps} compact={false} inDrawer />
            </div>
          </div>
        </div>
      )}

      {/* Architecture 2 Colonnes Desktop (Sidebar Layout dédiée + Contenu Principal) */}
      <div className="flex flex-col lg:flex-row gap-6 items-start">
        <div className="hidden lg:flex flex-col items-end gap-2 sticky top-20 flex-shrink-0">
          <button
            type="button"
            onClick={toggleCompact}
            title={compact ? 'Déplier la barre latérale' : 'Réduire la barre latérale'}
            className="w-full flex items-center justify-between px-3 py-1.5 rounded-xl glass-panel border border-slate-200 dark:border-white/10 text-[11px] font-bold text-slate-600 dark:text-gray-300 hover:text-slate-900 dark:hover:text-white transition-colors"
          >
            {!compact && <span className="uppercase tracking-wider text-[10px]">Barre latérale</span>}
            {compact ? (
              <PanelLeftOpen className="w-4 h-4 mx-auto text-[#FF7A00]" />
            ) : (
              <PanelLeftClose className="w-4 h-4 text-[#FF7A00]" />
            )}
          </button>

          <SidebarNav {...wrappedSidebarProps} compact={compact} />
        </div>

        <section className={`flex-1 min-w-0 w-full ${contentClassName}`}>
          {children}
        </section>
      </div>
    </div>
  );
}
