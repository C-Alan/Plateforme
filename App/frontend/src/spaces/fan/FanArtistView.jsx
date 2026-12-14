import React, { useState, useEffect, useMemo } from 'react';
import { Check, Plus, Sparkles, Users } from 'lucide-react';
import { apiGetArtists } from '../../api';
import { artistMatchesStyles, getUniverseById } from './fanUniverses';
import VerifiedBadge from '../shared/VerifiedBadge';

const STAGE_SPARKS = [
  { left: '6%', top: '14%', rotate: '20deg', color: '#F59E0B', w: 9, h: 4 },
  { left: '13%', top: '28%', rotate: '-30deg', color: '#A855F7', w: 8, h: 4 },
  { left: '5%', top: '56%', rotate: '12deg', color: '#FB923C', w: 7, h: 4 },
  { left: '10%', top: '84%', rotate: '-32deg', color: '#C084FC', w: 9, h: 4 },
  { left: '90%', top: '16%', rotate: '-22deg', color: '#F59E0B', w: 10, h: 5 },
  { left: '94%', top: '46%', rotate: '30deg', color: '#A855F7', w: 8, h: 4 },
  { left: '88%', top: '74%', rotate: '-16deg', color: '#FBBF24', w: 9, h: 4 },
  { left: '93%', top: '87%', rotate: '24deg', color: '#F97316', w: 8, h: 4 },
];

const COUNTRY_META = {
  CI: { flag: '🇨🇮', name: "Côte d'Ivoire" },
  SN: { flag: '🇸🇳', name: 'Sénégal' },
  CM: { flag: '🇨🇲', name: 'Cameroun' },
  ML: { flag: '🇲🇱', name: 'Mali' },
  CD: { flag: '🇨🇩', name: 'RD Congo' },
  BF: { flag: '🇧🇫', name: 'Burkina Faso' },
  TG: { flag: '🇹🇬', name: 'Togo' },
  BJ: { flag: '🇧🇯', name: 'Bénin' },
  FR: { flag: '🇫🇷', name: 'France' },
};

const CARD_BACKGROUNDS = [
  'from-emerald-700 via-emerald-800 to-slate-900',
  'from-orange-600 via-amber-700 to-slate-900',
  'from-amber-500 via-yellow-600 to-slate-900',
  'from-rose-800 via-red-900 to-slate-900',
  'from-orange-500 via-amber-600 to-slate-900',
  'from-purple-700 via-indigo-800 to-slate-900',
];

function getCountryInfo(code) {
  const normalized = (code || 'CI').toUpperCase();
  return COUNTRY_META[normalized] || { flag: '🌍', name: normalized };
}

function formatFansCount(count) {
  const n = Number(count) || 0;
  if (n >= 1000000) return `${(n / 1000000).toFixed(1).replace('.0', '')}M fans`;
  if (n >= 1000) return `${(n / 1000).toFixed(1).replace('.0', '')}K fans`;
  return `${n} fan${n > 1 ? 's' : ''}`;
}

