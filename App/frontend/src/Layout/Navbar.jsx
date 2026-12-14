import React, { useState, useEffect, useRef } from 'react';
import { Smartphone, LayoutDashboard, ShieldCheck, UserCheck, LogOut, Flame, Sparkles, Bookmark, User, Compass, Radio, MessageSquare, Trophy, Gift, Bell, CheckCheck, Search, PlusCircle, ChevronRight } from 'lucide-react';
import {
  apiGetFanNotifications,
  apiMarkFanNotificationRead,
  apiMarkAllFanNotificationsRead,
  apiGetArtistNotifications,
  apiMarkNotificationRead,
  apiMarkAllNotificationsRead,
} from '../api';
import VerifiedBadge, { isArtistVerified } from '../spaces/shared/VerifiedBadge';

export default function Navbar({
  currentUser,
  onOpenAuth,
  onLogout,
  fanSubTab,
  setFanSubTab,
  onNavigateFromNotification,
  onArtistQuickTab,
}) {
  const [fanNotifs, setFanNotifs] = useState([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef(null);

  const isFanUser = currentUser?.role === 'fan';
  const isArtistUser = currentUser?.role === 'artist';

  useEffect(() => {
    if (!currentUser || (!isFanUser && !isArtistUser)) {
      setFanNotifs([]);
      setUnreadCount(0);
      return;
    }
    const loadNotifs = async () => {
      try {
        const data = isArtistUser
          ? await apiGetArtistNotifications()
          : await apiGetFanNotifications();
        setFanNotifs(data?.items || []);
        setUnreadCount(data?.unread_count || 0);
      } catch {
        // Ignore
      }
    };
    loadNotifs();
    const interval = setInterval(loadNotifs, 15000);
    return () => clearInterval(interval);
  }, [currentUser?.id, currentUser?.role, isFanUser, isArtistUser]);

  useEffect(() => {
    const onDocClick = (e) => {
      if (notifRef.current && !notifRef.current.contains(e.target)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  const handleClickNotif = async (n) => {
    if (!n.is_read) {
      const markFn = isArtistUser ? apiMarkNotificationRead : apiMarkFanNotificationRead;
      markFn(n.id).catch(() => {});
      setFanNotifs((prev) => prev.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)));
      setUnreadCount((c) => Math.max(0, c - 1));
    }
    setNotifOpen(false);
    if (onNavigateFromNotification) {
      onNavigateFromNotification(n);
    }
  };

  const handleReadAll = async () => {
    const markAllFn = isArtistUser ? apiMarkAllNotificationsRead : apiMarkAllFanNotificationsRead;
    await markAllFn().catch(() => {});
    setFanNotifs((prev) => prev.map((x) => ({ ...x, is_read: true })));
    setUnreadCount(0);
  };
  const getSpaceBadgeInfo = () => {
    if (!currentUser) return { title: 'Portail Découverte', bg: 'from-amber-500/20 to-orange-500/20 text-orange-300 border-orange-500/30' };
    if (currentUser.role === 'artist') return { title: 'Studio Créateur de Contenu', bg: 'from-orange-500/25 to-amber-500/25 text-amber-300 border-amber-500/40 shadow-glow-orange' };
    if (currentUser.role === 'super_admin' || currentUser.role === 'moderator') return { title: 'Console Admin', bg: 'from-purple-500/25 to-pink-500/25 text-purple-300 border-purple-500/40 shadow-glow-purple' };
    return { title: 'Espace Fan', bg: 'from-sky-500/25 to-cyan-500/25 text-cyan-300 border-cyan-500/40 shadow-glow-wave' };
  };

  const badge = getSpaceBadgeInfo();

  return (
    <header className="sticky top-0 z-40 bg-white/90 dark:bg-[#0E0E18]/85 backdrop-blur-xl border-b border-slate-200/80 dark:border-white/[0.08] px-4 py-3 shadow-sm dark:shadow-xl transition-colors">
      <div className="max-w-7xl mx-auto flex items-center justify-between gap-3">
        
        {/* Logo de la Plateforme Luminous */}
        <div className="flex items-center space-x-3 cursor-pointer group">
          <div className="relative">
            <div className="absolute -inset-1 bg-gradient-to-r from-[#FF4500] via-[#FF8C00] to-[#FFD700] rounded-2xl blur-sm opacity-70 group-hover:opacity-100 transition duration-300"></div>
            <div className="relative w-10 h-10 rounded-xl bg-gradient-to-tr from-[#FF5500] to-[#FFAA00] flex items-center justify-center shadow-lg">
              <Flame className="w-6 h-6 text-white animate-pulse" />
            </div>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-black text-xl tracking-tight text-slate-900 dark:text-white drop-shadow-sm flex items-center">
                CDAR
              </span>
              <span className={`text-[10px] uppercase font-extrabold px-2.5 py-0.5 rounded-full border bg-gradient-to-r ${badge.bg}`}>
                {badge.title}
              </span>
            </div>
            <p className="text-[11px] text-slate-500 dark:text-amber-200/60 font-medium -mt-0.5 tracking-wide">
              La Scène Créative Africaine
            </p>
          </div>
        </div>

        {/* Barre centrale épurée Desktop (Recherche + Raccourcis Temps Réel + CTA principal) */}
        {currentUser && currentUser.role === 'fan' && (
          <div className="hidden lg:flex items-center gap-2.5 flex-1 max-w-lg mx-4">
            <button
              type="button"
              onClick={() => setFanSubTab('discovery')}
              className="flex-1 flex items-center gap-2 px-4 py-2 rounded-full bg-slate-100/90 dark:bg-[#151522]/90 border border-slate-200 dark:border-white/10 text-xs text-slate-500 dark:text-gray-400 hover:border-amber-500/40 hover:text-slate-800 dark:hover:text-white transition-all shadow-inner text-left"
            >
              <Search className="w-3.5 h-3.5 text-amber-500 flex-shrink-0" />
              <span className="truncate">Rechercher créateurs de contenu, clips, sons, lives...</span>
            </button>

            <button
              type="button"
              onClick={() => setFanSubTab('chat')}
              title="Messagerie VIP & Communautés"
              className={`p-2 rounded-full border transition-all ${
                fanSubTab === 'chat' || fanSubTab === 'messages'
                  ? 'bg-purple-600 text-white border-purple-400 shadow-glow-purple'
                  : 'bg-slate-100 dark:bg-white/[0.05] border-slate-200 dark:border-white/10 text-slate-700 dark:text-gray-200 hover:border-purple-400/50'
              }`}
            >
              <MessageSquare className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={() => setFanSubTab('lives')}
              className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-gradient-to-r from-[#FF5500] via-[#FF7A00] to-[#FFB703] hover:brightness-110 text-white font-black text-xs shadow-glow-orange transition-all flex-shrink-0"
            >
              <Radio className="w-3.5 h-3.5 animate-pulse" />
              <span>Lives en direct</span>
            </button>
          </div>
        )}

        {currentUser && currentUser.role === 'artist' && currentUser.kyc_status === 'verified' && (
          <div className="hidden lg:flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => onArtistQuickTab && onArtistQuickTab('messages')}
              className="p-2 rounded-full bg-slate-100 dark:bg-white/[0.05] border border-slate-200 dark:border-white/10 text-slate-700 dark:text-gray-200 hover:border-purple-400/50 transition-all"
              title="Messagerie VIP"
            >
              <MessageSquare className="w-4 h-4 text-purple-400" />
            </button>
            <button
              type="button"
              onClick={() => onArtistQuickTab && onArtistQuickTab('live')}
              className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-rose-600/15 hover:bg-rose-600/25 border border-rose-500/40 text-rose-500 dark:text-rose-300 font-black text-xs transition-all"
            >
              <Radio className="w-3.5 h-3.5 animate-pulse" />
              <span>Studio Live</span>
            </button>
            <button
              type="button"
              onClick={() => onArtistQuickTab && onArtistQuickTab('publish')}
              className="flex items-center gap-1.5 px-4 py-2 rounded-full bg-gradient-to-r from-[#FF5500] via-[#FF7A00] to-[#FFB703] hover:brightness-110 text-white font-black text-xs shadow-glow-orange transition-all"
            >
              <PlusCircle className="w-3.5 h-3.5" />
              <span>+ Publier</span>
            </button>
          </div>
        )}

        {/* Profil & Actions de Déconnexion */}
        <div className="flex items-center space-x-2.5">
          {currentUser ? (
            <div className="flex items-center gap-3">
              {(isFanUser || isArtistUser) && (
                <div className="relative" ref={notifRef}>
                  <button
                    type="button"
                    onClick={() => setNotifOpen((p) => !p)}
                    className="relative p-2 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-slate-200 dark:border-white/10 text-slate-700 dark:text-gray-200 hover:border-amber-500/40 transition-all"
                    title="Mes Notifications"
                  >
                    <Bell className="w-4 h-4 text-amber-400" />
                    {unreadCount > 0 && (
                      <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-rose-600 text-white text-[9px] font-black flex items-center justify-center shadow">
                        {unreadCount > 9 ? '9+' : unreadCount}
                      </span>
                    )}
                  </button>

                  {notifOpen && (
                    <div className="absolute right-0 mt-2 w-80 max-w-[90vw] rounded-2xl bg-[#131320] border border-white/15 shadow-2xl overflow-hidden z-50 text-left">
                      <div className="px-3.5 py-2.5 border-b border-white/10 flex items-center justify-between bg-black/30">
                        <span className="text-xs font-black text-white flex items-center gap-1.5">
                          <Bell className="w-3.5 h-3.5 text-amber-400" />
                          Notifications ({unreadCount})
                        </span>
                        {unreadCount > 0 && (
                          <button
                            type="button"
                            onClick={handleReadAll}
                            className="text-[10px] font-bold text-amber-300 hover:underline flex items-center gap-1"
                          >
                            <CheckCheck className="w-3 h-3" /> Tout lire
                          </button>
                        )}
                      </div>

                      <div className="max-h-72 overflow-y-auto divide-y divide-white/5">
                        {fanNotifs.length === 0 ? (
                          <div className="p-6 text-center text-[11px] text-gray-400">
                            {isArtistUser
                              ? "Aucune notification pour le moment. Les likes, commentaires, services et retraits apparaîtront ici."
                              : "Aucune notification pour le moment. Suivez des créateurs de contenu pour être alerté de leurs lives et sorties !"}
                          </div>
                        ) : (
                          fanNotifs.map((n) => (
                            <button
                              key={n.id}
                              type="button"
                              onClick={() => handleClickNotif(n)}
                              className={`w-full text-left px-3.5 py-2.5 hover:bg-white/5 transition-colors space-y-1 ${
                                !n.is_read ? 'bg-amber-500/10' : ''
                              }`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <p className="text-[11px] font-bold text-white leading-snug">{n.message}</p>
                                <div className="flex items-center gap-1 flex-shrink-0 mt-0.5">
                                  {!n.is_read && <span className="w-2 h-2 rounded-full bg-amber-400" />}
                                  <ChevronRight className="w-3.5 h-3.5 text-amber-400/80" />
                                </div>
                              </div>
                              {n.preview_text && (
                                <p className="text-[10px] text-gray-400 line-clamp-1">{n.preview_text}</p>
                              )}
                              <div className="flex items-center justify-between text-[9px] text-gray-500 font-mono">
                                <span>
                                  {new Date(n.created_at).toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' })}
                                </span>
                                <span className="text-amber-400 font-sans font-bold">Ouvrir →</span>
                              </div>
                            </button>
                          ))
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div className="text-right hidden sm:block">
                <p className="text-xs font-black text-slate-900 dark:text-white flex items-center justify-end gap-1.5">
                  <span>{currentUser.stage_name || currentUser.display_name}</span>
                  {currentUser.role === 'artist' && (
                    isArtistVerified(currentUser) ? (
                      <VerifiedBadge artist={currentUser} variant="chip" size="xs" label="Certifié" />
                    ) : (
                      <span className="text-[10px] bg-gradient-to-r from-amber-500/20 to-orange-500/20 text-amber-500 dark:text-amber-300 border border-amber-500/30 px-2 py-0.5 rounded-full font-bold">
                        ⏳ KYC en attente
                      </span>
                    )
                  )}
                  {currentUser.role === 'super_admin' && (
                    <span className="text-[10px] bg-purple-500/20 text-purple-600 dark:text-purple-300 border border-purple-500/30 px-2 py-0.5 rounded-full font-bold flex items-center gap-1">
                      <ShieldCheck className="w-3 h-3 text-purple-500" /> Admin
                    </span>
                  )}
                </p>
                <p className="text-[10px] text-slate-500 dark:text-gray-400 uppercase tracking-wider font-semibold">
                  {currentUser.role === 'fan' ? 'Membre Fan' : currentUser.role === 'super_admin' ? 'Super Administrateur' : currentUser.role}
                </p>
              </div>

              <button
                onClick={onLogout}
                title="Déconnexion"
                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 dark:bg-white/[0.05] border border-slate-200 dark:border-white/10 text-slate-700 dark:text-gray-300 hover:text-rose-500 hover:border-rose-500/40 hover:bg-rose-500/10 transition-all text-xs font-bold"
              >
                <LogOut className="w-4 h-4" />
                <span className="hidden md:inline">Déconnexion</span>
              </button>
            </div>
          ) : (
            <button
              onClick={onOpenAuth}
              className="relative group flex items-center gap-2 px-5 py-2.5 rounded-xl font-bold text-xs text-white overflow-hidden shadow-glow-orange"
            >
              <div className="absolute inset-0 bg-gradient-to-r from-[#FF4500] via-[#FF8C00] to-[#FFB703] group-hover:brightness-110 transition-all"></div>
              <Sparkles className="w-4 h-4 relative z-10 animate-spin" style={{ animationDuration: '6s' }} />
              <span className="relative z-10 tracking-wide font-extrabold">Se Connecter</span>
            </button>
          )}
        </div>
      </div>
    </header>
  );
}
