import React from 'react';
import {
  Flame, Compass, Trophy, MessageSquare, Radio, Bookmark, Gift, User,
  LogOut, PlusCircle, Sparkles, BarChart3, Users, Sliders, History,
  Briefcase, Bell, Music, Video, Star, ShieldAlert, DollarSign,
  UserCheck, TrendingUp, ShieldCheck, Sun, Moon
} from 'lucide-react';
import VerifiedBadge from '../spaces/shared/VerifiedBadge';

/**
 * Barre latérale gauche inspirée des réseaux créatifs modernes (profil + 3 métriques + temps forts + menu)
 * strictement harmonisée avec la charte graphique CDAR (mode sombre & mode clair).
 */
export default function SidebarNav({
  currentUser,
  roleMode = 'fan', // 'fan' | 'artist' | 'admin'
  // Navigation Fan
  fanSubTab = 'feed',
  onSelectFanTab,
  // Navigation Créateur de Contenu
  artistActiveTab = 'publish',
  onSelectArtistTab,
  artistStats = {},
  // Navigation Admin
  adminActiveTab = 'moderation',
  onSelectAdminTab,
  adminStats = {},
  // Mode d'affichage dans SidebarLayout
  compact = false,
  inDrawer = false,
  // Thème
  theme = 'dark',
  setTheme,
  // Stats & raccourcis
  postsCount = 0,
  followedCount = 0,
  subscriptionsCount = 0,
  preferredStyles = [],
  walletBalance = 0,
  onQuickHighlight,
  onLogout,
}) {
  if (!currentUser) return null;

  const resolvedRole =
    roleMode === 'admin' ||
    currentUser.role === 'super_admin' ||
    currentUser.role === 'moderator'
      ? 'admin'
      : roleMode === 'artist' || currentUser.role === 'artist'
        ? 'artist'
        : 'fan';

  const isArtist = resolvedRole === 'artist';
  const isAdmin = resolvedRole === 'admin';
  const displayName = currentUser.stage_name || currentUser.display_name || 'Membre CDAR';
  const avatarUrl =
    currentUser.avatar_url ||
    'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200';

  const fanMenu = [
    { id: 'feed', label: 'Actualité', icon: Flame },
    { id: 'discovery', label: 'Découverte', icon: Compass },
    { id: 'lives', label: 'Lives en direct', icon: Radio, isLive: true },
    { id: 'chat', label: 'Messages & Clubs', icon: MessageSquare },
    { id: 'ranking', label: 'Classement', icon: Trophy },
    { id: 'subscriptions', label: 'Mes Abonnements', icon: Bookmark },
    { id: 'services', label: 'Services VIP', icon: Gift },
    { id: 'profile', label: 'Paramètres & Profil', icon: User },
  ];

  const artistMenu = [
    { id: 'publish', label: 'Publier', icon: PlusCircle },
    { id: 'feed', label: 'Fil & Collabs', icon: Flame, badge: artistStats.pendingCollabs || 0 },
    { id: 'live', label: 'Studio Live', icon: Radio, isLive: true },
    { id: 'analytics', label: 'Statistiques', icon: BarChart3 },
    { id: 'community', label: 'Communauté', icon: Users },
    { id: 'messages', label: 'Messages VIP', icon: MessageSquare },
    { id: 'services', label: 'Services', icon: Briefcase, badge: artistStats.pendingServices || 0 },
    { id: 'tiers', label: 'Paliers & Réducs', icon: Sliders },
    { id: 'notifications', label: 'Notifications', icon: Bell, badge: artistStats.unreadNotifications || 0 },
    { id: 'ranking', label: 'Classement', icon: Trophy },
    { id: 'history', label: 'Versements', icon: History },
    { id: 'profile', label: 'Mon Profil', icon: User },
  ];

  const adminMenu = [
    { id: 'moderation', label: 'Vérification Contenus', icon: ShieldAlert },
    { id: 'monitoring', label: 'Suivi des Lives', icon: Radio, isLive: true, badge: adminStats.activeLives || 0 },
    { id: 'revenues', label: 'Revenus Créateurs de Contenu', icon: DollarSign },
    { id: 'ranking', label: 'Classement Créateurs de Contenu', icon: Trophy },
    { id: 'kyc', label: 'Candidatures KYC', icon: UserCheck, badge: adminStats.pendingKyc || 0 },
    { id: 'services', label: 'Services', icon: Briefcase, badge: adminStats.unreviewedServices || 0 },
    { id: 'stats', label: 'Télémétrie Globale', icon: TrendingUp },
    { id: 'governance', label: 'Gouvernance & Audit', icon: ShieldCheck },
    { id: 'profile', label: 'Profil Admin', icon: User },
  ];

  const fanHighlights = [
    { id: 'lives', label: 'Lives', icon: Radio, ring: 'from-rose-500 via-orange-500 to-amber-400' },
    { id: 'music', label: 'Musique', icon: Music, ring: 'from-purple-500 via-pink-500 to-amber-400' },
    { id: 'video', label: 'Clips', icon: Video, ring: 'from-amber-400 via-orange-500 to-rose-500' },
    { id: 'vip', label: 'VIP', icon: Star, ring: 'from-yellow-400 via-amber-500 to-orange-600' },
  ];

  const artistHighlights = [
    { id: 'publish', label: '+ Poster', icon: PlusCircle, ring: 'from-[#FF5500] via-amber-400 to-yellow-300' },
    { id: 'live', label: 'Direct', icon: Radio, ring: 'from-rose-600 via-pink-500 to-orange-400' },
    { id: 'tiers', label: 'Promos', icon: Sparkles, ring: 'from-purple-500 via-pink-500 to-amber-400' },
    { id: 'analytics', label: 'Stats', icon: BarChart3, ring: 'from-cyan-500 via-blue-500 to-purple-500' },
  ];

  const adminHighlights = [
    { id: 'kyc', label: 'KYC', icon: UserCheck, ring: 'from-purple-500 via-indigo-500 to-cyan-400' },
    { id: 'monitoring', label: 'Lives', icon: Radio, ring: 'from-rose-600 via-orange-500 to-amber-400' },
    { id: 'governance', label: 'Retraits', icon: ShieldCheck, ring: 'from-emerald-500 via-teal-400 to-cyan-400' },
    { id: 'stats', label: 'Stats', icon: TrendingUp, ring: 'from-amber-400 via-orange-500 to-pink-500' },
  ];

  const highlights = isAdmin ? adminHighlights : isArtist ? artistHighlights : fanHighlights;
  const menuItems = isAdmin ? adminMenu : isArtist ? artistMenu : fanMenu;
  const currentTab = isAdmin
    ? adminActiveTab
    : isArtist
      ? artistActiveTab
      : fanSubTab === 'messages'
        ? 'chat'
        : fanSubTab;

  const handleSelectItem = (itemId) => {
    if (isAdmin) {
      onSelectAdminTab && onSelectAdminTab(itemId);
    } else if (isArtist) {
      onSelectArtistTab && onSelectArtistTab(itemId);
    } else {
      onSelectFanTab && onSelectFanTab(itemId);
    }
  };

  const containerClasses = inDrawer
    ? 'flex flex-col w-full h-full overflow-y-auto no-scrollbar space-y-4'
    : `hidden lg:flex flex-col flex-shrink-0 max-h-[calc(100vh-8.5rem)] overflow-y-auto no-scrollbar space-y-4 transition-all duration-300 ${
        compact ? 'w-[84px]' : 'w-64 xl:w-[272px]'
      }`;

  return (
    <aside className={containerClasses}>
      <div className={`glass-panel rounded-3xl border border-slate-200 dark:border-white/10 shadow-xl space-y-4 ${compact ? 'p-2.5' : 'p-4'}`}>
        {/* 1. Mini-Profil centré style réseau créatif */}
        <div className="flex flex-col items-center text-center pt-1 space-y-2">
          <div className="p-[2.5px] rounded-full bg-gradient-to-tr from-[#FF5500] via-[#EC4899] to-[#FFB703] shadow-lg shadow-orange-500/20">
            <img
              src={avatarUrl}
              alt={displayName}
              className={`${compact ? 'w-11 h-11' : 'w-16 h-16'} rounded-full object-cover border-2 border-white dark:border-[#12121E] transition-all`}
            />
          </div>

          {!compact && (
            <>
              <div className="min-w-0 w-full px-1">
                <div className="flex items-center justify-center gap-1">
                  <h3 className="text-sm font-black text-slate-900 dark:text-white truncate">
                    {displayName}
                  </h3>
                  {isArtist && <VerifiedBadge artist={currentUser} size="sm" />}
                </div>
                <p className="text-[11px] font-semibold text-amber-600 dark:text-amber-300/90 truncate">
                  {isAdmin
                    ? currentUser.role === 'super_admin'
                      ? 'Super Administrateur'
                      : 'Modérateur CDAR'
                    : isArtist
                      ? currentUser.category || 'Créateur Certifié CDAR'
                      : `Membre Fan • ${currentUser.country || 'CI'}`}
                </p>
              </div>

              {/* 3 Compteurs instantanés */}
              <div className="w-full grid grid-cols-3 divide-x divide-slate-200 dark:divide-white/10 pt-2 pb-1 border-y border-slate-200/80 dark:border-white/10 text-center">
                {isAdmin ? (
                  <>
                    <div className="px-1">
                      <p className="text-xs font-black text-amber-600 dark:text-amber-300">
                        {adminStats.pendingKyc || 0}
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-gray-400 font-semibold">KYC</p>
                    </div>
                    <div className="px-1">
                      <p className="text-xs font-black text-rose-500 dark:text-rose-400">
                        {adminStats.unreviewedServices || 0}
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-gray-400 font-semibold">Services</p>
                    </div>
                    <div className="px-1">
                      <p className="text-xs font-black text-emerald-600 dark:text-emerald-400">
                        {adminStats.activeLives || 0}
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-gray-400 font-semibold">Lives</p>
                    </div>
                  </>
                ) : isArtist ? (
                  <>
                    <div className="px-1">
                      <p className="text-xs font-black text-slate-900 dark:text-white">
                        {artistStats.postsCount ?? postsCount}
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-gray-400 font-semibold">Posts</p>
                    </div>
                    <div className="px-1">
                      <p className="text-xs font-black text-emerald-600 dark:text-emerald-400">
                        {Number(walletBalance || 0).toLocaleString('fr-FR')}
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-gray-400 font-semibold">F Dispo</p>
                    </div>
                    <div className="px-1">
                      <p className="text-xs font-black text-amber-600 dark:text-amber-300">
                        {artistStats.unreadNotifications || 0}
                      </p>
                      <p className="text-[10px] text-slate-500 dark:text-gray-400 font-semibold">Alertes</p>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="px-1">
                      <p className="text-xs font-black text-slate-900 dark:text-white">{postsCount}</p>
                      <p className="text-[10px] text-slate-500 dark:text-gray-400 font-semibold">Contenus</p>
                    </div>
                    <div className="px-1">
                      <p className="text-xs font-black text-amber-600 dark:text-amber-300">{followedCount}</p>
                      <p className="text-[10px] text-slate-500 dark:text-gray-400 font-semibold">Suivis</p>
                    </div>
                    <div className="px-1">
                      <p className="text-xs font-black text-emerald-600 dark:text-emerald-400">{subscriptionsCount}</p>
                      <p className="text-[10px] text-slate-500 dark:text-gray-400 font-semibold">VIP</p>
                    </div>
                  </>
                )}
              </div>

              {!isArtist && !isAdmin && preferredStyles.length > 0 && (
                <div className="flex items-center justify-center gap-1 flex-wrap pt-0.5">
                  {preferredStyles.slice(0, 3).map((st) => (
                    <span
                      key={st}
                      className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-700 dark:text-amber-300 border border-amber-500/25 capitalize"
                    >
                      {st}
                    </span>
                  ))}
                </div>
              )}
            </>
          )}
        </div>

        {/* 2. Temps Forts / Accès Rapides (Highlights circulaires) */}
        {!compact && (
          <div className="space-y-2">
            <p className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-gray-400 px-1">
              {isAdmin ? 'Raccourcis Régie' : isArtist ? 'Raccourcis Studio' : 'Temps Forts CDAR'}
            </p>
            <div className="grid grid-cols-4 gap-1.5">
              {highlights.map((hl) => {
                const HlIcon = hl.icon;
                return (
                  <button
                    key={hl.id}
                    type="button"
                    onClick={() => {
                      if (isAdmin) {
                        onSelectAdminTab && onSelectAdminTab(hl.id);
                      } else if (isArtist) {
                        onSelectArtistTab && onSelectArtistTab(hl.id);
                      } else if (onQuickHighlight) {
                        onQuickHighlight(hl.id);
                      }
                    }}
                    className="flex flex-col items-center gap-1 group"
                  >
                    <div className={`p-[2px] rounded-full bg-gradient-to-tr ${hl.ring} group-hover:scale-110 transition-transform shadow-sm`}>
                      <div className="w-9 h-9 rounded-full bg-white dark:bg-[#141422] flex items-center justify-center text-slate-800 dark:text-white">
                        <HlIcon className="w-4 h-4 text-amber-500 dark:text-amber-300" />
                      </div>
                    </div>
                    <span className="text-[10px] font-bold text-slate-600 dark:text-gray-300 truncate max-w-full group-hover:text-amber-500 transition-colors">
                      {hl.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* 3. Menu de Navigation Vertical */}
        <div role="navigation" aria-label="Menu principal" className="space-y-1 pt-2 border-t border-slate-200/80 dark:border-white/10">
          {menuItems.map((item) => {
            const Icon = item.icon;
            const active = currentTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                title={compact ? item.label : undefined}
                onClick={() => handleSelectItem(item.id)}
                className={`w-full flex items-center ${compact ? 'justify-center px-2 py-2.5' : 'justify-between px-3 py-2'} rounded-xl text-xs font-bold transition-all relative ${
                  active
                    ? item.isLive
                      ? 'bg-gradient-to-r from-rose-600 to-red-600 text-white shadow-md shadow-rose-500/20 font-black'
                      : 'bg-gradient-to-r from-[#FF5500] to-[#FF8C00] text-white shadow-glow-orange font-black'
                    : 'text-slate-700 dark:text-gray-300 hover:bg-slate-100 dark:hover:bg-white/[0.06] hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                <span className={`flex items-center ${compact ? 'justify-center' : 'gap-2.5 truncate'}`}>
                  <Icon
                    className={`w-4 h-4 flex-shrink-0 ${
                      item.isLive && !active ? 'text-rose-500 animate-pulse' : ''
                    }`}
                  />
                  {!compact && <span className="truncate">{item.label}</span>}
                </span>
                {item.badge > 0 && (
                  <span
                    className={`${compact ? 'absolute top-1 right-1 px-1' : 'px-1.5 py-0.2'} rounded-full text-[10px] font-black ${
                      active ? 'bg-white text-orange-600' : 'bg-rose-500 text-white'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* 4. Sélecteur de Thème (Clair / Sombre) */}
        {setTheme && (
          <div className="pt-2 border-t border-slate-200/80 dark:border-white/10">
            {compact ? (
              <button
                type="button"
                onClick={() => setTheme(theme === 'light' ? 'dark' : 'light')}
                title={theme === 'light' ? 'Passer en Mode Sombre' : 'Passer en Mode Clair'}
                className="w-full flex items-center justify-center px-2 py-2.5 rounded-xl bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 hover:border-amber-500/40 transition-colors"
              >
                {theme === 'light' ? (
                  <Moon className="w-4 h-4 text-indigo-500 fill-indigo-500" />
                ) : (
                  <Sun className="w-4 h-4 text-amber-400 fill-amber-400" />
                )}
              </button>
            ) : (
              <div className="space-y-1.5">
                <p className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-gray-400 px-1">
                  Apparence
                </p>
                <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 shadow-inner">
                  <button
                    type="button"
                    onClick={() => setTheme('light')}
                    className={`flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                      theme === 'light'
                        ? 'bg-amber-400 text-slate-950 shadow-sm font-black'
                        : 'text-slate-600 dark:text-gray-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Sun className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                    <span>Clair</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setTheme('dark')}
                    className={`flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-all ${
                      theme === 'dark'
                        ? 'bg-gradient-to-r from-[#FF5500] to-[#FF8C00] text-white shadow-glow-orange font-black'
                        : 'text-slate-600 dark:text-gray-400 hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <Moon className="w-3.5 h-3.5 text-indigo-300 fill-indigo-300" />
                    <span>Sombre</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* 5. Déconnexion rapide en bas */}
        {onLogout && (
          <div className="pt-2 border-t border-slate-200/80 dark:border-white/10">
            <button
              type="button"
              title={compact ? 'Déconnexion' : undefined}
              onClick={onLogout}
              className={`w-full flex items-center ${compact ? 'justify-center px-2 py-2.5' : 'gap-2.5 px-3 py-2'} rounded-xl text-xs font-bold text-slate-600 dark:text-gray-400 hover:text-rose-500 hover:bg-rose-500/10 transition-colors`}
            >
              <LogOut className="w-4 h-4" />
              {!compact && <span>Déconnexion</span>}
            </button>
          </div>
        )}
      </div>
    </aside>
  );
}
