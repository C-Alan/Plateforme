import React from 'react';
import certifiedBadgeImg from '../../assets/badge-certified.png';

/**
 * Détermine de manière fiable si un créateur de contenu (ou un élément porté par un créateur de contenu)
 * possède une certification validée par l'administration CDAR (kyc_status === 'verified').
 */
export function isArtistVerified(subject) {
  if (!subject || typeof subject !== 'object') return false;
  if (subject.artist_verified === true || subject.author_verified === true) return true;
  if (subject.artist_kyc_status === 'verified') return true;
  if (subject.role && subject.role !== 'artist') return false;
  return Boolean(subject.is_verified === true || subject.kyc_status === 'verified');
}

const ICON_SIZES = {
  xs: 'w-4 h-4',
  sm: 'w-5 h-5',
  md: 'w-6 h-6',
  lg: 'w-7 h-7',
};

/**
 * Badge officiel de certification Créateur de Contenu CDAR (validation admin/KYC),
 * utilisant le sceau doré officiel de la plateforme.
 * S'affiche uniquement lorsque `verified` est vrai.
 */
export default function VerifiedBadge({
  verified = false,
  artist = null,
  variant = 'icon', // 'icon' | 'chip' | 'pill'
  size = 'sm',
  label = 'Certifié CDAR',
  className = '',
}) {
  const isVerified = artist ? isArtistVerified(artist) : Boolean(verified);
  if (!isVerified) return null;

  const tooltip = "Créateur de Contenu certifié CDAR — Identité et compte validés par l'administration";
  const iconCls = ICON_SIZES[size] || ICON_SIZES.sm;

  const SealImage = (
    <img
      src={certifiedBadgeImg}
      alt="Créateur de Contenu certifié CDAR"
      className={`${iconCls} object-contain flex-shrink-0 select-none pointer-events-none drop-shadow-[0_1px_4px_rgba(245,158,11,0.45)]`}
      draggable={false}
    />
  );

  if (variant === 'pill') {
    return (
      <span
        title={tooltip}
        aria-label={tooltip}
        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-gradient-to-r from-amber-500/15 via-yellow-500/15 to-amber-600/15 border border-amber-400/50 text-amber-700 dark:text-amber-200 text-[10px] font-black tracking-wide shadow-[0_2px_10px_rgba(245,158,11,0.2)] flex-shrink-0 ${className}`}
      >
        {SealImage}
        <span>{label}</span>
      </span>
    );
  }

  if (variant === 'chip') {
    return (
      <span
        title={tooltip}
        aria-label={tooltip}
        className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-gradient-to-r from-amber-500/15 to-yellow-500/15 border border-amber-400/45 text-amber-700 dark:text-amber-200 text-[9px] font-black flex-shrink-0 ${className}`}
      >
        {SealImage}
        <span>{label === 'Certifié CDAR' ? 'Certifié' : label}</span>
      </span>
    );
  }

  return (
    <span
      title={tooltip}
      aria-label={tooltip}
      className={`inline-flex items-center justify-center flex-shrink-0 align-middle ${className}`}
    >
      {SealImage}
    </span>
  );
}
