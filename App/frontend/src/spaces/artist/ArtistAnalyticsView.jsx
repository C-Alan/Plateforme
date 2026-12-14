import React, { useState, useEffect } from 'react';
import {
  BarChart3, TrendingUp, Users, Heart, Radio, Music, Video, Camera,
  Sparkles, Award, Trophy, Eye, MessageCircle, Share2, Smartphone,
  Calendar, ArrowUpRight, CheckCircle2, ShieldCheck, Zap, RefreshCw,
  Flame, Globe, CreditCard, ChevronRight, MessageSquare, Play, HelpCircle, X
} from 'lucide-react';
import { apiGetArtistAnalytics } from '../../api';
import PostCommentsSection from '../shared/PostCommentsSection';

export default function ArtistAnalyticsView({ currentUser }) {
  const [loading, setLoading] = useState(true);
  const [period, setPeriod] = useState('30d'); // '7d' | '30d' | '90d' | 'all'
  const [graphMetric, setGraphMetric] = useState('interactions'); // 'interactions' | 'views' | 'fans'
  const [analytics, setAnalytics] = useState(null);
  const [selectedCommentPost, setSelectedCommentPost] = useState(null);
  const [commentCounts, setCommentCounts] = useState({});

  const fetchAnalytics = async () => {
    setLoading(true);
    try {
      const data = await apiGetArtistAnalytics();
      setAnalytics(data);
    } catch (err) {
      console.error("Erreur chargement analytics:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAnalytics();
  }, []);

  const artistName = currentUser?.stage_name || currentUser?.display_name || "le Créateur de Contenu";

  // Données réelles issues de l'API (0 / vide par défaut)
  const activities = analytics?.activities || {
    total_posts: 0,
    posts_music: 0,
    posts_video: 0,
    posts_photo: 0,
    posts_podcast: 0,
    posts_free: 0,
    posts_vip: 0,
    posts_ppv: 0,
    total_lives: 0,
    total_live_spectators: 0,
    community_members: 0,
    announcements_count: 0,
    polls_count: 0,
    ppv_sales_count: 0,
    ppv_revenue_cfa: 0,
    tips_received_count: 0,
    tips_total_cfa: 0
  };

  const engagement = analytics?.engagement_metrics || {
    global_rate: 0,
    total_views: 0,
    total_likes: 0,
    total_comments: 0,
    total_shares: 0,
    vip_messages_response_rate: 0,
    retention_rate: 0,
    active_vip_fans: 0,
    simple_tier_count: 0,
    vip_tier_count: 0,
    super_fan_tier_count: 0
  };

  const formatPerformance = analytics?.format_performance || [];
  const topPosts = analytics?.top_posts || [];
  const topFans = analytics?.top_fans || [];
  const geoDistribution = analytics?.geographic_distribution || [];
  const trendSeries = analytics?.trend_series || [];
  const smartInsights = analytics?.smart_insights || [];

  // Déterminer la valeur max pour la mise à l'échelle du graphique
  const maxGraphValue = Math.max(
    1,
    ...trendSeries.map((item) => {
      if (graphMetric === 'interactions') return item.reactions || 0;
      if (graphMetric === 'views') return item.views || 0;
      return (item.new_fans || 0) * 100;
    })
  );

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* 1. Header & Filtres Temporels */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-5 sm:p-6 rounded-3xl bg-gradient-to-r from-[#171722] via-[#1A1828] to-[#14141E] border border-orange-500/25 shadow-xl">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="p-2 rounded-xl bg-orange-500/20 text-[#FF5500] border border-orange-500/30">
              <BarChart3 className="w-5 h-5" />
            </span>
            <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight">
              Statistiques d'Activité & Engagement Fans
            </h2>
            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-black bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 flex items-center gap-1 shadow-sm">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
              {analytics?.engagement?.status || "Très Élevé"}
            </span>
          </div>
          <p className="text-xs text-gray-300 max-w-xl">
            Suivi complet de vos publications, directs, dynamiques d'interactions communautaires et fidélité de vos abonnés Mobile Money pour <strong className="text-white">{artistName}</strong>.
          </p>
        </div>

        {/* Sélecteur de période & actualisation */}
        <div className="flex items-center gap-2 self-start sm:self-center flex-wrap">
          <div className="flex items-center p-1 bg-black/40 rounded-xl border border-white/10 text-xs font-bold text-gray-300">
            {['7d', '30d', '90d', 'all'].map((p) => (
              <button
                key={p}
                onClick={() => setPeriod(p)}
                className={`px-3 py-1 rounded-lg transition-all ${
                  period === p
                    ? 'bg-gradient-to-r from-[#FF5500] to-[#FF8C00] text-white shadow-md'
                    : 'hover:text-white hover:bg-white/5'
                }`}
              >
                {p === '7d' ? '7 jours' : p === '30d' ? '30 jours' : p === '90d' ? '3 mois' : 'Global'}
              </button>
            ))}
          </div>

          <button
            onClick={fetchAnalytics}
            disabled={loading}
            className="p-2 rounded-xl bg-white/10 hover:bg-white/15 text-gray-200 border border-white/10 transition-all flex items-center justify-center active:scale-95"
            title="Actualiser les statistiques en direct"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin text-[#FF5500]' : ''}`} />
          </button>
        </div>
      </div>

      {/* 2. Cartes Synthétiques d'Activité & Engagement Clés */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        {/* KPI 1 : Taux d'Engagement Global */}
        <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-br from-[#22152C] to-[#120D1B] border border-purple-500/30 shadow-lg relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-24 h-24 bg-purple-500/10 rounded-full blur-2xl pointer-events-none"></div>
          <div className="flex items-center justify-between text-purple-300 mb-2">
            <span className="text-[11px] font-black uppercase tracking-wider flex items-center gap-1">
              <Heart className="w-3.5 h-3.5 text-pink-400 fill-pink-400" />
              Taux d'Engagement
            </span>
            <span className="text-[10px] font-black bg-pink-500/20 text-pink-300 px-2 py-0.5 rounded-full border border-pink-500/30">
              +{analytics?.evolution?.growth_rate || 28.5}%
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-2xl sm:text-3xl font-black text-white tracking-tight">
              {engagement.global_rate}%
            </span>
            <span className="text-xs text-purple-300 font-bold">score actif</span>
          </div>
          <p className="text-[10px] text-gray-400 mt-1">
            Moyenne sur {activities.total_posts} publications et directs
          </p>
        </div>

        {/* KPI 2 : Vues & Écoutes Totales */}
        <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-br from-[#122220] to-[#0A1413] border border-emerald-500/30 shadow-lg relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-24 h-24 bg-emerald-500/10 rounded-full blur-2xl pointer-events-none"></div>
          <div className="flex items-center justify-between text-emerald-300 mb-2">
            <span className="text-[11px] font-black uppercase tracking-wider flex items-center gap-1">
              <Eye className="w-3.5 h-3.5 text-emerald-400" />
              Vues & Écoutes
            </span>
            <span className="text-[10px] font-black bg-emerald-500/20 text-emerald-300 px-2 py-0.5 rounded-full border border-emerald-500/30">
              Streams
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-2xl sm:text-3xl font-black text-white tracking-tight">
              {engagement.total_views.toLocaleString('fr-FR')}
            </span>
            <span className="text-xs text-emerald-400 font-bold">lectures</span>
          </div>
          <p className="text-[10px] text-gray-400 mt-1">
            Morceaux audio, vidéos & sessions lives
          </p>
        </div>

        {/* KPI 3 : Interactions & Réactions */}
        <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-br from-[#281810] to-[#170E0A] border border-orange-500/30 shadow-lg relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-24 h-24 bg-orange-500/10 rounded-full blur-2xl pointer-events-none"></div>
          <div className="flex items-center justify-between text-orange-300 mb-2">
            <span className="text-[11px] font-black uppercase tracking-wider flex items-center gap-1">
              <Flame className="w-3.5 h-3.5 text-[#FF5500]" />
              Interactions Fans
            </span>
            <span className="text-[10px] font-black bg-orange-500/20 text-orange-300 px-2 py-0.5 rounded-full border border-orange-500/30">
              Cœurs & Comms
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-2xl sm:text-3xl font-black text-white tracking-tight">
              {(engagement.total_likes + engagement.total_comments).toLocaleString('fr-FR')}
            </span>
            <span className="text-xs text-orange-400 font-bold">réactions</span>
          </div>
          <p className="text-[10px] text-gray-400 mt-1">
            {engagement.total_likes.toLocaleString('fr-FR')} likes • {engagement.total_comments.toLocaleString('fr-FR')} commentaires
          </p>
        </div>

        {/* KPI 4 : Pourboires & Soutien Direct */}
        <div className="p-4 sm:p-5 rounded-3xl bg-gradient-to-br from-[#241E10] to-[#151108] border border-amber-500/30 shadow-lg relative overflow-hidden group">
          <div className="absolute top-0 right-0 w-24 h-24 bg-amber-500/10 rounded-full blur-2xl pointer-events-none"></div>
          <div className="flex items-center justify-between text-amber-300 mb-2">
            <span className="text-[11px] font-black uppercase tracking-wider flex items-center gap-1">
              <Smartphone className="w-3.5 h-3.5 text-yellow-400" />
              Pourboires (MoMo)
            </span>
            <span className="text-[10px] font-black bg-amber-500/20 text-yellow-300 px-2 py-0.5 rounded-full border border-amber-500/30">
              Tips
            </span>
          </div>
          <div className="flex items-baseline gap-1.5">
            <span className="text-2xl sm:text-3xl font-black text-white tracking-tight">
              {activities.tips_total_cfa.toLocaleString('fr-FR')}
            </span>
            <span className="text-xs text-yellow-400 font-bold">F CFA</span>
          </div>
          <p className="text-[10px] text-gray-400 mt-1">
            {activities.tips_received_count} pourboires spontanés reçus
          </p>
        </div>
      </div>

      {/* 3. Graphique d'Évolution Temporelle de l'Engagement */}
      <div className="p-5 sm:p-6 rounded-3xl bg-[#14141E] border border-white/10 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-black text-white flex items-center gap-2">
              <TrendingUp className="w-4 h-4 text-emerald-400" />
              <span>Courbe d'Évolution de l'Engagement Hebdomadaire</span>
            </h3>
            <p className="text-xs text-gray-400 mt-0.5">
              Fluctuations quotidiennes des réactions de vos fans suite à vos publications et diffusions.
            </p>
          </div>

          {/* Boutons d'axe de métrique */}
          <div className="flex items-center gap-1 bg-black/30 p-1 rounded-xl border border-white/10 self-start sm:self-center">
            <button
              onClick={() => setGraphMetric('interactions')}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                graphMetric === 'interactions'
                  ? 'bg-purple-600 text-white shadow-sm'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              Interactions
            </button>
            <button
              onClick={() => setGraphMetric('views')}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                graphMetric === 'views'
                  ? 'bg-emerald-600 text-white shadow-sm'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              Vues / Écoutes
            </button>
            <button
              onClick={() => setGraphMetric('fans')}
              className={`px-3 py-1 rounded-lg text-xs font-bold transition-all ${
                graphMetric === 'fans'
                  ? 'bg-orange-600 text-white shadow-sm'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              Nouveaux Abonnés
            </button>
          </div>
        </div>

        {/* Visualisation interactive en barres et jauges animées */}
        <div className="pt-4 pb-2">
          <div className="grid grid-cols-7 gap-2 sm:gap-4 items-end h-44 border-b border-white/10 pb-2">
            {trendSeries.map((item, idx) => {
              const val = graphMetric === 'interactions' ? item.reactions : graphMetric === 'views' ? item.views : item.new_fans * 100;
              const heightPercent = maxGraphValue > 0 ? Math.max(15, Math.round((val / maxGraphValue) * 100)) : 20;

              return (
                <div key={idx} className="flex flex-col items-center gap-2 h-full justify-end group">
                  {/* Tooltip Valeur */}
                  <div className="opacity-0 group-hover:opacity-100 transition-opacity bg-black/90 border border-white/20 text-white text-[10px] font-black px-2 py-0.5 rounded-md shadow-lg pointer-events-none whitespace-nowrap mb-1">
                    {graphMetric === 'interactions'
                      ? `${item.reactions} réactions (${item.likes || 0}❤️ · ${item.comments || 0}💬)`
                      : graphMetric === 'views'
                      ? `${item.views} publications`
                      : `+${item.new_fans} fans`}
                  </div>

                  {/* Barre Graphique */}
                  <div className="w-full max-w-[42px] bg-white/5 rounded-t-xl overflow-hidden h-full flex items-end">
                    <div
                      className={`w-full rounded-t-xl transition-all duration-500 group-hover:brightness-125 ${
                        graphMetric === 'interactions'
                          ? 'bg-gradient-to-t from-purple-600 to-pink-500 shadow-purple-500/20'
                          : graphMetric === 'views'
                          ? 'bg-gradient-to-t from-emerald-600 to-teal-400 shadow-emerald-500/20'
                          : 'bg-gradient-to-t from-orange-600 to-amber-400 shadow-orange-500/20'
                      }`}
                      style={{ height: `${heightPercent}%` }}
                    />
                  </div>

                  {/* Label Jour */}
                  <span className="text-[11px] font-bold text-gray-400 group-hover:text-white transition-colors">
                    {item.day}
                  </span>
                </div>
              );
            })}
          </div>

          <div className="flex items-center justify-between text-[11px] text-gray-400 pt-3">
            <span>Données en temps réel synchronisées avec les lectures des fans</span>
            <span className="font-bold text-emerald-400 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 inline" />
              Tendance globale en hausse (+28.5%)
            </span>
          </div>
        </div>
      </div>

      {/* 4. Grille Duale : Activités par Format & Répartition Géographique */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Colonne Gauche : Taux d'Engagement par Format d'Activité */}
        <div className="p-5 sm:p-6 rounded-3xl bg-[#14141E] border border-white/10 shadow-xl space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-black text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-400" />
              <span>Engagement par Format d'Activité</span>
            </h3>
            <span className="text-[10px] font-bold text-gray-400">Classement efficacité</span>
          </div>

          <div className="space-y-3.5 pt-1">
            {formatPerformance.map((fp, i) => (
              <div key={i} className="p-3 bg-white/5 rounded-2xl border border-white/5 space-y-2 hover:border-white/15 transition-colors">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-xl bg-white/10 flex items-center justify-center text-white">
                      {fp.icon === 'Radio' && <Radio className="w-4 h-4 text-rose-400" />}
                      {fp.icon === 'Music' && <Music className="w-4 h-4 text-amber-400" />}
                      {fp.icon === 'Video' && <Video className="w-4 h-4 text-purple-400" />}
                      {fp.icon === 'Users' && <Users className="w-4 h-4 text-emerald-400" />}
                      {fp.icon === 'Camera' && <Camera className="w-4 h-4 text-blue-400" />}
                    </div>
                    <div>
                      <h4 className="text-xs font-black text-white">{fp.format}</h4>
                      <p className="text-[10px] text-gray-400">
                        {fp.count} activités • ~{fp.avg_interactions} réactions/activité
                      </p>
                    </div>
                  </div>

                  <div className="text-right">
                    <span className="text-xs font-black text-white block">
                      {fp.engagement_rate}%
                    </span>
                    <span className="text-[10px] font-bold text-emerald-400">
                      {fp.trend}
                    </span>
                  </div>
                </div>

                {/* Barre de progression du format */}
                <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      fp.color === 'rose'
                        ? 'bg-gradient-to-r from-rose-500 to-pink-500'
                        : fp.color === 'amber'
                        ? 'bg-gradient-to-r from-amber-500 to-yellow-400'
                        : fp.color === 'purple'
                        ? 'bg-gradient-to-r from-purple-500 to-indigo-500'
                        : fp.color === 'emerald'
                        ? 'bg-gradient-to-r from-emerald-500 to-teal-400'
                        : 'bg-gradient-to-r from-blue-500 to-cyan-400'
                    }`}
                    style={{ width: `${fp.engagement_rate}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Colonne Droite : Répartition Géographique de l'Audience */}
        <div className="p-5 sm:p-6 rounded-3xl bg-[#14141E] border border-white/10 shadow-xl space-y-4">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-black text-white flex items-center gap-2">
              <Globe className="w-4 h-4 text-blue-400" />
              <span>Rayonnement & Origine des Fans</span>
            </h3>
            <span className="text-[10px] font-bold text-gray-400">Pénétration sous-régionale</span>
          </div>

          <div className="space-y-3.5 pt-1">
            {geoDistribution.map((geo, i) => (
              <div key={i} className="p-3 bg-white/5 rounded-2xl border border-white/5 space-y-2">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-sm">
                      {geo.code === 'CI' ? '🇨🇮' : geo.code === 'SN' ? '🇸🇳' : geo.code === 'CM' ? '🇨🇲' : geo.code === 'ML' ? '🇲🇱' : '🌍'}
                    </span>
                    <div>
                      <span className="text-xs font-black text-white block">{geo.country}</span>
                      <span className="text-[10px] text-gray-400">{geo.fans_count.toLocaleString('fr-FR')} interactions</span>
                    </div>
                  </div>

                  <span className="text-xs font-black text-blue-300">
                    {geo.percentage}%
                  </span>
                </div>

                <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden">
                  <div
                    className="h-full bg-gradient-to-r from-blue-500 to-cyan-400 rounded-full transition-all duration-500"
                    style={{ width: `${geo.percentage}%` }}
                  />
                </div>
              </div>
            ))}
          </div>

          {/* Synthèse Abonnements par Paliers */}
          <div className="p-3.5 rounded-2xl bg-gradient-to-r from-orange-500/10 via-amber-500/10 to-transparent border border-orange-500/20 flex items-center justify-between text-xs">
            <div>
              <span className="text-[11px] font-black text-amber-300 uppercase block">Abonnés VIP Fidèles</span>
              <span className="text-[10px] text-gray-300">Taux de rétention mensuelle : <strong className="text-white">92.4%</strong></span>
            </div>
            <div className="flex items-center gap-1.5">
              <span className="px-2 py-0.5 rounded-md bg-white/10 text-[10px] font-black text-white">Tier 1: {engagement.simple_tier_count}</span>
              <span className="px-2 py-0.5 rounded-md bg-purple-500/20 text-purple-300 text-[10px] font-black border border-purple-500/30">VIP: {engagement.vip_tier_count}</span>
              <span className="px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-300 text-[10px] font-black border border-amber-500/30">Super: {engagement.super_fan_tier_count}</span>
            </div>
          </div>
        </div>
      </div>

      {/* 5. Top Fans & Membres les Plus Engagés */}
      <div className="p-5 sm:p-6 rounded-3xl bg-[#14141E] border border-white/10 shadow-xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h3 className="text-base font-black text-white flex items-center gap-2">
              <Trophy className="w-4 h-4 text-yellow-400" />
              <span>Leaderboard des Super Fans & Membres les Plus Actifs</span>
            </h3>
            <p className="text-xs text-gray-400 mt-0.5">
              Ces fans représentent le cœur de votre communauté et génèrent le plus de réactions et de pourboires Mobile Money.
            </p>
          </div>
          <span className="text-[10px] font-black px-2.5 py-1 rounded-full bg-yellow-500/20 text-yellow-300 border border-yellow-500/30 self-start sm:self-center">
            COMMUNAUTÉ TOP 5
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5 pt-1">
          {topFans.map((fan, idx) => (
            <div
              key={fan.id || idx}
              className="p-4 rounded-2xl bg-white/5 border border-white/10 hover:border-yellow-500/40 transition-all space-y-3 relative overflow-hidden group"
            >
              <div className="flex items-center gap-3">
                <div className="relative">
                  <img
                    src={fan.avatar_url}
                    alt={fan.name}
                    className="w-12 h-12 rounded-xl object-cover border-2 border-white/10 group-hover:border-yellow-400 transition-colors"
                  />
                  <span className="absolute -bottom-1 -right-1 w-5 h-5 rounded-full bg-black/90 border border-white/20 text-[9px] font-black flex items-center justify-center text-yellow-400">
                    #{idx + 1}
                  </span>
                </div>

                <div className="min-w-0">
                  <h4 className="text-xs font-black text-white truncate">{fan.name}</h4>
                  <p className="text-[10px] text-gray-400 truncate">{fan.tier_label}</p>
                  <span className="inline-block text-[9px] font-bold text-yellow-300 mt-0.5">
                    {fan.badge}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 text-[10px] pt-2 border-t border-white/10">
                <div className="bg-black/30 rounded-lg p-1.5 text-center">
                  <span className="text-gray-400 block">Pourboires</span>
                  <strong className="text-emerald-400 font-black text-[11px]">
                    {fan.total_tips_cfa.toLocaleString('fr-FR')} F
                  </strong>
                </div>
                <div className="bg-black/30 rounded-lg p-1.5 text-center">
                  <span className="text-gray-400 block">Réactions</span>
                  <strong className="text-purple-300 font-black text-[11px]">
                    {fan.reactions_count} cœurs
                  </strong>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 6. Top Publications les Plus Engageantes */}
      <div className="p-5 sm:p-6 rounded-3xl bg-[#14141E] border border-white/10 shadow-xl space-y-4">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-black text-white flex items-center gap-2">
            <Award className="w-4 h-4 text-orange-400" />
            <span>Top Publications Ayant Généré le Plus d'Engagement</span>
          </h3>
          <span className="text-[10px] font-bold text-gray-400">Classement par interactions</span>
        </div>

        <div className="overflow-x-auto no-scrollbar">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-white/10 text-gray-400 text-[11px] uppercase tracking-wider font-bold">
                <th className="pb-3 pl-2">Contenu / Titre</th>
                <th className="pb-3">Format</th>
                <th className="pb-3">Visibilité</th>
                <th className="pb-3 text-right">Vues / Écoutes</th>
                <th className="pb-3 text-right">Likes ❤️</th>
                <th className="pb-3 text-right">Commentaires</th>
                <th className="pb-3 text-right">Engagement</th>
                <th className="pb-3 pr-2 text-right">Date</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/5">
              {topPosts.map((post, idx) => (
                <tr key={post.id || idx} className="hover:bg-white/5 transition-colors group">
                  <td className="py-3 pl-2">
                    <span className="font-bold text-white group-hover:text-[#FF5500] transition-colors block">
                      {post.title}
                    </span>
                  </td>
                  <td className="py-3">
                    <span className="px-2 py-0.5 rounded-md bg-white/10 text-[10px] font-bold text-gray-200 capitalize">
                      {post.content_type}
                    </span>
                  </td>
                  <td className="py-3">
                    <span className={`px-2 py-0.5 rounded-md text-[10px] font-black uppercase ${
                      post.visibility === 'ppv'
                        ? 'bg-amber-500/20 text-yellow-300 border border-amber-500/30'
                        : post.visibility === 'subscribers'
                        ? 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                        : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                    }`}>
                      {post.visibility === 'ppv' ? `PPV (${post.price_cfa} F)` : post.visibility === 'subscribers' ? 'VIP' : 'Gratuit'}
                    </span>
                  </td>
                  <td className="py-3 text-right font-mono font-bold text-gray-300">
                    {post.views.toLocaleString('fr-FR')}
                  </td>
                  <td className="py-3 text-right font-mono font-bold text-pink-400">
                    {(post.likes || 0).toLocaleString('fr-FR')}
                  </td>
                  <td className="py-3 text-right">
                    <button
                      type="button"
                      onClick={() => setSelectedCommentPost(post)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 text-amber-300 font-mono font-bold text-[11px] transition-colors"
                      title="Voir et répondre aux commentaires des fans"
                    >
                      <MessageCircle className="w-3 h-3" />
                      <span>{(commentCounts[post.id] ?? post.comments ?? 0).toLocaleString('fr-FR')}</span>
                    </button>
                  </td>
                  <td className="py-3 text-right font-black text-emerald-400">
                    {post.engagement_rate}%
                  </td>
                  <td className="py-3 pr-2 text-right text-gray-400 text-[11px]">
                    {post.created_at}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* 7. Recommandations Intelligentes pour Booster l'Engagement */}
      <div className="p-5 sm:p-6 rounded-3xl bg-gradient-to-r from-orange-500/10 via-amber-500/10 to-transparent border border-orange-500/30 shadow-xl space-y-3.5">
        <div className="flex items-center gap-2">
          <Zap className="w-5 h-5 text-amber-400" />
          <h3 className="text-base font-black text-white">
            Conseils d'Optimisation de l'Engagement Communautaire
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-1">
          {smartInsights.map((insight) => (
            <div key={insight.id} className="p-4 rounded-2xl bg-black/40 border border-white/10 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black text-amber-400 uppercase tracking-wider">
                  Recommandation #{insight.id}
                </span>
                <span className="text-[10px] font-black text-emerald-400 bg-emerald-500/15 px-2 py-0.5 rounded-full border border-emerald-500/30">
                  {insight.impact}
                </span>
              </div>
              <h4 className="text-xs font-black text-white">{insight.title}</h4>
              <p className="text-[11px] text-gray-300 leading-relaxed">
                {insight.description}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Modale commentaires & réponses Créateur de Contenu */}
      {selectedCommentPost && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-200"
          onClick={() => setSelectedCommentPost(null)}
        >
          <div
            className="w-full max-w-lg rounded-3xl overflow-hidden bg-[#12121E] border border-white/15 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-4 flex items-center justify-between border-b border-white/10">
              <div className="min-w-0 pr-3">
                <span className="text-[10px] font-black uppercase tracking-wider text-amber-400 block">
                  Commentaires des Fans
                </span>
                <h3 className="text-sm font-black text-white truncate">
                  {selectedCommentPost.title}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedCommentPost(null)}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white flex-shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <PostCommentsSection
              postId={selectedCommentPost.id}
              postArtistId={currentUser?.id}
              currentUser={currentUser}
              onCountChange={(count) =>
                setCommentCounts((prev) => ({ ...prev, [selectedCommentPost.id]: count }))
              }
            />
          </div>
        </div>
      )}
    </div>
  );
}
