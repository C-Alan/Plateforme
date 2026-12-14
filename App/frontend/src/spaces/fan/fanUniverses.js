export const FAN_UNIVERSES = [
  {
    id: 'musique',
    title: 'Musique & Concerts',
    tags: 'Afro-beat, Rap, Zouglou',
    shortLabel: 'Musique',
    accent: 'from-amber-500/30 via-purple-600/20 to-indigo-950/60',
  },
  {
    id: 'videos',
    title: 'Vidéos & Courts-métrages',
    tags: 'Webséries, Clips, Cinéma',
    shortLabel: 'Vidéos',
    accent: 'from-rose-500/25 via-purple-700/20 to-slate-950/60',
  },
  {
    id: 'exclusivites',
    title: 'Exclusivités & Coulisses',
    tags: 'VIP, Backstage',
    shortLabel: 'Exclusivités VIP',
    accent: 'from-red-600/30 via-amber-500/20 to-purple-950/60',
  },
  {
    id: 'lives',
    title: 'Directs & Lives',
    tags: 'Concerts Live, Interaction',
    shortLabel: 'Directs & Lives',
    accent: 'from-pink-600/25 via-indigo-700/25 to-slate-950/60',
  },
  {
    id: 'humour',
    title: 'Humour & Spectacles',
    tags: 'Stand-up, Théâtre, Sketchs',
    shortLabel: 'Humour',
    accent: 'from-amber-500/25 via-violet-700/25 to-slate-950/60',
  },
  {
    id: 'culture',
    title: 'Culture & Art',
    tags: 'Mode, Danse, Artisanat',
    shortLabel: 'Culture & Art',
    accent: 'from-orange-500/30 via-emerald-700/20 to-slate-950/60',
  },
];

export function getUniverseById(id) {
  return FAN_UNIVERSES.find((u) => u.id === id);
}

export function postMatchesUniverse(post, styleId) {
  if (!post) return false;
  const ctype = (post.content_type || '').toLowerCase();
  const vis = (post.visibility || '').toLowerCase();
  const cat = (post.artist_category || '').toLowerCase();
  const textBlob = `${cat} ${(post.title || '').toLowerCase()} ${(post.caption || '').toLowerCase()}`;

  switch (styleId) {
    case 'musique':
      return (
        ctype === 'music' ||
        ['musique', 'rap', 'afro', 'zouglou', 'variété', 'variete', 'concert', 'album', 'single', 'masterclass'].some((k) =>
          textBlob.includes(k)
        )
      );
    case 'videos':
      return (
        ctype === 'video' ||
        ['vidéo', 'video', 'cinéma', 'cinema', 'clip', 'websérie', 'court-métrage', 'film'].some((k) =>
          textBlob.includes(k)
        )
      );
    case 'exclusivites':
      return (
        vis === 'subscribers' ||
        vis === 'ppv' ||
        ctype === 'podcast' ||
        ctype === 'story' ||
        ['vip', 'backstage', 'coulisse', 'exclusi', 'privé'].some((k) => textBlob.includes(k))
      );
    case 'lives':
      return (
        ctype === 'story' ||
        ['live', 'direct', 'streaming', 'scène', 'scene', 'concert'].some((k) => textBlob.includes(k))
      );
    case 'humour':
      return ['humour', 'stand-up', 'standup', 'comédie', 'comedie', 'sketch', 'théâtre', 'theatre', 'spectacle'].some(
        (k) => textBlob.includes(k)
      );
    case 'culture':
      return (
        ctype === 'photo' ||
        ctype === 'image' ||
        ['culture', 'art', 'mode', 'danse', 'chorégraphie', 'choregraphie', 'artisanat', 'lifestyle', 'peinture', 'visuel'].some((k) =>
          textBlob.includes(k)
        )
      );
    default:
      return true;
  }
}

export function postMatchesStyles(post, styles = []) {
  if (!Array.isArray(styles) || styles.length === 0) return true;
  return styles.some((styleId) => postMatchesUniverse(post, styleId));
}

export function artistMatchesStyles(artist, styles = []) {
  if (!Array.isArray(styles) || styles.length === 0) return true;
  const cat = (artist?.category || '').toLowerCase();
  const bio = (artist?.bio || '').toLowerCase();
  const blob = `${cat} ${bio}`;

  return styles.some((styleId) => {
    switch (styleId) {
      case 'musique':
        return ['musique', 'rap', 'afro', 'zouglou', 'variété', 'variete', 'masterclass'].some((k) => blob.includes(k));
      case 'videos':
        return ['cinéma', 'cinema', 'arts visuels', 'vidéo', 'video', 'clip'].some((k) => blob.includes(k));
      case 'exclusivites':
        return true; // Tous les créateurs certifiés publient des exclusivités VIP / Backstage
      case 'lives':
        return ['musique', 'humour', 'danse', 'concert', 'live'].some((k) => blob.includes(k));
      case 'humour':
        return ['humour', 'stand-up', 'standup', 'comédie', 'théâtre', 'spectacle'].some((k) => blob.includes(k));
      case 'culture':
        return ['mode', 'lifestyle', 'danse', 'chorégraphie', 'arts visuels', 'culture', 'artisanat'].some((k) =>
          blob.includes(k)
        );
      default:
        return true;
    }
  });
}
