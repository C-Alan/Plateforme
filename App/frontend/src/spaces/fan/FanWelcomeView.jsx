import React, { useState } from 'react';
import {
  Sparkles, ArrowRight, ArrowLeft, Flame, Compass, Radio,
  MessageSquare, ShieldCheck, Music, Video, CheckCircle2
} from 'lucide-react';

const CONFETTI_PIECES = [
  { left: '6%', top: '14%', rotate: '18deg', color: '#A855F7', w: 10, h: 5 },
  { left: '14%', top: '34%', rotate: '-32deg', color: '#F59E0B', w: 8, h: 4 },
  { left: '22%', top: '10%', rotate: '45deg', color: '#38BDF8', w: 7, h: 7 },
  { left: '8%', top: '68%', rotate: '-18deg', color: '#FBBF24', w: 10, h: 4 },
  { left: '18%', top: '86%', rotate: '28deg', color: '#C084FC', w: 9, h: 4 },
  { left: '42%', top: '14%', rotate: '-20deg', color: '#F59E0B', w: 8, h: 4 },
  { left: '64%', top: '18%', rotate: '35deg', color: '#A855F7', w: 8, h: 4 },
  { left: '86%', top: '12%', rotate: '-25deg', color: '#F59E0B', w: 10, h: 5 },
  { left: '92%', top: '40%', rotate: '40deg', color: '#FB923C', w: 8, h: 4 },
  { left: '89%', top: '76%', rotate: '-42deg', color: '#FBBF24', w: 9, h: 4 },
  { left: '72%', top: '88%', rotate: '15deg', color: '#A855F7', w: 8, h: 4 },
];