export default function FanArtistView({
  currentUser,
  selectedStyles = [],
  initialFollowedIds = [],
  onFinish,
  onSkip,
  onBackToStyles,
  stepLabel = 'Étape 2/2 • Personnalise ton expérience',
  finishLabel = 'Terminer et explorer',
  skipLabel = 'Passer cette étape',
}) {
  const [artists, setArtists] = useState([]);
  const [loading, setLoading] = useState(true);
  const [followedIds, setFollowedIds] = useState(() =>
    Array.isArray(initialFollowedIds) ? initialFollowedIds : []
  );
  const [showAllArtists, setShowAllArtists] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (Array.isArray(initialFollowedIds)) {
      setFollowedIds(initialFollowedIds);
    }
  }, [initialFollowedIds]);

  useEffect(() => {
    let active = true;
    const loadArtists = async () => {
      setLoading(true);
      try {
        const res = await apiGetArtists();
        if (active) {
          setArtists(Array.isArray(res) ? res : []);
        }
      } catch {
        if (active) setArtists([]);
      } finally {
        if (active) setLoading(false);
      }
    };
    loadArtists();
    return () => {
      active = false;
    };
  }, []);

  const hasStyles = Array.isArray(selectedStyles) && selectedStyles.length > 0;

  const { matchingArtists, otherArtists } = useMemo(() => {
    if (!hasStyles) {
      return { matchingArtists: artists, otherArtists: [] };
    }
    const matched = [];
    const others = [];
    artists.forEach((art) => {
      if (artistMatchesStyles(art, selectedStyles)) {
        matched.push(art);
      } else {
        others.push(art);
      }
    });
    return { matchingArtists: matched, otherArtists: others };
  }, [artists, selectedStyles, hasStyles]);

  const displayedArtists = useMemo(() => {
    if (!hasStyles) return artists;
    if (showAllArtists || matchingArtists.length === 0) {
      return [...matchingArtists, ...otherArtists];
    }
    return matchingArtists;
  }, [artists, hasStyles, showAllArtists, matchingArtists, otherArtists]);

  const selectedStyleLabels = useMemo(() => {
    if (!hasStyles) return '';
    return selectedStyles
      .map((id) => getUniverseById(id)?.shortLabel)
      .filter(Boolean)
      .join(', ');
  }, [selectedStyles, hasStyles]);

  const toggleFollow = (artistId) => {
    setFollowedIds((prev) =>
      prev.includes(artistId) ? prev.filter((id) => id !== artistId) : [...prev, artistId]
    );
  };

  const allDisplayedSelected =
    displayedArtists.length > 0 &&
    displayedArtists.every((art) => followedIds.includes(art.id));

  const handleToggleSelectAll = () => {
    if (displayedArtists.length === 0) return;
    const visibleIds = displayedArtists.map((a) => a.id);
    if (allDisplayedSelected) {
      setFollowedIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setFollowedIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const handleFinish = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await onFinish(followedIds);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSkip = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await onSkip();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full font-['Plus_Jakarta_Sans',sans-serif] relative overflow-hidden bg-[#0A0716] text-white flex flex-col justify-between p-5 sm:p-8 lg:p-12 select-none animate-in fade-in duration-500">
      {/* Fond scène sombre avec halos ambre et violet fidèle à Fan_Artist.jpg */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at 12% 20%, rgba(124, 58, 237, 0.25) 0%, transparent 45%), radial-gradient(circle at 88% 18%, rgba(245, 158, 11, 0.24) 0%, transparent 45%), radial-gradient(circle at 50% 60%, rgba(76, 29, 149, 0.16) 0%, rgba(10, 7, 22, 0.96) 72%)',
        }}
      />

      {/* Particules & lumières de scène */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        {STAGE_SPARKS.map((s, i) => (
          <span
            key={i}
            className="absolute rounded-sm opacity-55"
            style={{
              left: s.left,
              top: s.top,
              width: `${s.w}px`,
              height: `${s.h}px`,
              backgroundColor: s.color,
              transform: `rotate(${s.rotate})`,
            }}
          />
        ))}
      </div>

      {/* 1. HEADER : Logo CDAR + Étape */}
      <div className="relative z-10 w-full max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 self-start sm:self-auto">
          <svg viewBox="0 0 64 64" className="w-9 h-9 drop-shadow-[0_4px_12px_rgba(249,115,22,0.35)]">
            <defs>
              <linearGradient id="cdarArtistLogoGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#8B5CF6" />
                <stop offset="55%" stopColor="#EC4899" />
                <stop offset="100%" stopColor="#F59E0B" />
              </linearGradient>
            </defs>
            <path
              d="M23 6c7-1 14 1 19 5 4 3 5 7 9 11 4 4 6 7 4 11-2 4-7 7-9 12-2 5-3 12-8 14-5 2-8-3-10-8-2-4-2-9-5-12-4-4-11-4-14-9-3-5-2-13 3-18 3-3 7-5 11-6z"
              fill="url(#cdarArtistLogoGrad)"
            />
            <rect x="24" y="24" width="2.5" height="12" rx="1.2" fill="#0A0716" />
            <rect x="29" y="19" width="2.5" height="22" rx="1.2" fill="#0A0716" />
            <rect x="34" y="22" width="2.5" height="16" rx="1.2" fill="#0A0716" />
            <rect x="39" y="25" width="2.5" height="10" rx="1.2" fill="#0A0716" />
          </svg>
          <span className="text-xl font-black tracking-tight text-white leading-none">CDAR</span>
          <span className="flex items-center gap-0.5 h-4">
            <span className="w-0.5 h-2 bg-purple-400 rounded-full" />
            <span className="w-0.5 h-3.5 bg-pink-400 rounded-full" />
            <span className="w-0.5 h-4 bg-orange-400 rounded-full" />
            <span className="w-0.5 h-2.5 bg-amber-400 rounded-full" />
            <span className="w-0.5 h-3.5 bg-orange-300 rounded-full" />
          </span>
        </div>

        <p className="text-xs sm:text-sm font-medium text-gray-300/90 text-center">
          {stepLabel}
        </p>

        <div className="sm:w-32 flex justify-end">
          {onBackToStyles ? (
            <button
              type="button"
              onClick={onBackToStyles}
              className="text-[11px] font-bold text-amber-300 hover:text-amber-200 underline underline-offset-4"
            >
              ← Mes univers
            </button>
          ) : currentUser?.display_name ? (
            <span className="text-[11px] font-bold text-amber-300/85 truncate block">
              {currentUser.display_name}
            </span>
          ) : null}
        </div>
      </div>

      {/* 2. TITRE & GRILLE DES CRÉATEURS DE CONTENU RECOMMANDÉS */}
      <div className="relative z-10 w-full max-w-6xl mx-auto my-auto py-5 space-y-6">
        <div className="text-center space-y-2 max-w-2xl mx-auto">
          <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-white">
            Suis tes créateurs de contenu favoris
          </h1>
          <p className="text-xs sm:text-sm text-gray-300/85 leading-relaxed">
            {selectedStyleLabels ? (
              <>
                Basé sur tes univers favoris (<strong className="text-amber-200">{selectedStyleLabels}</strong>), voici des créateurs qui vont te plaire !
              </>
            ) : (
              'Découvre les créateurs certifiés CDAR et suis tes favoris pour personnaliser ton fil d’actualité !'
            )}
          </p>

          {hasStyles && !loading && artists.length > 0 && matchingArtists.length === 0 && (
            <p className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-500/15 border border-amber-400/35 text-[11px] font-semibold text-amber-200">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Aucun créateur exact dans ces univers pour l&apos;instant — voici les créateurs de contenu certifiés disponibles</span>
            </p>
          )}
        </div>

        {loading ? (
          <div className="flex flex-col items-center justify-center py-14 space-y-3 text-gray-300">
            <div className="w-8 h-8 border-2 border-amber-400 border-t-transparent rounded-full animate-spin" />
            <span className="text-xs">Recherche des créateurs correspondant à tes univers...</span>
          </div>
        ) : displayedArtists.length === 0 ? (
          <div className="max-w-lg mx-auto rounded-3xl bg-white/[0.04] border border-white/15 p-8 text-center space-y-3">
            <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-amber-500/25 to-purple-600/25 border border-amber-400/40 flex items-center justify-center mx-auto text-amber-300">
              <Users className="w-7 h-7" />
            </div>
            <h3 className="text-base font-black text-white">Aucun créateur de contenu certifié pour le moment</h3>
            <p className="text-xs text-gray-300/80 leading-relaxed">
              Dès qu&apos;un créateur de contenu est validé par la plateforme, il apparaîtra ici et tu pourras le suivre en un clic depuis ton fil d&apos;actualité.
            </p>
          </div>
        ) : (
          <div className="space-y-4 max-w-5xl mx-auto">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5">
              {displayedArtists.map((artist, idx) => {
                const isFollowed = followedIds.includes(artist.id);
                const country = getCountryInfo(artist.country);
                const bgGrad = CARD_BACKGROUNDS[idx % CARD_BACKGROUNDS.length];
                const initials = (artist.stage_name || 'A')
                  .split(' ')
                  .slice(0, 2)
                  .map((w) => w[0]?.toUpperCase() || '')
                  .join('');

                return (
                  <button
                    key={artist.id}
                    type="button"
                    onClick={() => toggleFollow(artist.id)}
                    aria-pressed={isFollowed}
                    className={`group relative h-56 sm:h-60 rounded-2xl overflow-hidden text-left transition-all duration-200 bg-gradient-to-b ${bgGrad} ${isFollowed
                        ? 'ring-2 ring-amber-400/90 shadow-[0_0_28px_rgba(245,158,11,0.3),0_0_18px_rgba(168,85,247,0.35)] scale-[1.01]'
                        : 'border border-white/15 hover:border-white/40'
                      }`}
                  >
                    {/* Portrait du créateur de contenu ou initiales sur fond coloré */}
                    {artist.avatar_url ? (
                      <img
                        src={artist.avatar_url}
                        alt={artist.stage_name}
                        className="absolute inset-0 w-full h-full object-cover object-top group-hover:scale-105 transition-transform duration-500"
                      />
                    ) : (
                      <div className="absolute inset-0 flex items-center justify-center pb-14">
                        <span className="text-5xl font-black text-white/30 tracking-tighter">
                          {initials || 'CD'}
                        </span>
                      </div>
                    )}

                    {/* Pill + Suivre / ✓ Suivi en haut à droite */}
                    <span
                      className={`absolute top-3 right-3 z-20 inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold backdrop-blur-md border transition-all shadow-lg ${isFollowed
                          ? 'bg-[#1A132B]/85 border-purple-300/60 text-white'
                          : 'bg-black/50 border-white/30 text-white group-hover:bg-black/75'
                        }`}
                    >
                      {isFollowed ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-amber-300 stroke-[3]" />
                          <span>Suivi</span>
                        </>
                      ) : (
                        <>
                          <Plus className="w-3.5 h-3.5 stroke-[2.5]" />
                          <span>Suivre</span>
                        </>
                      )}
                    </span>

                    {/* Bandeau sombre translucide en bas avec nom, pays, genre et fans */}
                    <div className="absolute inset-x-0 bottom-0 z-10 bg-gradient-to-t from-[#0D0A1A] via-[#0D0A1A]/90 to-[#0D0A1A]/55 backdrop-blur-[2px] p-3.5 pt-4 space-y-2 border-t border-white/10">
                      <div className="flex items-center gap-1.5 min-w-0">
                        <h3 className="text-sm sm:text-base font-black text-white truncate">
                          {artist.stage_name}
                        </h3>
                        <VerifiedBadge artist={artist} size="sm" />
                        <span className="text-xs text-gray-200/90 flex-shrink-0 truncate">
                          {country.flag} {country.name}
                        </span>
                      </div>

                      <div className="flex items-center gap-1.5 flex-wrap text-[10px]">
                        <span className="px-2 py-0.5 rounded-full bg-white/10 border border-white/15 text-gray-100 font-medium">
                          {country.flag} {country.name}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full border font-semibold truncate max-w-[130px] ${isFollowed
                              ? 'bg-purple-500/20 border-purple-400/50 text-purple-100'
                              : 'bg-white/[0.06] border-white/15 text-gray-200'
                            }`}
                        >
                          {artist.category || 'Créateur CDAR'}
                        </span>
                        <span className="text-gray-300 font-semibold ml-auto">
                          {formatFansCount(artist.followers_count)}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {hasStyles && otherArtists.length > 0 && matchingArtists.length > 0 && (
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={() => setShowAllArtists((prev) => !prev)}
                  className="text-xs font-bold text-amber-300/90 hover:text-amber-200 underline underline-offset-4"
                >
                  {showAllArtists
                    ? 'Afficher uniquement les créateurs de contenu de mes univers'
                    : `Voir aussi les ${otherArtists.length} autre${otherArtists.length > 1 ? 's' : ''} créateur${otherArtists.length > 1 ? 's' : ''} certifié${otherArtists.length > 1 ? 's' : ''}`}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* 3. FOOTER : Tout sélectionner + Terminer et explorer + Passer cette étape */}
      <div className="relative z-10 flex flex-col sm:flex-row items-center justify-between gap-3 pt-2 max-w-5xl mx-auto w-full">
        <div className="sm:flex-1 flex justify-start">
          <button
            type="button"
            disabled={submitting || displayedArtists.length === 0}
            onClick={handleToggleSelectAll}
            className="px-5 py-2.5 rounded-full bg-white/[0.04] hover:bg-white/[0.1] border border-white/15 text-xs font-semibold text-gray-300 hover:text-white transition-colors disabled:opacity-40"
          >
            {allDisplayedSelected ? 'Tout désélectionner' : 'Tout sélectionner'}
          </button>
        </div>

        <button
          type="button"
          disabled={submitting}
          onClick={handleFinish}
          className="px-9 py-3.5 rounded-full bg-gradient-to-r from-[#F59E0B] via-[#EC4899] to-[#8B5CF6] hover:brightness-110 active:scale-[0.98] text-white font-black text-sm shadow-[0_0_32px_rgba(168,85,247,0.42)] transition-all flex items-center gap-2 disabled:opacity-60"
        >
          <span>{submitting ? 'Finalisation...' : finishLabel}</span>
        </button>

        <div className="sm:flex-1 flex justify-end">
          <button
            type="button"
            disabled={submitting}
            onClick={handleSkip}
            className="px-5 py-2.5 rounded-full bg-white/[0.04] hover:bg-white/[0.1] border border-white/15 text-xs font-semibold text-gray-300 hover:text-white transition-colors disabled:opacity-60"
          >
            {skipLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
