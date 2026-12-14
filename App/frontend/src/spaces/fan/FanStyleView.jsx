import React, { useState, useEffect } from 'react';
import { Check, ChevronRight } from 'lucide-react';
import { FAN_UNIVERSES } from './fanUniverses';

const STAGE_SPARKS = [
  { left: '5%', top: '12%', rotate: '22deg', color: '#F59E0B', w: 9, h: 4 },
  { left: '11%', top: '26%', rotate: '-28deg', color: '#A855F7', w: 8, h: 4 },
  { left: '4%', top: '52%', rotate: '14deg', color: '#FB923C', w: 7, h: 4 },
  { left: '9%', top: '82%', rotate: '-35deg', color: '#C084FC', w: 9, h: 4 },
  { left: '91%', top: '18%', rotate: '-20deg', color: '#F59E0B', w: 10, h: 5 },
  { left: '95%', top: '44%', rotate: '32deg', color: '#A855F7', w: 8, h: 4 },
  { left: '89%', top: '72%', rotate: '-18deg', color: '#FBBF24', w: 9, h: 4 },
  { left: '94%', top: '88%', rotate: '26deg', color: '#F97316', w: 8, h: 4 },
];

function UniverseArtwork({ id }) {
  switch (id) {
    case 'musique':
      return (
        <svg viewBox="0 0 280 120" className="w-full h-full">
          <defs>
            <linearGradient id="waveGrad" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#F59E0B" />
              <stop offset="50%" stopColor="#EC4899" />
              <stop offset="100%" stopColor="#8B5CF6" />
            </linearGradient>
          </defs>
          {/* Onde audio lumineuse */}
          {[22, 34, 48, 30, 56, 72, 46, 64, 38, 52, 68, 42, 30, 44, 24].map((h, i) => (
            <rect
              key={i}
              x={20 + i * 10}
              y={62 - h / 2}
              width="5"
              height={h}
              rx="2.5"
              fill="url(#waveGrad)"
              opacity={0.9}
            />
          ))}
          {/* Disque vinyle arrière */}
          <circle cx="195" cy="52" r="28" fill="#18181B" stroke="#3F3F46" strokeWidth="2" />
          <circle cx="195" cy="52" r="19" fill="none" stroke="#52525B" strokeWidth="0.8" />
          <circle cx="195" cy="52" r="9" fill="#F59E0B" />
          <circle cx="195" cy="52" r="3" fill="#09090B" />
          {/* Disque vinyle avant */}
          <circle cx="182" cy="78" r="26" fill="#09090B" stroke="#52525B" strokeWidth="2" />
          <circle cx="182" cy="78" r="17" fill="none" stroke="#3F3F46" strokeWidth="0.8" />
          <circle cx="182" cy="78" r="8" fill="#A855F7" />
          <circle cx="182" cy="78" r="2.5" fill="#09090B" />
          {/* Micro scène */}
          <g transform="translate(226, 26) rotate(24)">
            <rect x="4" y="22" width="10" height="44" rx="4" fill="#334155" />
            <circle cx="9" cy="14" r="12" fill="#CBD5E1" stroke="#64748B" strokeWidth="2" />
            <line x1="0" y1="14" x2="18" y2="14" stroke="#475569" strokeWidth="2" />
          </g>
        </svg>
      );

    case 'videos':
      return (
        <svg viewBox="0 0 280 120" className="w-full h-full">
          {/* Icône Play Youtube-style */}
          <rect x="28" y="28" width="54" height="38" rx="10" fill="#EF4444" />
          <polygon points="50,39 50,55 64,47" fill="#FFFFFF" />
          {/* Caméra de cinéma */}
          <circle cx="122" cy="36" r="15" fill="#475569" stroke="#94A3B8" strokeWidth="2" />
          <circle cx="122" cy="36" r="5" fill="#1E293B" />
          <circle cx="152" cy="34" r="17" fill="#334155" stroke="#94A3B8" strokeWidth="2" />
          <circle cx="152" cy="34" r="6" fill="#1E293B" />
          <rect x="108" y="50" width="54" height="36" rx="6" fill="#1E293B" stroke="#64748B" strokeWidth="2" />
          <polygon points="94,58 108,64 108,74 94,80" fill="#475569" />
          <rect x="122" y="58" width="24" height="18" rx="4" fill="#7C3AED" />
          <polygon points="131,63 131,71 139,67" fill="#FFFFFF" />
          {/* Popcorn */}
          <circle cx="204" cy="40" r="8" fill="#FEF3C7" />
          <circle cx="216" cy="36" r="9" fill="#FDE68A" />
          <circle cx="226" cy="42" r="7" fill="#FEF3C7" />
          <polygon points="196,46 234,46 227,96 203,96" fill="#FFFFFF" stroke="#E2E8F0" strokeWidth="1" />
          <polygon points="203,46 211,46 209,96 204,96" fill="#DC2626" />
          <polygon points="219,46 227,46 225,96 220,96" fill="#DC2626" />
          <circle cx="250" cy="34" r="4" fill="#FDE68A" />
          <circle cx="254" cy="52" r="3" fill="#FEF3C7" />
        </svg>
      );

    case 'exclusivites':
      return (
        <svg viewBox="0 0 280 120" className="w-full h-full">
          {/* Rideaux théâtre */}
          <path d="M0,0 L72,0 Q42,60 54,120 L0,120 Z" fill="#991B1B" />
          <path d="M0,0 L48,0 Q26,58 34,120 L0,120 Z" fill="#DC2626" opacity="0.7" />
          <path d="M280,0 L208,0 Q238,60 226,120 L280,120 Z" fill="#991B1B" />
          <path d="M280,0 L232,0 Q254,58 246,120 L280,120 Z" fill="#DC2626" opacity="0.7" />
          {/* Étoiles dorées */}
          <polygon points="78,42 82,52 92,55 82,58 78,68 74,58 64,55 74,52" fill="#FBBF24" />
          <polygon points="204,38 208,48 218,51 208,54 204,64 200,54 190,51 200,48" fill="#FBBF24" />
          {/* Médaillon VIP + Couronne */}
          <circle cx="140" cy="60" r="36" fill="rgba(245,158,11,0.16)" stroke="#FBBF24" strokeWidth="2.5" />
          <path d="M122,55 L126,38 L135,47 L140,34 L145,47 L154,38 L158,55 Z" fill="#FBBF24" />
          <text x="140" y="79" textAnchor="middle" fill="#FDE68A" fontSize="18" fontWeight="900" letterSpacing="2">
            VIP
          </text>
        </svg>
      );

    case 'lives':
      return (
        <svg viewBox="0 0 280 120" className="w-full h-full">
          {/* Bulles chat */}
          <rect x="64" y="64" width="44" height="28" rx="9" fill="#818CF8" opacity="0.85" />
          <circle cx="78" cy="78" r="2.5" fill="#FFF" />
          <circle cx="86" cy="78" r="2.5" fill="#FFF" />
          <circle cx="94" cy="78" r="2.5" fill="#FFF" />
          <rect x="174" y="24" width="42" height="28" rx="9" fill="#FBBF24" />
          <circle cx="187" cy="38" r="2.5" fill="#78350F" />
          <circle cx="195" cy="38" r="2.5" fill="#78350F" />
          <circle cx="203" cy="38" r="2.5" fill="#78350F" />
          {/* Icône Live ((•)) */}
          <rect x="102" y="24" width="76" height="58" rx="16" fill="#F43F5E" />
          <circle cx="140" cy="53" r="6" fill="#FFFFFF" />
          <path d="M128,41 A16,16 0 0,0 128,65" fill="none" stroke="#FFFFFF" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M152,41 A16,16 0 0,1 152,65" fill="none" stroke="#FFFFFF" strokeWidth="3.5" strokeLinecap="round" />
          <path d="M120,33 A26,26 0 0,0 120,73" fill="none" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" opacity="0.8" />
          <path d="M160,33 A26,26 0 0,1 160,73" fill="none" stroke="#FFFFFF" strokeWidth="3" strokeLinecap="round" opacity="0.8" />
          {/* Réactions emojis */}
          <text x="58" y="42" fontSize="24">🤩</text>
          <text x="206" y="88" fontSize="26">🥳</text>
        </svg>
      );

    case 'humour':
      return (
        <svg viewBox="0 0 280 120" className="w-full h-full">
          {/* Rubans festifs */}
          <path d="M58,28 Q48,55 68,75" fill="none" stroke="#F43F5E" strokeWidth="4" strokeLinecap="round" />
          <path d="M214,76 Q226,56 206,42" fill="none" stroke="#A855F7" strokeWidth="4" strokeLinecap="round" />
          {/* Masque Comédie doré */}
          <path d="M90,26 Q120,20 142,30 L138,76 Q116,96 90,74 Z" fill="#F59E0B" stroke="#FDE68A" strokeWidth="2" />
          <path d="M100,48 Q106,43 112,48" fill="none" stroke="#1E1B4B" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M120,48 Q126,43 132,48" fill="none" stroke="#1E1B4B" strokeWidth="2.5" strokeLinecap="round" />
          <path d="M102,62 Q115,74 128,62 Z" fill="#1E1B4B" />
          {/* Masque Théâtre bleu/violet */}
          <path d="M138,38 Q168,32 190,44 L184,88 Q162,106 138,84 Z" fill="#4F46E5" stroke="#A5B4FC" strokeWidth="2" />
          <circle cx="154" cy="58" r="3" fill="#EEF2FF" />
          <circle cx="174" cy="58" r="3" fill="#EEF2FF" />
          <path d="M152,77 Q164,67 176,77" fill="none" stroke="#EEF2FF" strokeWidth="2.5" strokeLinecap="round" />
          {/* Emoji rire */}
          <text x="208" y="48" fontSize="26">😂</text>
        </svg>
      );

    case 'culture':
    default:
      return (
        <svg viewBox="0 0 280 120" className="w-full h-full">
          {/* Pinceaux d'art */}
          <g transform="translate(30, 22) rotate(12)">
            <rect x="8" y="34" width="8" height="62" rx="3" fill="#92400E" />
            <rect x="7" y="24" width="10" height="12" fill="#CBD5E1" />
            <path d="M6,24 Q12,2 18,24 Z" fill="#F97316" />
          </g>
          <g transform="translate(64, 16) rotate(18)">
            <rect x="8" y="34" width="8" height="62" rx="3" fill="#78350F" />
            <rect x="7" y="24" width="10" height="12" fill="#CBD5E1" />
            <path d="M6,24 Q12,2 18,24 Z" fill="#A855F7" />
          </g>
          {/* Motifs wax / artisanat */}
          <rect x="114" y="18" width="150" height="88" rx="14" fill="#14532D" opacity="0.55" />
          <circle cx="136" cy="48" r="22" fill="none" stroke="#F59E0B" strokeWidth="3" strokeDasharray="6 4" />
          <circle cx="242" cy="76" r="20" fill="none" stroke="#FB923C" strokeWidth="3" strokeDasharray="5 4" />
          <path d="M118,88 L138,68 L158,88 L178,68 L198,88" fill="none" stroke="#FBBF24" strokeWidth="3" />
          {/* Masque africain stylisé */}
          <path d="M174,16 Q198,8 222,16 L216,86 Q198,108 180,86 Z" fill="#B45309" stroke="#FDE68A" strokeWidth="2" />
          <path d="M184,38 L193,42 L184,46 Z" fill="#FEF3C7" />
          <path d="M212,38 L203,42 L212,46 Z" fill="#FEF3C7" />
          <line x1="198" y1="36" x2="198" y2="62" stroke="#FDE68A" strokeWidth="2.5" strokeLinecap="round" />
          <rect x="189" y="72" width="18" height="5" rx="2.5" fill="#FEF3C7" />
        </svg>
      );
  }
}

