import React, { useState, useEffect } from 'react';
import {
  Trophy, Headphones, Eye, Heart, MessageCircle, Sparkles,
  UserCheck, Crown, Flame, ArrowRight, Filter
} from 'lucide-react';
import { apiGetFansRanking } from '../../api';
import VerifiedBadge from './VerifiedBadge';

export default function FanLeaderboardSection({
  context = 'fan',
  currentUserId = null,
  onViewArtistProfile = null,
}) {
  const [data, setData] = useState({
    rankings: [],
    my_artist_rankings: [],
    my_summary: null,
    available_artists: [],
    total_ranked_fans: 0,
  });
  const [loading, setLoading] = useState(true);
  const [sortBy, setSortBy] = useState('score'); // score | views | reactions | support
  const [artistFilter, setArtistFilter] = useState(() => (context === 'artist' && currentUserId ? currentUserId : 'all'));

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiGetFansRanking({
      artist_id: artistFilter,
      sort_by: sortBy,
    })
      .then((res) => {
        if (active && res) setData(res);
      })
      .catch((err) => console.error('Erreur classement fans:', err))
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [artistFilter, sortBy]);

  const rankings = data.rankings || [];
  const myArtistRankings = data.my_artist_rankings || [];
  const mySummary = data.my_summary || {};
  const availableArtists = data.available_artists || [];

  const getRankBadge = (rank) => {
    if (rank === 1) {
      return (
        <div className="w-8 h-8 rounded-full bg-gradient-to-r from-yellow-400 to-amber-500 text-black font-black flex items-center justify-center shadow-lg shadow-amber-500/30 text-sm">
          🥇
        </div>
      );
    }
    if (rank === 2) {
      return (
        <div className="w-8 h-8 rounded-full bg-gradient-to-r from-slate-300 to-gray-400 text-black font-black flex items-center justify-center shadow-lg text-sm">
          🥈
        </div>
      );
    }
    if (rank === 3) {
      return (
        <div className="w-8 h-8 rounded-full bg-gradient-to-r from-amber-700 to-amber-800 text-white font-black flex items-center justify-center shadow-lg text-sm">
          🥉
        </div>
      );
    }
    return (
      <div className="w-8 h-8 rounded-full bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-gray-300 font-extrabold flex items-center justify-center text-xs">
        #{rank}
      </div>
    );
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* 1. Résumé Personnel du Fan Connecté */}
      {context === 'fan' && (
        <div className="relative overflow-hidden rounded-3xl p-5 sm:p-6 bg-gradient-to-r from-[#261428] via-[#1B1226] to-[#12121E] border-2 border-amber-500/35 shadow-2xl space-y-4">
          <div className="absolute top-0 right-0 w-72 h-40 bg-gradient-to-bl from-[#FF5500]/20 via-pink-500/10 to-transparent blur-3xl pointer-events-none" />

          <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-[#FF5500] to-amber-400 text-white font-black flex items-center justify-center text-xl shadow-lg shadow-orange-500/30 flex-shrink-0">
                {mySummary.my_rank ? `#${mySummary.my_rank}` : '—'}
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h3 className="text-base sm:text-lg font-black text-white">
                    {artistFilter !== 'all'
                      ? 'Votre Classement chez ce Créateur de Contenu'
                      : 'Votre Classement Global de Fan'}
                  </h3>
                  <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-amber-500/20 text-amber-300 border border-amber-500/35">
                    {mySummary.badge || '🌱 Nouveau Fan'}
                  </span>
                </div>
                <p className="text-xs text-gray-300 mt-0.5">
                  Score Fan : <strong className="text-white">{(mySummary.score || 0).toLocaleString('fr-FR')} pts</strong>
                  {' • '}
                  {mySummary.total_ranked_fans > 0
                    ? `Sur ${mySummary.total_ranked_fans} fan${mySummary.total_ranked_fans > 1 ? 's' : ''} actif${mySummary.total_ranked_fans > 1 ? 's' : ''}`
                    : 'Écoutez, regardez ou réagissez aux publications pour entrer au classement !'}
                </p>
              </div>
            </div>

            {mySummary.top_artist && (
              <div className="px-3.5 py-2 rounded-2xl bg-white/5 border border-white/10 text-left sm:text-right">
                <span className="text-[10px] text-amber-300 font-bold uppercase block">
                  Créateur de Contenu #1 Écouté / Suivi
                </span>
                <p className="text-xs font-black text-white flex items-center sm:justify-end gap-1 mt-0.5">
                  <span>{mySummary.top_artist.stage_name}</span>
                  <VerifiedBadge artist={mySummary.top_artist} size="xs" />
                </p>
              </div>
            )}
          </div>

          <div className="relative z-10 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-2xl bg-white/5 border border-white/10 p-3">
              <p className="text-[10px] text-gray-400 font-bold flex items-center gap-1">
                <Headphones className="w-3.5 h-3.5 text-amber-400" />
                <span>Vus / Écoutés</span>
              </p>
              <p className="text-lg font-black text-white mt-0.5">{mySummary.views_count || 0}</p>
              <p className="text-[10px] text-gray-400">
                {mySummary.listens_count || 0} audio • {mySummary.watches_count || 0} vidéo
              </p>
            </div>

            <div className="rounded-2xl bg-white/5 border border-white/10 p-3">
              <p className="text-[10px] text-gray-400 font-bold flex items-center gap-1">
                <Heart className="w-3.5 h-3.5 text-rose-400" />
                <span>Réactions Totales</span>
              </p>
              <p className="text-lg font-black text-rose-300 mt-0.5">{mySummary.reactions_count || 0}</p>
              <p className="text-[10px] text-gray-400">
                {mySummary.likes_count || 0} likes • {mySummary.comments_count || 0} comms
              </p>
            </div>

            <div className="rounded-2xl bg-white/5 border border-white/10 p-3">
              <p className="text-[10px] text-gray-400 font-bold flex items-center gap-1">
                <UserCheck className="w-3.5 h-3.5 text-purple-400" />
                <span>Créateurs de Contenu Suivis</span>
              </p>
              <p className="text-lg font-black text-purple-300 mt-0.5">{mySummary.followed_artists_count || 0}</p>
              <p className="text-[10px] text-gray-400">
                {mySummary.active_subscriptions_count || 0} abonnement(s) VIP
              </p>
            </div>

            <div className="rounded-2xl bg-white/5 border border-white/10 p-3">
              <p className="text-[10px] text-gray-400 font-bold flex items-center gap-1">
                <Crown className="w-3.5 h-3.5 text-yellow-400" />
                <span>Rang par Créateur de Contenu</span>
              </p>
              <p className="text-lg font-black text-yellow-300 mt-0.5">{myArtistRankings.length}</p>
              <p className="text-[10px] text-gray-400">Créateur de Contenu(s) soutenu(s)</p>
            </div>
          </div>
        </div>
      )}

      {/* 2. Barre de Filtres & Tri */}
      <div className="bg-white/85 dark:bg-[#151522] border border-slate-200 dark:border-white/10 rounded-3xl p-5 shadow-xl space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <h3 className="text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Headphones className="w-5 h-5 text-[#FF7A00]" />
              <span>Classement des Fans par Écoutes, Vues &amp; Réactions</span>
            </h3>
            <p className="text-xs text-slate-500 dark:text-gray-400 mt-0.5">
              Suivez votre position auprès de chaque créateur de contenu selon les contenus lus/visionnés, vos réactions et votre soutien.
            </p>
          </div>

          <div className="flex items-center gap-1 bg-slate-100 dark:bg-[#0E0E16] p-1.5 rounded-2xl border border-slate-200 dark:border-white/10 overflow-x-auto no-scrollbar">
            {[
              { id: 'score', label: '🔥 Score Global' },
              { id: 'views', label: '🎧 Contenus Vus / Écoutés' },
              { id: 'reactions', label: '❤️ Réactions (Likes & Comms)' },
              { id: 'support', label: '💎 Suivi & VIP' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setSortBy(tab.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold whitespace-nowrap flex-shrink-0 transition-all ${
                  sortBy === tab.id
                    ? 'bg-gradient-to-r from-[#FF5500] to-[#FF8C00] text-white font-black shadow-md'
                    : 'text-slate-600 dark:text-gray-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-3 border-t border-slate-100 dark:border-white/5">
          <div className="flex items-center gap-2">
            <Filter className="w-3.5 h-3.5 text-amber-500" />
            <span className="text-[11px] font-bold text-slate-500 dark:text-gray-400">Classement pour le créateur de contenu :</span>
            <select
              value={artistFilter}
              onChange={(e) => setArtistFilter(e.target.value)}
              className="bg-slate-100 dark:bg-[#0E0E16] border border-slate-200 dark:border-white/10 rounded-xl px-3 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-amber-500 font-bold"
            >
              <option value="all">Tous les créateurs de contenu (Classement général)</option>
              {availableArtists.map((art) => (
                <option key={art.id} value={art.id}>
                  {art.stage_name} ({art.category})
                </option>
              ))}
            </select>
          </div>

          <span className="text-xs text-slate-500 dark:text-gray-400 ml-auto font-bold">
            {rankings.length} fan{rankings.length > 1 ? 's' : ''} classé{rankings.length > 1 ? 's' : ''}
          </span>
        </div>
      </div>

      {/* 3. Mon Classement Détaillé en tant que Fan de Créateur de Contenu + Créateurs de Contenu les plus écoutés/suivis */}
      {context === 'fan' && myArtistRankings.length > 0 && (
        <div className="bg-white/90 dark:bg-[#141422] border border-slate-200 dark:border-white/10 rounded-3xl p-5 shadow-xl space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-2">
            <div>
              <h4 className="text-sm sm:text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-amber-500" />
                <span>Vos Créateurs de Contenu les Plus Écoutés / Suivis &amp; Votre Rang Fan</span>
              </h4>
              <p className="text-[11px] text-slate-500 dark:text-gray-400">
                Classés selon votre critère actif ({sortBy === 'views' ? 'Contenus vus / écoutés' : sortBy === 'reactions' ? 'Réactions aux contenus' : sortBy === 'support' ? 'Suivi & VIP' : 'Engagement global'}).
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            {myArtistRankings.map((item, idx) => {
              const isSelectedArtist = artistFilter === item.artist_id;
              return (
                <div
                  key={item.artist_id}
                  className={`rounded-2xl p-4 border transition-all flex flex-col justify-between gap-3 ${
                    isSelectedArtist
                      ? 'bg-orange-500/10 border-orange-500/50 shadow-lg'
                      : 'bg-slate-50 dark:bg-[#10101A] border-slate-200 dark:border-white/10 hover:border-amber-500/35'
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={item.avatar_url || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150'}
                        alt={item.stage_name}
                        className="w-12 h-12 rounded-2xl object-cover border border-amber-400/40 flex-shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <span className="text-[10px] font-black px-1.5 py-0.5 rounded-md bg-amber-500/20 text-amber-600 dark:text-amber-300">
                            #{idx + 1} Favori
                          </span>
                          <h5 className="text-sm font-black text-slate-900 dark:text-white truncate">
                            {item.stage_name}
                          </h5>
                          <VerifiedBadge artist={item} size="xs" />
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-gray-400 mt-0.5">
                          {item.category} • {item.badge}
                        </p>
                      </div>
                    </div>

                    <div className="text-right flex-shrink-0">
                      <span className="inline-block px-2.5 py-1 rounded-xl bg-gradient-to-r from-[#FF5500] to-[#FF8C00] text-white text-[11px] font-black shadow-sm">
                        Rang #{item.my_rank} / {item.total_fans}
                      </span>
                      <p className="text-[10px] font-bold text-slate-500 dark:text-gray-400 mt-1">
                        {item.score} pts
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="px-2.5 py-1 rounded-xl bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-gray-200 font-bold flex items-center gap-1">
                      <Eye className="w-3 h-3 text-amber-500" />
                      <span>{item.views_count} vu(s)/écouté(s)</span>
                    </span>
                    <span className="px-2.5 py-1 rounded-xl bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-gray-200 font-bold flex items-center gap-1">
                      <Heart className="w-3 h-3 text-rose-500" />
                      <span>{item.likes_count}</span>
                      <MessageCircle className="w-3 h-3 text-sky-400 ml-1" />
                      <span>{item.comments_count}</span>
                    </span>
                    {item.is_following && (
                      <span className="px-2 py-1 rounded-xl bg-purple-500/15 text-purple-600 dark:text-purple-300 border border-purple-500/30 font-black text-[10px]">
                        ✓ Suivi
                      </span>
                    )}
                    {item.subscription_tier && (
                      <span className="px-2 py-1 rounded-xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30 font-black text-[10px] uppercase">
                        💎 {item.subscription_tier.replace('_', ' ')}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70 dark:border-white/5">
                    <button
                      type="button"
                      onClick={() => setArtistFilter(isSelectedArtist ? 'all' : item.artist_id)}
                      className="text-[11px] font-black text-[#FF7A00] hover:underline flex items-center gap-1"
                    >
                      <span>{isSelectedArtist ? 'Afficher tous les créateurs de contenu' : `Voir Top Fans de ${item.stage_name}`}</span>
                      <ArrowRight className="w-3 h-3" />
                    </button>

                    {onViewArtistProfile && (
                      <button
                        type="button"
                        onClick={() => onViewArtistProfile({ id: item.artist_id, ...item })}
                        className="px-3 py-1 rounded-xl bg-slate-200/70 dark:bg-white/10 hover:bg-slate-300 dark:hover:bg-white/15 text-[11px] font-bold text-slate-800 dark:text-white"
                      >
                        Profil
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* 4. Tableau Officiel des Top Fans */}
      <div className="bg-white dark:bg-[#141422] border border-slate-200 dark:border-white/10 rounded-3xl shadow-xl overflow-hidden">
        {loading ? (
          <div className="text-center py-16 text-xs text-gray-500">
            Calcul du classement des fans...
          </div>
        ) : rankings.length === 0 ? (
          <div className="text-center py-12 px-4 text-gray-400 text-xs space-y-2">
            <Flame className="w-8 h-8 text-amber-500/50 mx-auto" />
            <p className="font-bold text-slate-700 dark:text-gray-200">
              Aucune activité fan enregistrée pour ce filtre.
            </p>
            <p>Écoutez des morceaux, visionnez des vidéos, aimez ou commentez pour apparaître au classement !</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-[#10101A] text-[11px] font-extrabold uppercase tracking-wider text-gray-500 dark:text-gray-400">
                  <th className="py-4 px-4 text-center">Rang</th>
                  <th className="py-4 px-4">Fan</th>
                  <th className="py-4 px-4 text-center">Contenus Vus / Écoutés</th>
                  <th className="py-4 px-4 text-center">Réactions (Likes / Comms)</th>
                  <th className="py-4 px-4 text-center">Créateur de Contenu #1 / Statut</th>
                  <th className="py-4 px-4 text-center">Score Fan</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-white/5 text-xs">
                {rankings.map((fan) => (
                  <tr
                    key={`${fan.fan_id}-${fan.artist_id || 'global'}`}
                    className={`transition-colors ${
                      fan.is_me
                        ? 'bg-orange-500/10 hover:bg-orange-500/15 font-bold'
                        : 'hover:bg-slate-50/50 dark:hover:bg-white/[0.02]'
                    }`}
                  >
                    <td className="py-4 px-4 text-center">
                      <div className="flex justify-center">{getRankBadge(fan.rank)}</div>
                    </td>

                    <td className="py-4 px-4">
                      <div className="flex items-center gap-3">
                        {fan.avatar_url ? (
                          <img
                            src={fan.avatar_url}
                            alt={fan.display_name}
                            className={`w-9 h-9 rounded-2xl object-cover border ${
                              fan.is_me ? 'border-orange-500 ring-2 ring-orange-500/40' : 'border-slate-200 dark:border-white/10'
                            }`}
                          />
                        ) : (
                          <div className="w-9 h-9 rounded-2xl bg-gradient-to-tr from-[#FF5500] to-amber-500 text-white font-black flex items-center justify-center text-xs">
                            {(fan.display_name || 'F')[0].toUpperCase()}
                          </div>
                        )}
                        <div>
                          <div className="flex items-center gap-1.5 flex-wrap">
                            <span className="font-black text-slate-900 dark:text-white">
                              {fan.display_name}
                            </span>
                            {fan.is_me && (
                              <span className="px-1.5 py-0.5 rounded-full bg-orange-500 text-white text-[9px] font-black">
                                VOUS
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] font-bold text-amber-500 block">
                            {fan.badge}
                          </span>
                        </div>
                      </div>
                    </td>

                    <td className="py-4 px-4 text-center">
                      <span className="font-black text-slate-900 dark:text-white">{fan.views_count}</span>
                      <span className="text-[10px] text-gray-400 block">
                        {fan.unique_contents_count} unique(s)
                      </span>
                    </td>

                    <td className="py-4 px-4 text-center">
                      <span className="font-black text-rose-500 dark:text-rose-300">{fan.reactions_count}</span>
                      <span className="text-[10px] text-gray-400 block">
                        {fan.likes_count} ❤️ • {fan.comments_count} 💬
                      </span>
                    </td>

                    <td className="py-4 px-4 text-center">
                      {artistFilter === 'all' ? (
                        <div>
                          <span className="font-bold text-slate-800 dark:text-gray-200">
                            {fan.top_artist_name || '—'}
                          </span>
                          <span className="text-[10px] text-gray-400 block">
                            {fan.followed_artists_count} suivi(s) • {fan.active_subscriptions_count} VIP
                          </span>
                        </div>
                      ) : (
                        <div className="flex items-center justify-center gap-1 flex-wrap">
                          {fan.is_following && (
                            <span className="px-2 py-0.5 rounded-full bg-purple-500/15 text-purple-600 dark:text-purple-300 text-[10px] font-bold">
                              Suivi
                            </span>
                          )}
                          {fan.subscription_tier && (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 text-[10px] font-black uppercase">
                              {fan.subscription_tier.replace('_', ' ')}
                            </span>
                          )}
                          {!fan.is_following && !fan.subscription_tier && (
                            <span className="text-gray-400 text-[10px]">Auditeur</span>
                          )}
                        </div>
                      )}
                    </td>

                    <td className="py-4 px-4 text-center">
                      <span className="inline-flex items-center gap-1 px-3 py-1 rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30 font-black text-xs">
                        {fan.score.toLocaleString('fr-FR')} pts
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