export default function FanWelcomeView({ currentUser, onComplete, onSkipToVisitor }) {
  const [step, setStep] = useState(1);
  const [submitting, setSubmitting] = useState(false);

  const fanName = currentUser?.display_name || 'Fan';

  const stepTitles = {
    1: 'Bienvenue',
    2: "L'Expérience CDAR",
    3: 'Prêt à vibrer'
  };

  const finishOnboarding = async (targetTab = 'feed') => {
    if (submitting) return;
    setSubmitting(true);
    try {
      await onComplete(targetTab);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen w-full font-['Plus_Jakarta_Sans',sans-serif] relative overflow-hidden bg-[#0F081D] text-white flex flex-col justify-between p-5 sm:p-8 lg:p-12 select-none animate-in fade-in duration-500">
      {/* Fond dégradé profond violet -> ambre fidèle à Welcome_Fan.jpg */}
      <div
        className="absolute inset-0 pointer-events-none"
        style={{
          background:
            'radial-gradient(circle at 18% 35%, rgba(124, 58, 237, 0.34) 0%, rgba(19, 10, 36, 0.92) 48%), radial-gradient(circle at 86% 45%, rgba(217, 119, 6, 0.32) 0%, rgba(15, 8, 29, 0.95) 60%)',
        }}
      />

      {/* Confettis subtils flottants */}
      <div className="absolute inset-0 pointer-events-none overflow-hidden">
        {CONFETTI_PIECES.map((c, idx) => (
          <span
            key={idx}
            className="absolute rounded-sm opacity-45"
            style={{
              left: c.left,
              top: c.top,
              width: `${c.w}px`,
              height: `${c.h}px`,
              backgroundColor: c.color,
              transform: `rotate(${c.rotate})`,
            }}
          />
        ))}
      </div>

      {/* 1. HEADER : Logo CDAR Afrique + Pill Étape */}
      <div className="relative z-10 w-full max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
        {/* Logo CDAR avec silhouette Afrique & ondes audio */}
        <div className="flex items-center gap-3 self-start sm:self-auto">
          <div className="w-11 h-11 flex-shrink-0 flex items-center justify-center">
            <svg viewBox="0 0 64 64" className="w-11 h-11 drop-shadow-[0_4px_14px_rgba(249,115,22,0.35)]">
              <defs>
                <linearGradient id="cdarAfricaGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#8B5CF6" />
                  <stop offset="55%" stopColor="#EC4899" />
                  <stop offset="100%" stopColor="#F59E0B" />
                </linearGradient>
              </defs>
              <path
                d="M23 6c7-1 14 1 19 5 4 3 5 7 9 11 4 4 6 7 4 11-2 4-7 7-9 12-2 5-3 12-8 14-5 2-8-3-10-8-2-4-2-9-5-12-4-4-11-4-14-9-3-5-2-13 3-18 3-3 7-5 11-6z"
                fill="url(#cdarAfricaGrad)"
              />
              <rect x="24" y="24" width="2.5" height="12" rx="1.2" fill="#0F081D" />
              <rect x="29" y="19" width="2.5" height="22" rx="1.2" fill="#0F081D" />
              <rect x="34" y="22" width="2.5" height="16" rx="1.2" fill="#0F081D" />
              <rect x="39" y="25" width="2.5" height="10" rx="1.2" fill="#0F081D" />
            </svg>
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-2xl font-black tracking-tight text-white leading-none">CDAR</span>
              <span className="flex items-center gap-0.5 h-5">
                <span className="w-1 h-2 bg-purple-400 rounded-full" />
                <span className="w-1 h-4 bg-pink-400 rounded-full" />
                <span className="w-1 h-5 bg-orange-400 rounded-full" />
                <span className="w-1 h-3 bg-amber-400 rounded-full" />
                <span className="w-1 h-4 bg-orange-300 rounded-full" />
              </span>
            </div>
            <p className="text-[10px] text-gray-300/80 font-medium tracking-wide mt-0.5">
              Plateforme des Créateurs de Contenu d&apos;Afrique
            </p>
          </div>
        </div>

        {/* Badge Étape centré */}
        <div className="px-5 py-2 rounded-full bg-white/[0.06] border border-white/15 backdrop-blur-md text-xs font-bold text-gray-100 shadow-lg flex items-center gap-2">
          <span className="text-purple-300 font-black">Étape {step} / 3</span>
          <span className="text-white/40">•</span>
          <span>{stepTitles[step]}</span>
        </div>

        <div className="hidden sm:block w-36 text-right">
          <span className="text-[11px] font-bold text-amber-300/90 truncate block">
            👋 {fanName}
          </span>
        </div>
      </div>

      {/* 2. CORPS PRINCIPAL SELON L'ÉTAPE */}
      {step === 1 && (
        <div className="relative z-10 w-full max-w-6xl mx-auto my-auto py-6 space-y-8">
          {/* Hero Titre + Illustration festive à droite */}
          <div className="relative flex flex-col md:flex-row items-center justify-center gap-6 text-center">
            <div className="max-w-xl space-y-3">
              <h1 className="text-3xl sm:text-4xl lg:text-5xl font-black tracking-tight leading-tight">
                <span className="bg-gradient-to-r from-[#C4B5FD] via-[#E9D5FF] to-white bg-clip-text text-transparent">
                  Bienvenue
                </span>{' '}
                <span className="text-white">sur CDAR !</span>{' '}
                <span className="inline-block animate-bounce" style={{ animationDuration: '2.5s' }}>🎉</span>
              </h1>
              <p className="text-sm sm:text-base text-gray-200/85 leading-relaxed max-w-lg mx-auto">
                Découvre, soutiens et vibre avec la culture et les créateurs de contenu d&apos;Afrique comme jamais auparavant.
              </p>
            </div>

            {/* Illustration festive créateur de contenu & musique (fidèle au côté droit de Welcome_Fan.jpg) */}
            <div className="hidden lg:flex items-center justify-center w-44 h-36 relative flex-shrink-0">
              <svg viewBox="0 0 180 140" className="w-full h-full drop-shadow-[0_10px_25px_rgba(245,158,11,0.25)]">
                {/* Notes & rubans */}
                <path d="M24 34 Q42 18 52 38" stroke="#A855F7" strokeWidth="3" fill="none" strokeLinecap="round" />
                <path d="M138 22 Q154 34 142 52" stroke="#F59E0B" strokeWidth="3" fill="none" strokeLinecap="round" />
                <circle cx="152" cy="24" r="4" fill="#FBBF24" />
                <circle cx="32" cy="54" r="3" fill="#EC4899" />
                {/* Djembé */}
                <path d="M40 82 L68 82 L62 124 L46 124 Z" fill="#B45309" stroke="#FDE68A" strokeWidth="1.5" />
                <ellipse cx="54" cy="82" rx="15" ry="5" fill="#FDE68A" />
                {/* Personnage festif */}
                <circle cx="102" cy="48" r="16" fill="#7C2D12" />
                <path d="M88 42 Q102 28 116 42" stroke="#F59E0B" strokeWidth="5" fill="none" strokeLinecap="round" />
                <circle cx="97" cy="48" r="1.8" fill="#FFF" />
                <circle cx="107" cy="48" r="1.8" fill="#FFF" />
                <path d="M97 54 Q102 59 107 54" stroke="#FFF" strokeWidth="2" fill="none" strokeLinecap="round" />
                {/* Tunique colorée */}
                <path d="M82 68 Q102 62 122 68 L128 118 L76 118 Z" fill="url(#cdarAfricaGrad)" />
                {/* Micro */}
                <line x1="128" y1="68" x2="142" y2="50" stroke="#CBD5E1" strokeWidth="3" strokeLinecap="round" />
                <circle cx="144" cy="47" r="6" fill="#E2E8F0" stroke="#7C3AED" strokeWidth="2" />
              </svg>
            </div>
          </div>

          {/* 3 Cartes Fonctionnalités Glassmorphism */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4 sm:gap-5">
            {/* Carte 1 : Contenus exclusifs & en direct */}
            <div className="rounded-3xl p-6 bg-white/[0.04] backdrop-blur-xl border border-purple-400/50 shadow-[0_0_30px_rgba(168,85,247,0.18)] flex flex-col items-center text-center space-y-4 hover:border-amber-400/60 transition-all">
              <div className="h-24 flex items-center justify-center gap-3">
                {/* Scène */}
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-purple-600/40 to-amber-500/30 border border-white/15 flex items-center justify-center shadow-lg">
                  <Music className="w-6 h-6 text-amber-300" />
                </div>
                {/* Micro */}
                <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-500/30 to-purple-600/30 border border-white/15 flex items-center justify-center shadow-lg -mt-3">
                  <Video className="w-6 h-6 text-purple-300" />
                </div>
                {/* Badge LIVE */}
                <div className="px-2.5 py-2 rounded-2xl bg-rose-500/20 border border-rose-400/50 flex flex-col items-center justify-center shadow-lg">
                  <Radio className="w-5 h-5 text-rose-400 animate-pulse" />
                  <span className="text-[9px] font-black text-rose-300 tracking-wider mt-0.5">LIVE</span>
                </div>
              </div>

              <div className="space-y-1.5">
                <h3 className="text-sm sm:text-base font-black text-white">
                  Des contenus exclusifs &amp; en direct
                </h3>
                <p className="text-xs text-gray-300/85 leading-relaxed">
                  Accès à des musiques, vidéos et événements uniques.
                </p>
              </div>
            </div>

            {/* Carte 2 : Soutiens directement tes créateurs de contenu */}
            <div className="rounded-3xl p-6 bg-white/[0.03] backdrop-blur-xl border border-white/12 flex flex-col items-center text-center space-y-4 hover:border-purple-400/50 transition-all">
              <div className="h-24 flex items-center justify-center gap-2.5">
                <div className="w-11 h-11 rounded-2xl bg-purple-600/30 border border-purple-400/30 flex items-center justify-center text-rose-400 text-xl shadow-lg">
                  ❤️
                </div>
                <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-amber-500/30 to-purple-600/30 border border-amber-400/40 flex items-center justify-center text-amber-300 text-2xl shadow-xl -mt-3">
                  ⭐
                </div>
                <div className="w-11 h-11 rounded-2xl bg-emerald-500/20 border border-emerald-400/30 flex items-center justify-center text-emerald-300 text-xl shadow-lg">
                  👛
                </div>
              </div>

              <div className="space-y-1.5">
                <h3 className="text-sm sm:text-base font-black text-white">
                  Soutiens directement tes créateurs de contenu
                </h3>
                <p className="text-xs text-gray-300/85 leading-relaxed">
                  80% des revenus vont aux créateurs de contenu via abonnements, pourboires (Tips) et Pay-Per-View.
                </p>
              </div>
            </div>

            {/* Carte 3 : Paiements simples & locaux */}
            <div className="rounded-3xl p-6 bg-white/[0.03] backdrop-blur-xl border border-white/12 flex flex-col items-center text-center space-y-4 hover:border-amber-400/50 transition-all">
              <div className="h-24 flex items-center justify-center gap-2">
                <span className="px-2 py-1 rounded-lg bg-[#FF6600]/25 border border-[#FF6600]/50 text-[10px] font-black text-orange-300">
                  OM
                </span>
                <div className="w-11 h-16 rounded-xl bg-gradient-to-b from-purple-600/40 to-indigo-900/60 border border-purple-400/40 flex items-center justify-center text-xs font-black text-amber-300 shadow-lg">
                  XOF
                </div>
                <div className="flex flex-col gap-1 text-amber-400 font-black text-xs">
                  <span>⇄</span>
                </div>
                <div className="w-11 h-16 rounded-xl bg-gradient-to-b from-cyan-500/30 to-emerald-900/50 border border-cyan-400/40 flex items-center justify-center text-xs font-black text-emerald-300 shadow-lg">
                  CFA
                </div>
                <span className="px-2 py-1 rounded-lg bg-cyan-500/20 border border-cyan-400/40 text-[10px] font-black text-cyan-300">
                  Wave
                </span>
              </div>

              <div className="space-y-1.5">
                <h3 className="text-sm sm:text-base font-black text-white">
                  Paiements simples &amp; locaux
                </h3>
                <p className="text-xs text-gray-300/85 leading-relaxed">
                  Micro-paiements et retraits en Franc CFA (XOF) via Orange Money, Wave, MTN MoMo et Moov Money.
                </p>
              </div>
            </div>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="relative z-10 my-auto py-6 space-y-7 max-w-4xl mx-auto w-full animate-in fade-in duration-300">
          <div className="text-center space-y-2">
            <h2 className="text-2xl sm:text-4xl font-black text-white">
              Ton espace Fan tout-en-un
            </h2>
            <p className="text-xs sm:text-sm text-gray-300 max-w-lg mx-auto">
              Tout est relié pour te permettre de suivre tes créateurs de contenu préférés en direct et en exclusivité.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="rounded-3xl p-5 bg-white/[0.04] border border-white/15 space-y-2.5">
              <div className="w-11 h-11 rounded-2xl bg-orange-500/20 border border-orange-500/40 flex items-center justify-center text-orange-400">
                <Flame className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-black text-white">Fil d&apos;Actualité &amp; Lecteurs</h3>
              <p className="text-xs text-gray-300/85 leading-relaxed">
                Retrouve instantanément les nouvelles publications (audio, vidéos, photos, podcasts) dès leur mise en ligne.
              </p>
            </div>

            <div className="rounded-3xl p-5 bg-white/[0.04] border border-white/15 space-y-2.5">
              <div className="w-11 h-11 rounded-2xl bg-rose-500/20 border border-rose-500/40 flex items-center justify-center text-rose-400">
                <Radio className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-black text-white">Lives &amp; Replays 48h</h3>
              <p className="text-xs text-gray-300/85 leading-relaxed">
                Assiste aux concerts et sessions studio en direct, discute dans le chat et encourage tes créateurs de contenu avec des Tips.
              </p>
            </div>

            <div className="rounded-3xl p-5 bg-white/[0.04] border border-white/15 space-y-2.5">
              <div className="w-11 h-11 rounded-2xl bg-purple-500/20 border border-purple-500/40 flex items-center justify-center text-purple-300">
                <MessageSquare className="w-5 h-5" />
              </div>
              <h3 className="text-sm font-black text-white">Club VIP &amp; Messagerie</h3>
              <p className="text-xs text-gray-300/85 leading-relaxed">
                Rejoins les communautés officielles et accède au chat privé 1-à-1 avec tes abonnements VIP et Super Fan.
              </p>
            </div>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="relative z-10 my-auto py-6 space-y-7 max-w-2xl mx-auto w-full text-center animate-in fade-in duration-300">
          <div className="w-16 h-16 rounded-3xl bg-gradient-to-tr from-purple-600 to-amber-500 flex items-center justify-center mx-auto shadow-xl shadow-orange-500/25">
            <CheckCircle2 className="w-8 h-8 text-white" />
          </div>

          <div className="space-y-2">
            <h2 className="text-2xl sm:text-4xl font-black text-white">
              Bienvenue dans la famille, {fanName} !
            </h2>
            <p className="text-xs sm:text-sm text-gray-300 max-w-md mx-auto leading-relaxed">
              Ton compte Fan est actif. Choisis par où tu souhaites commencer ton exploration de CDAR.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
            <button
              type="button"
              disabled={submitting}
              onClick={() => finishOnboarding('feed')}
              className="p-5 rounded-3xl bg-gradient-to-r from-[#7C3AED]/30 to-[#FF7A00]/30 border border-orange-400/50 hover:border-orange-300 text-left space-y-2 transition-all hover:scale-[1.02] disabled:opacity-50"
            >
              <div className="flex items-center justify-between">
                <Flame className="w-6 h-6 text-amber-400" />
                <ArrowRight className="w-4 h-4 text-white" />
              </div>
              <h3 className="text-sm font-black text-white">Ouvrir le Fil d&apos;Actualité</h3>
              <p className="text-[11px] text-gray-300">
                Voir les dernières publications des créateurs de contenu certifiés.
              </p>
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={() => finishOnboarding('discovery')}
              className="p-5 rounded-3xl bg-white/[0.05] border border-white/20 hover:border-purple-400/60 text-left space-y-2 transition-all hover:scale-[1.02] disabled:opacity-50"
            >
              <div className="flex items-center justify-between">
                <Compass className="w-6 h-6 text-purple-300" />
                <ArrowRight className="w-4 h-4 text-white" />
              </div>
              <h3 className="text-sm font-black text-white">Découvrir les Créateurs de Contenu</h3>
              <p className="text-[11px] text-gray-300">
                Parcourir le catalogue par catégorie et trouver tes créateurs favoris.
              </p>
            </button>
          </div>
        </div>
      )}

      {/* 3. FOOTER ACTIONS */}
      <div className="relative z-10 flex flex-col items-center space-y-3 pt-4">
        {step === 1 && (
          <>
            <button
              type="button"
              onClick={() => setStep(2)}
              className="px-9 py-3.5 rounded-full bg-gradient-to-r from-[#7C3AED] via-[#C05621] to-[#F59E0B] hover:brightness-110 active:scale-[0.98] text-white font-black text-sm shadow-[0_10px_30px_rgba(245,158,11,0.3)] transition-all flex items-center gap-2"
            >
              <span>Commencer l&apos;aventure</span>
              <span>🚀</span>
            </button>

            <button
              type="button"
              disabled={submitting}
              onClick={() => (onSkipToVisitor ? onSkipToVisitor() : finishOnboarding('discovery'))}
              className="text-xs font-semibold text-gray-300/80 hover:text-white underline underline-offset-4 transition-colors"
            >
              Découvrir directement la plateforme
            </button>
          </>
        )}

        {step === 2 && (
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setStep(1)}
              className="px-5 py-3 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-white flex items-center gap-1.5"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>Retour</span>
            </button>
            <button
              type="button"
              onClick={() => setStep(3)}
              className="px-8 py-3 rounded-full bg-gradient-to-r from-[#7C3AED] via-[#C05621] to-[#F59E0B] hover:brightness-110 text-white font-black text-xs sm:text-sm shadow-lg flex items-center gap-2"
            >
              <span>Continuer</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        )}

        {step === 3 && (
          <button
            type="button"
            onClick={() => setStep(2)}
            className="text-xs font-semibold text-gray-400 hover:text-white flex items-center gap-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Revenir à l&apos;étape précédente</span>
          </button>
        )}

        <div className="flex items-center gap-1.5 pt-1 text-[10px] text-gray-400">
          <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
          <span>Espace Fan sécurisé CDAR</span>
        </div>
      </div>
    </div>
  );
}