export default function FanStyleView({
  currentUser,
  initialStyles = [],
  onContinue,
  onSkip,
  stepLabel = 'Étape 1/2 • Personnalise ton expérience',
  skipLabel = "Ignorer pour l'instant",
}) {
  const [selectedStyles, setSelectedStyles] = useState(() =>
    Array.isArray(initialStyles) ? initialStyles : []
  );
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (Array.isArray(initialStyles)) {
      setSelectedStyles(initialStyles);
    }
  }, [initialStyles]);

  const toggleStyle = (styleId) => {
    setSelectedStyles((prev) =>
      prev.includes(styleId) ? prev.filter((id) => id !== styleId) : [...prev, styleId]
    );
  };

  const handleContinue = async () => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await onContinue(selectedStyles);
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
      {/* Fond scène sombre avec halos ambre et violet fidèle à Fan_Style.jpg */}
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
              <linearGradient id="cdarStyleLogoGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#8B5CF6" />
                <stop offset="55%" stopColor="#EC4899" />
                <stop offset="100%" stopColor="#F59E0B" />
              </linearGradient>
            </defs>
            <path
              d="M23 6c7-1 14 1 19 5 4 3 5 7 9 11 4 4 6 7 4 11-2 4-7 7-9 12-2 5-3 12-8 14-5 2-8-3-10-8-2-4-2-9-5-12-4-4-11-4-14-9-3-5-2-13 3-18 3-3 7-5 11-6z"
              fill="url(#cdarStyleLogoGrad)"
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

        <div className="hidden sm:block w-28 text-right">
          {currentUser?.display_name && (
            <span className="text-[11px] font-bold text-amber-300/85 truncate block">
              {currentUser.display_name}
            </span>
          )}
        </div>
      </div>

      {/* 2. TITRE & GRILLE DES 6 UNIVERS */}
      <div className="relative z-10 w-full max-w-6xl mx-auto my-auto py-5 space-y-6">
        <div className="text-center space-y-2 max-w-2xl mx-auto">
          <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-white">
            Choisis ton univers CDAR
          </h1>
          <p className="text-xs sm:text-sm text-gray-300/80 leading-relaxed">
            Sélectionne les types de contenus et les genres qui t&apos;intéressent pour que nous puissions personnaliser ton fil d&apos;actualité.
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 sm:gap-5 max-w-5xl mx-auto">
          {FAN_UNIVERSES.map((universe) => {
            const isSelected = selectedStyles.includes(universe.id);
            return (
              <button
                key={universe.id}
                type="button"
                onClick={() => toggleStyle(universe.id)}
                aria-pressed={isSelected}
                className={`group relative rounded-2xl overflow-hidden text-left transition-all duration-200 flex flex-col bg-[#151224]/95 ${
                  isSelected
                    ? 'ring-2 ring-amber-400/90 shadow-[0_0_28px_rgba(245,158,11,0.28),0_0_18px_rgba(168,85,247,0.35)] scale-[1.01]'
                    : 'border border-white/15 hover:border-white/35 hover:bg-[#1B1730]'
                }`}
              >
                {/* Bandeau visuel illustré */}
                <div className={`relative h-28 sm:h-32 w-full bg-gradient-to-br ${universe.accent} overflow-hidden`}>
                  <UniverseArtwork id={universe.id} />

                  {/* Badge Sélectionné en haut à droite */}
                  {isSelected && (
                    <span className="absolute top-2.5 right-2.5 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-black/65 backdrop-blur-md border border-amber-300/50 text-[11px] font-bold text-white shadow-md">
                      <Check className="w-3 h-3 text-amber-300 stroke-[3]" />
                      <span>Sélectionné</span>
                    </span>
                  )}
                </div>

                {/* Titre & Sous-genres en pilule */}
                <div className="p-4 pt-3 space-y-2 flex-1 flex flex-col justify-between bg-[#141122]">
                  <h3 className="text-sm sm:text-base font-black text-white tracking-tight">
                    {universe.title}
                  </h3>
                  <div>
                    <span
                      className={`inline-block px-3 py-1 rounded-full text-[11px] font-medium border transition-colors ${
                        isSelected
                          ? 'bg-amber-500/10 border-amber-400/45 text-amber-200'
                          : 'bg-white/[0.04] border-white/15 text-gray-300'
                      }`}
                    >
                      {universe.tags}
                    </span>
                  </div>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* 3. FOOTER : Continuer > + Ignorer pour l'instant */}
      <div className="relative z-10 flex flex-col sm:flex-row items-center justify-center gap-3 pt-2 max-w-5xl mx-auto w-full">
        <div className="hidden sm:block sm:flex-1 text-left">
          <span className="text-xs text-gray-400 font-medium">
            {selectedStyles.length > 0
              ? `${selectedStyles.length} univers sélectionné${selectedStyles.length > 1 ? 's' : ''}`
              : 'Tout le catalogue sera affiché par défaut'}
          </span>
        </div>

        <button
          type="button"
          disabled={submitting}
          onClick={handleContinue}
          className="px-10 py-3.5 rounded-full bg-gradient-to-r from-[#F59E0B] via-[#EC4899] to-[#8B5CF6] hover:brightness-110 active:scale-[0.98] text-white font-black text-sm shadow-[0_0_32px_rgba(168,85,247,0.42)] transition-all flex items-center gap-1.5 disabled:opacity-60"
        >
          <span>{submitting ? 'Enregistrement...' : 'Continuer'}</span>
          <ChevronRight className="w-4 h-4 stroke-[2.5]" />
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
