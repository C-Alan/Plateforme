import React, { useState, useEffect, useMemo } from 'react';
import {
  Bell, Heart, MessageCircle, CheckCheck, Check, RefreshCw, Sparkles, BarChart3, Briefcase,
  ArrowRight, Wallet, ShieldCheck
} from 'lucide-react';
import {
  apiGetArtistNotifications,
  apiMarkNotificationRead,
  apiMarkAllNotificationsRead,
} from '../../api';

function formatNotifTime(isoStr) {
  if (!isoStr) return '';
  const d = new Date(isoStr);
  if (Number.isNaN(d.getTime())) return '';
  const diffSec = Math.max(0, Math.floor((Date.now() - d.getTime()) / 1000));
  if (diffSec < 60) return "À l'instant";
  if (diffSec < 3600) return `Il y a ${Math.floor(diffSec / 60)} min`;
  if (diffSec < 86400) return `Il y a ${Math.floor(diffSec / 3600)} h`;
  return d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export default function ArtistNotificationsView({ onUnreadChange, onGoToAnalytics, onNavigateFromNotification }) {
  const [data, setData] = useState({
    unread_count: 0,
    likes_notifications_count: 0,
    comments_notifications_count: 0,
    items: [],
  });
  const [filter, setFilter] = useState('all'); // 'all' | 'like' | 'comment' | 'unread'
  const [loading, setLoading] = useState(true);

  const loadNotifications = async () => {
    setLoading(true);
    try {
      const res = await apiGetArtistNotifications();
      if (res) {
        setData(res);
        if (onUnreadChange) onUnreadChange(res.unread_count || 0);
      }
    } catch (err) {
      console.error('Erreur chargement notifications:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadNotifications();
  }, []);

  const handleMarkRead = async (notifId) => {
    try {
      await apiMarkNotificationRead(notifId);
      setData((prev) => {
        const nextItems = (prev.items || []).map((item) =>
          item.id === notifId ? { ...item, is_read: true } : item
        );
        const nextUnread = nextItems.filter((i) => !i.is_read).length;
        if (onUnreadChange) onUnreadChange(nextUnread);
        return { ...prev, unread_count: nextUnread, items: nextItems };
      });
    } catch (err) {
      console.error(err);
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await apiMarkAllNotificationsRead();
      setData((prev) => ({
        ...prev,
        unread_count: 0,
        items: (prev.items || []).map((i) => ({ ...i, is_read: true })),
      }));
      if (onUnreadChange) onUnreadChange(0);
    } catch (err) {
      console.error(err);
    }
  };

  const filteredItems = useMemo(() => {
    const items = data.items || [];
    if (filter === 'like') return items.filter((i) => i.notif_type === 'like');
    if (filter === 'comment') return items.filter((i) => i.notif_type === 'comment');
    if (filter === 'unread') return items.filter((i) => !i.is_read);
    return items;
  }, [data.items, filter]);

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* 1. Header Notifications */}
      <div className="relative overflow-hidden rounded-3xl p-5 sm:p-6 bg-gradient-to-r from-[#1E1428] via-[#171422] to-[#12121A] border border-pink-500/25 shadow-2xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="p-2 rounded-xl bg-pink-500/20 border border-pink-400/35 text-pink-300">
                <Bell className="w-5 h-5" />
              </span>
              <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                Notifications Likes &amp; Commentaires
              </h2>
              {data.unread_count > 0 && (
                <span className="px-2.5 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-black">
                  {data.unread_count} non lue{data.unread_count > 1 ? 's' : ''}
                </span>
              )}
            </div>
            <p className="text-xs text-gray-300 mt-1">
              Suivez en direct chaque mention « J&apos;aime » et chaque nouveau commentaire laissé par vos fans sur vos publications.
            </p>
          </div>

          <div className="flex items-center gap-2 self-start sm:self-center flex-wrap">
            {data.unread_count > 0 && (
              <button
                type="button"
                onClick={handleMarkAllRead}
                className="px-3.5 py-2 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-400/35 text-emerald-300 text-xs font-black flex items-center gap-1.5"
              >
                <CheckCheck className="w-4 h-4" />
                <span>Tout marquer comme lu</span>
              </button>
            )}

            {onGoToAnalytics && (
              <button
                type="button"
                onClick={onGoToAnalytics}
                className="px-3.5 py-2 rounded-xl bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-amber-300 text-xs font-black flex items-center gap-1.5"
              >
                <BarChart3 className="w-4 h-4" />
                <span>Voir Statistiques</span>
              </button>
            )}

            <button
              type="button"
              onClick={loadNotifications}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-gray-200"
              title="Actualiser"
            >
              <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {/* Compteurs synthétiques */}
        <div className="grid grid-cols-3 gap-3">
          <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-pink-500/25 flex items-center justify-between">
            <div>
              <span className="text-[10px] font-bold uppercase text-pink-300 block">Likes reçus</span>
              <span className="text-lg sm:text-xl font-black text-white">
                {data.likes_notifications_count || 0}
              </span>
            </div>
            <Heart className="w-5 h-5 text-pink-400 fill-pink-400" />
          </div>

          <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-amber-500/25 flex items-center justify-between">
            <div>
              <span className="text-[10px] font-bold uppercase text-amber-300 block">Commentaires</span>
              <span className="text-lg sm:text-xl font-black text-white">
                {data.comments_notifications_count || 0}
              </span>
            </div>
            <MessageCircle className="w-5 h-5 text-amber-400" />
          </div>

          <div className="p-3.5 rounded-2xl bg-white/[0.04] border border-purple-500/25 flex items-center justify-between">
            <div>
              <span className="text-[10px] font-bold uppercase text-purple-300 block">Non lues</span>
              <span className="text-lg sm:text-xl font-black text-white">
                {data.unread_count || 0}
              </span>
            </div>
            <Sparkles className="w-5 h-5 text-purple-300" />
          </div>
        </div>

        {/* Filtres */}
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'all', label: `Toutes (${(data.items || []).length})` },
            { id: 'like', label: `Likes ❤️ (${data.likes_notifications_count || 0})` },
            { id: 'comment', label: `Commentaires 💬 (${data.comments_notifications_count || 0})` },
            { id: 'unread', label: `Non lues (${data.unread_count || 0})` },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setFilter(f.id)}
              className={`px-3.5 py-1.5 rounded-xl text-xs font-black border transition-all ${
                filter === f.id
                  ? 'bg-gradient-to-r from-[#FF5500] to-[#F59E0B] text-white border-amber-400'
                  : 'bg-white/5 border-white/10 text-gray-300 hover:text-white'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>
      </div>

      {/* 2. Liste des Notifications */}
      {loading ? (
        <div className="py-16 text-center text-xs text-gray-400">
          Chargement de vos notifications...
        </div>
      ) : filteredItems.length === 0 ? (
        <div className="rounded-3xl p-10 bg-white/[0.03] border border-white/10 text-center space-y-2">
          <Bell className="w-8 h-8 text-pink-400 mx-auto" />
          <p className="text-sm font-bold text-white">Aucune notification à afficher</p>
          <p className="text-xs text-gray-400">
            Lorsqu&apos;un fan aimera ou commentera l&apos;un de vos contenus, la notification apparaîtra ici en temps réel.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredItems.map((n) => {
            const nt = (n.notif_type || '').toLowerCase();
            const isLike = nt === 'like';
            const isService = nt === 'service_request' || nt === 'service' || nt === 'service_update';
            const isPayout = nt === 'payout';
            const isKyc = nt === 'kyc_status';
            const initial = (n.actor_name || 'F')[0]?.toUpperCase() || 'F';
            const actionLabel = isService
              ? 'Ouvrir Services'
              : isPayout
                ? 'Voir Versements'
                : isKyc
                  ? 'Voir Mon Profil'
                  : n.post_id
                    ? nt === 'comment'
                      ? 'Voir commentaire'
                      : 'Voir publication'
                    : 'Voir Statistiques';

            const handleOpenNotif = () => {
              if (!n.is_read) handleMarkRead(n.id);
              if (onNavigateFromNotification) {
                onNavigateFromNotification(n);
              } else if (onGoToAnalytics) {
                onGoToAnalytics();
              }
            };

            return (
              <div
                key={n.id}
                onClick={handleOpenNotif}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleOpenNotif();
                  }
                }}
                className={`rounded-2xl p-4 border transition-all flex items-start justify-between gap-3 cursor-pointer hover:border-amber-400/60 ${
                  !n.is_read
                    ? 'bg-gradient-to-r from-purple-500/12 via-[#151324] to-[#12121A] border-amber-400/40 shadow-lg'
                    : 'bg-[#12121A] border-white/10 opacity-90 hover:opacity-100'
                }`}
              >
                <div className="flex items-start gap-3 min-w-0">
                  <div className="relative flex-shrink-0">
                    {n.actor_avatar ? (
                      <img
                        src={n.actor_avatar}
                        alt={n.actor_name}
                        className="w-11 h-11 rounded-2xl object-cover border border-white/15"
                      />
                    ) : (
                      <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-purple-600 to-amber-500 flex items-center justify-center text-white font-black text-sm">
                        {initial}
                      </div>
                    )}
                    <span
                      className={`absolute -bottom-1 -right-1 w-5 h-5 rounded-full flex items-center justify-center border-2 border-[#12121A] ${
                        isLike
                          ? 'bg-rose-500 text-white'
                          : isService
                            ? 'bg-purple-500 text-white'
                            : isPayout
                              ? 'bg-emerald-500 text-white'
                              : isKyc
                                ? 'bg-cyan-500 text-white'
                                : 'bg-amber-500 text-slate-950'
                      }`}
                    >
                      {isLike ? (
                        <Heart className="w-2.5 h-2.5 fill-white" />
                      ) : isService ? (
                        <Briefcase className="w-2.5 h-2.5" />
                      ) : isPayout ? (
                        <Wallet className="w-2.5 h-2.5" />
                      ) : isKyc ? (
                        <ShieldCheck className="w-2.5 h-2.5" />
                      ) : (
                        <MessageCircle className="w-2.5 h-2.5" />
                      )}
                    </span>
                  </div>

                  <div className="min-w-0 space-y-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      {!n.is_read && (
                        <span className="w-2 h-2 rounded-full bg-amber-400 flex-shrink-0" />
                      )}
                      <p className="text-xs sm:text-sm font-bold text-white">
                        {n.message}
                      </p>
                    </div>

                    {!isLike && n.preview_text && (
                      <p className="text-xs text-gray-300 bg-white/[0.04] border border-white/10 rounded-xl px-3 py-1.5 italic">
                        « {n.preview_text} »
                      </p>
                    )}

                    <div className="flex items-center gap-3 flex-wrap pt-0.5">
                      <span className="text-[10px] text-gray-400">
                        {formatNotifTime(n.created_at)}
                      </span>
                      <span className="inline-flex items-center gap-1 text-[11px] font-black text-amber-400 hover:text-amber-300">
                        <span>{actionLabel}</span>
                        <ArrowRight className="w-3 h-3" />
                      </span>
                    </div>
                  </div>
                </div>

                {!n.is_read && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleMarkRead(n.id);
                    }}
                    className="px-2.5 py-1.5 rounded-xl bg-white/10 hover:bg-emerald-500/20 text-gray-200 hover:text-emerald-300 text-[11px] font-bold flex items-center gap-1 flex-shrink-0"
                    title="Marquer comme lue"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span className="hidden sm:inline">Lu</span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
