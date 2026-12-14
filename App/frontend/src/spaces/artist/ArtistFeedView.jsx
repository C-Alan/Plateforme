import React, { useState, useEffect, useMemo } from 'react';
import {
  Flame, Search, Handshake, Users, MessageCircle, Send, CheckCircle2,
  XCircle, Clock, X, Lock, AlertCircle, Play, Heart
} from 'lucide-react';
import {
  apiGetFeed,
  apiGetArtists,
  apiGetCollaborations,
  apiCreateCollaboration,
  apiRespondCollaboration,
  apiSendCollaborationMessage,
  apiTogglePostLike,
} from '../../api';
import PostCommentsSection from '../shared/PostCommentsSection';
import VerifiedBadge from '../shared/VerifiedBadge';

const COLLAB_TYPES = [
  'Featuring / Duo',
  'Clip / Vidéo',
  'Live Partagé',
  'Remix / Production',
  'Événement / Scène',
  'Autre',
];

const STATUS_BADGES = {
  pending: {
    label: 'En attente',
    cls: 'bg-amber-500/15 text-amber-300 border-amber-400/40',
    icon: Clock,
  },
  accepted: {
    label: 'Acceptée',
    cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/40',
    icon: CheckCircle2,
  },
  declined: {
    label: 'Déclinée',
    cls: 'bg-rose-500/15 text-rose-300 border-rose-400/40',
    icon: XCircle,
  },
  cancelled: {
    label: 'Annulée',
    cls: 'bg-slate-500/20 text-gray-300 border-white/15',
    icon: XCircle,
  },
};

export default function ArtistFeedView({ currentUser, onCollaborationsChanged, externalSearchQuery, onSearchQueryChange, focusPost = null, onClearFocusPost }) {
  const [posts, setPosts] = useState([]);
  const [artists, setArtists] = useState([]);
  const [collaborations, setCollaborations] = useState([]);
  const [loading, setLoading] = useState(true);

  // Recherche texte
  const [internalSearchQuery, setInternalSearchQuery] = useState('');
  const searchQuery = externalSearchQuery !== undefined ? externalSearchQuery : internalSearchQuery;
  const setSearchQuery = (val) => {
    if (onSearchQueryChange) {
      onSearchQueryChange(val);
    } else {
      setInternalSearchQuery(val);
    }
  };

  // Likes & Commentaires
  const [openComments, setOpenComments] = useState({});
  const [commentCounts, setCommentCounts] = useState({});
  const [likedStates, setLikedStates] = useState({});
  const [likeCounts, setLikeCounts] = useState({});
  const [highlightedPostId, setHighlightedPostId] = useState(null);

  useEffect(() => {
    if (!focusPost?.id) return;
    setHighlightedPostId(focusPost.id);
    if (focusPost.openComments) {
      setOpenComments((prev) => ({ ...prev, [focusPost.id]: true }));
    }
    if (loading) return;
    const scrollTimer = setTimeout(() => {
      const el = document.getElementById(`artist-post-${focusPost.id}`);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 120);
    const clearTimer = setTimeout(() => {
      setHighlightedPostId(null);
      if (onClearFocusPost) onClearFocusPost();
    }, 4500);
    return () => {
      clearTimeout(scrollTimer);
      clearTimeout(clearTimer);
    };
  }, [focusPost?.id, focusPost?.ts, loading, filteredPosts.length]);

  const handleToggleLike = async (post) => {
    if (!post?.id) return;
    const prevLiked = likedStates[post.id] !== undefined ? likedStates[post.id] : Boolean(post.is_liked);
    const prevCount = likeCounts[post.id] !== undefined ? likeCounts[post.id] : (post.likes_count || 0);
    setLikedStates((prev) => ({ ...prev, [post.id]: !prevLiked }));
    setLikeCounts((prev) => ({ ...prev, [post.id]: Math.max(0, prevCount + (prevLiked ? -1 : 1)) }));
    try {
      const res = await apiTogglePostLike(post.id);
      setLikedStates((prev) => ({ ...prev, [post.id]: Boolean(res?.is_liked) }));
      if (typeof res?.likes_count === 'number') {
        setLikeCounts((prev) => ({ ...prev, [post.id]: res.likes_count }));
      }
    } catch {
      // Conservation locale en cas d'erreur réseau
    }
  };

  // Modale Proposition de Collaboration
  const [collabTarget, setCollabTarget] = useState(null); // { artist, post? }
  const [collabType, setCollabType] = useState(COLLAB_TYPES[0]);
  const [collabTitle, setCollabTitle] = useState('');
  const [collabSplit, setCollabSplit] = useState('');
  const [collabMessage, setCollabMessage] = useState('');
  const [collabSubmitting, setCollabSubmitting] = useState(false);
  const [collabError, setCollabError] = useState(null);
  const [toastMsg, setToastMsg] = useState(null);

  // Réponses & Discussion dans Collaborations
  const [responseNotes, setResponseNotes] = useState({});
  const [discussionInputs, setDiscussionInputs] = useState({});
  const [expandedCollabId, setExpandedCollabId] = useState(null);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [feedRes, artistsRes, collabsRes] = await Promise.all([
        apiGetFeed().catch(() => []),
        apiGetArtists().catch(() => []),
        apiGetCollaborations().catch(() => []),
      ]);
      setPosts(Array.isArray(feedRes) ? feedRes : []);
      setArtists(Array.isArray(artistsRes) ? artistsRes : []);
      const cList = Array.isArray(collabsRes) ? collabsRes : [];
      setCollaborations(cList);
      if (onCollaborationsChanged) {
        onCollaborationsChanged(cList);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const showToast = (msg) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 4000);
  };

  const openCollabModal = (artist, post = null) => {
    if (!artist || artist.id === currentUser?.id) return;
    setCollabTarget({ artist, post });
    setCollabType(
      post?.content_type === 'video' ? 'Clip / Vidéo' : 'Featuring / Duo'
    );
    setCollabTitle(
      post?.title
        ? `Collab autour de "${post.title}"`
        : `Proposition de collaboration avec ${artist.stage_name}`
    );
    setCollabSplit('');
    setCollabMessage('');
    setCollabError(null);
  };

  const handleSubmitCollab = async (e) => {
    e.preventDefault();
    if (!collabTarget || collabSubmitting) return;
    if (!collabTitle.trim() || !collabMessage.trim()) {
      setCollabError('Veuillez renseigner un titre et un message de proposition.');
      return;
    }

    setCollabSubmitting(true);
    setCollabError(null);
    try {
      const created = await apiCreateCollaboration({
        recipient_artist_id: collabTarget.artist.id,
        reference_post_id: collabTarget.post?.id || null,
        collab_type: collabType,
        title: collabTitle.trim(),
        message: collabMessage.trim(),
        proposed_split: collabSplit.trim() || null,
      });
      const updated = [created, ...collaborations];
      setCollaborations(updated);
      if (onCollaborationsChanged) onCollaborationsChanged(updated);
      setCollabTarget(null);
      showToast(`🤝 Proposition envoyée à ${collabTarget.artist.stage_name} !`);
    } catch (err) {
      setCollabError(err.message || "Erreur lors de l'envoi de la proposition");
    } finally {
      setCollabSubmitting(false);
    }
  };

  const handleRespond = async (collabId, statusValue) => {
    try {
      const updatedCollab = await apiRespondCollaboration(collabId, {
        status: statusValue,
        response_note: (responseNotes[collabId] || '').trim() || null,
      });
      const updatedList = collaborations.map((c) =>
        c.id === collabId ? updatedCollab : c
      );
      setCollaborations(updatedList);
      if (onCollaborationsChanged) onCollaborationsChanged(updatedList);
      setResponseNotes((prev) => ({ ...prev, [collabId]: '' }));
      showToast(
        statusValue === 'accepted'
          ? '✅ Collaboration acceptée ! Vous pouvez maintenant échanger.'
          : statusValue === 'declined'
            ? 'Proposition déclinée.'
            : 'Proposition annulée.'
      );
    } catch (err) {
      alert(err.message || 'Action impossible');
    }
  };

  const handleSendDiscussion = async (e, collabId) => {
    e.preventDefault();
    const content = (discussionInputs[collabId] || '').trim();
    if (!content) return;
    try {
      const sent = await apiSendCollaborationMessage(collabId, content);
      setCollaborations((prev) =>
        prev.map((c) =>
          c.id === collabId
            ? { ...c, messages: [...(c.messages || []), sent] }
            : c
        )
      );
      setDiscussionInputs((prev) => ({ ...prev, [collabId]: '' }));
    } catch (err) {
      alert(err.message || "Erreur d'envoi");
    }
  };

  const otherArtists = useMemo(
    () => artists.filter((a) => a.id !== currentUser?.id),
    [artists, currentUser?.id]
  );

  const filteredPosts = useMemo(() => {
    return posts.filter((post) => {
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        return (
          post.title?.toLowerCase().includes(q) ||
          post.caption?.toLowerCase().includes(q) ||
          post.artist_name?.toLowerCase().includes(q) ||
          post.artist_category?.toLowerCase().includes(q)
        );
      }
      return true;
    });
  }, [posts, searchQuery]);

  const filteredArtists = useMemo(() => {
    if (!searchQuery.trim()) return otherArtists;
    const q = searchQuery.trim().toLowerCase();
    return otherArtists.filter(
      (a) =>
        a.stage_name?.toLowerCase().includes(q) ||
        a.category?.toLowerCase().includes(q) ||
        a.bio?.toLowerCase().includes(q)
    );
  }, [otherArtists, searchQuery]);

  const incomingCollabs = useMemo(
    () => collaborations.filter((c) => c.recipient_artist_id === currentUser?.id),
    [collaborations, currentUser?.id]
  );

  const outgoingCollabs = useMemo(
    () => collaborations.filter((c) => c.sender_artist_id === currentUser?.id),
    [collaborations, currentUser?.id]
  );

  const pendingIncomingCount = incomingCollabs.filter(
    (c) => c.status === 'pending'
  ).length;

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
      {toastMsg && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 bg-gradient-to-r from-emerald-600 to-teal-500 text-white text-xs font-black px-5 py-3 rounded-full shadow-2xl border border-emerald-300/40 animate-bounce">
          {toastMsg}
        </div>
      )}

      {/* 1. Header Fil d'Actualité & Réseau Collaboratif (sans filtres superflus) */}
      <div className="relative overflow-hidden rounded-3xl p-5 sm:p-6 bg-gradient-to-r from-[#1A1328] via-[#171321] to-[#12121A] border border-amber-500/25 shadow-2xl space-y-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-gradient-to-tr from-[#FF5500]/20 to-amber-500/20 border border-amber-400/35 text-amber-300">
              <Handshake className="w-5 h-5" />
            </span>
            <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight">
              Fil d&apos;Actualité &amp; Collaborations Créateurs de Contenu
            </h2>
          </div>
          <p className="text-xs text-gray-300 mt-1 max-w-2xl">
            Découvrez les dernières créations des créateurs de contenu certifiés CDAR, commentez leurs œuvres et proposez des collaborations artistiques en direct.
          </p>
        </div>

        {/* Barre de recherche simple (masquée sur mobile/tablette car intégrée avec le bouton sidebar) */}
        <div className="hidden lg:block relative">
          <Search className="w-4 h-4 text-amber-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Rechercher une publication, un style ou un créateur de contenu..."
            className="w-full bg-[#0E0E18] border border-white/15 rounded-2xl pl-10 pr-8 py-2.5 text-xs text-white placeholder-gray-400 focus:outline-none focus:border-amber-500"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* 2. CONTENU DU FIL & COLLABORATIONS */}
      {loading ? (
        <div className="py-16 flex flex-col items-center justify-center text-gray-400 space-y-3">
          <div className="w-8 h-8 border-2 border-amber-500 border-t-transparent rounded-full animate-spin" />
          <span className="text-xs">Chargement du réseau des créateurs...</span>
        </div>
      ) : (
        <div className="space-y-8">
          {/* A. FIL DES PUBLICATIONS DES CRÉATEURS DE CONTENU */}
          {filteredPosts.length === 0 ? (
          <div className="rounded-3xl p-10 bg-white/[0.03] border border-white/10 text-center space-y-2">
            <Flame className="w-8 h-8 text-amber-400 mx-auto" />
            <p className="text-sm font-bold text-white">Aucune publication trouvée</p>
            <p className="text-xs text-gray-400">
              Les publications des créateurs de contenu certifiés apparaîtront ici dès leur mise en ligne.
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {filteredPosts.map((post) => {
              const isOwnPost = post.artist_id === currentUser?.id;
              const matchedArtist = artists.find((a) => a.id === post.artist_id) || {
                id: post.artist_id,
                stage_name: post.artist_name || 'Créateur de Contenu CDAR',
                category: post.artist_category || 'Créateur',
                avatar_url: post.artist_avatar,
              };
              const mediaUrl = post.media_url || post.teaser_media_url;

              return (
                <article
                  key={post.id}
                  id={`artist-post-${post.id}`}
                  className={`rounded-3xl overflow-hidden bg-white dark:bg-[#131320] border shadow-xl transition-all ${
                    highlightedPostId === post.id
                      ? 'border-amber-400 ring-2 ring-amber-400/70 shadow-glow-orange'
                      : 'border-slate-200 dark:border-white/10'
                  }`}
                >
                  {/* Header Créateur de Contenu + Bouton Collab */}
                  <div className="p-4 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={
                          post.artist_avatar ||
                          'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150'
                        }
                        alt={post.artist_name}
                        className="w-11 h-11 rounded-2xl object-cover border border-amber-400/40 flex-shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <h4 className="text-sm font-black text-slate-900 dark:text-white truncate">
                            {post.artist_name || 'Créateur de Contenu CDAR'}
                          </h4>
                          {isOwnPost && (
                            <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 border border-emerald-400/35 text-[10px] font-bold text-emerald-400">
                              Votre publication
                            </span>
                          )}
                          <span className="px-2 py-0.5 rounded-full bg-orange-500/15 border border-orange-400/30 text-[9px] font-black uppercase text-orange-400">
                            {post.content_type}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-500 dark:text-gray-400">
                          {post.artist_category || 'Créateur'} •{' '}
                          {new Date(post.created_at).toLocaleDateString('fr-FR', {
                            day: 'numeric',
                            month: 'long',
                          })}
                        </p>
                      </div>
                    </div>

                    {!isOwnPost && (
                      <button
                        type="button"
                        onClick={() => openCollabModal(matchedArtist, post)}
                        className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#FF5500] to-[#F59E0B] hover:brightness-110 text-white font-black text-xs flex items-center gap-1.5 shadow-md active:scale-95 transition-all"
                      >
                        <Handshake className="w-4 h-4" />
                        <span>Proposer une collab</span>
                      </button>
                    )}
                  </div>

                  {/* Titre & Description */}
                  {(post.title || post.caption) && (
                    <div className="px-5 pb-3 space-y-1">
                      {post.title && (
                        <h3 className="text-base font-extrabold text-slate-900 dark:text-white">
                          {post.title}
                        </h3>
                      )}
                      {post.caption && (
                        <p className="text-xs text-slate-600 dark:text-gray-300 leading-relaxed">
                          {post.caption}
                        </p>
                      )}
                    </div>
                  )}

                  {/* Aperçu Média */}
                  <div className="relative aspect-video w-full bg-[#09090F] border-y border-white/10 flex items-center justify-center overflow-hidden">
                    {post.is_locked ? (
                      <div className="p-6 text-center space-y-2">
                        <div className="w-12 h-12 rounded-2xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center mx-auto text-amber-300">
                          <Lock className="w-5 h-5" />
                        </div>
                        <p className="text-xs font-bold text-white">
                          Contenu {post.visibility === 'ppv' ? 'PPV' : 'VIP'} publié par {post.artist_name}
                        </p>
                        <p className="text-[11px] text-gray-400 max-w-sm mx-auto">
                          Vous pouvez échanger avec ce créateur de contenu ou lui proposer une collaboration directement sur ce projet.
                        </p>
                      </div>
                    ) : post.content_type === 'video' &&
                      (mediaUrl?.startsWith('data:video/') ||
                        /\.(mp4|webm|mov|mkv)(\?|$)/i.test(mediaUrl || '')) ? (
                      <video
                        src={mediaUrl}
                        poster={post.teaser_media_url || undefined}
                        controls
                        playsInline
                        className="w-full h-full object-contain bg-black"
                      />
                    ) : post.content_type === 'music' || post.content_type === 'podcast' ? (
                      <div className="p-6 text-center space-y-3 w-full max-w-md">
                        <div className="w-14 h-14 rounded-2xl bg-gradient-to-tr from-purple-600 to-amber-500 flex items-center justify-center mx-auto text-white shadow-lg">
                          <Play className="w-6 h-6 fill-white ml-0.5" />
                        </div>
                        <p className="text-xs font-bold text-white">{post.title || 'Morceau audio'}</p>
                        {(mediaUrl?.startsWith('data:audio/') ||
                          /\.(mp3|wav|ogg|m4a|aac)(\?|$)/i.test(mediaUrl || '')) && (
                          <audio src={mediaUrl} controls className="w-full" />
                        )}
                      </div>
                    ) : (
                      <img
                        src={
                          mediaUrl ||
                          'https://images.unsplash.com/photo-1470225620780-dba8ba36b745?w=800'
                        }
                        alt={post.title || 'Publication'}
                        className="w-full h-full object-cover"
                      />
                    )}
                  </div>

                  {/* Barre Actions, Likes & Commentaires */}
                  <div className="p-3.5 px-5 flex items-center justify-between bg-slate-50/70 dark:bg-[#10101A]">
                    <div className="flex items-center gap-4">
                      <button
                        type="button"
                        onClick={() => handleToggleLike(post)}
                        className={`flex items-center gap-1.5 text-xs font-bold transition-colors ${
                          (likedStates[post.id] !== undefined ? likedStates[post.id] : Boolean(post.is_liked))
                            ? 'text-rose-500'
                            : 'text-slate-600 dark:text-gray-300 hover:text-rose-400'
                        }`}
                      >
                        <Heart
                          className={`w-4 h-4 ${
                            (likedStates[post.id] !== undefined ? likedStates[post.id] : Boolean(post.is_liked))
                              ? 'fill-rose-500'
                              : ''
                          }`}
                        />
                        <span>{likeCounts[post.id] !== undefined ? likeCounts[post.id] : (post.likes_count || 0)}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          setOpenComments((prev) => ({ ...prev, [post.id]: !prev[post.id] }))
                        }
                        className={`flex items-center gap-1.5 text-xs font-bold transition-colors ${
                          openComments[post.id]
                            ? 'text-amber-500'
                            : 'text-slate-600 dark:text-gray-300 hover:text-white'
                        }`}
                      >
                        <MessageCircle className="w-4 h-4" />
                        <span>
                          Commentaires ({commentCounts[post.id] ?? post.comments_count ?? 0})
                        </span>
                      </button>
                    </div>

                    {!isOwnPost && (
                      <button
                        type="button"
                        onClick={() => openCollabModal(matchedArtist, post)}
                        className="text-xs font-black text-amber-500 hover:text-amber-400 flex items-center gap-1"
                      >
                        <Handshake className="w-3.5 h-3.5" />
                        <span>Contacter pour collab</span>
                      </button>
                    )}
                  </div>

                  {openComments[post.id] && (
                    <PostCommentsSection
                      postId={post.id}
                      postArtistId={post.artist_id}
                      currentUser={currentUser}
                      onCountChange={(cnt) =>
                        setCommentCounts((prev) => ({ ...prev, [post.id]: cnt }))
                      }
                    />
                  )}
                </article>
              );
            })}
            </div>
          )}

          {/* B. BOÎTE DE RÉCEPTION & ENVOIS DE COLLABORATIONS */}
          {collaborations.length > 0 && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 px-1">
                <Handshake className="w-4 h-4 text-emerald-400" />
                <h3 className="text-xs font-black uppercase tracking-wider text-white">
                  Mes Collaborations ({collaborations.length})
                </h3>
                {pendingIncomingCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-amber-400 text-slate-950 text-[10px] font-black">
                    {pendingIncomingCount} en attente
                  </span>
                )}
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Demandes Reçues */}
              <div className="space-y-3">
                <h3 className="text-xs font-black uppercase tracking-wider text-amber-300 px-1">
                  Propositions reçues ({incomingCollabs.length})
                </h3>
                {incomingCollabs.length === 0 ? (
                  <div className="p-5 rounded-2xl bg-white/[0.03] border border-white/10 text-xs text-gray-400">
                    Aucune demande reçue pour le moment.
                  </div>
                ) : (
                  incomingCollabs.map((c) => {
                    const st = STATUS_BADGES[c.status] || STATUS_BADGES.pending;
                    const StIcon = st.icon;
                    const isExpanded = expandedCollabId === c.id;
                    return (
                      <div
                        key={c.id}
                        className="rounded-3xl p-4 bg-[#131320] border border-white/15 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="text-[10px] font-bold text-purple-300 uppercase">
                              {c.collab_type}
                            </span>
                            <h4 className="text-sm font-black text-white">{c.title}</h4>
                            <p className="text-[11px] text-gray-300">
                              De : <strong className="text-white">{c.sender_name}</strong> ({c.sender_category || 'Créateur de Contenu'})
                            </p>
                          </div>
                          <span className={`px-2.5 py-1 rounded-full text-[10px] font-black border flex items-center gap-1 ${st.cls}`}>
                            <StIcon className="w-3 h-3" />
                            <span>{st.label}</span>
                          </span>
                        </div>

                        {c.reference_post_title && (
                          <p className="text-[11px] text-amber-300/90 bg-amber-500/10 border border-amber-400/20 rounded-xl px-2.5 py-1">
                            Sur votre contenu : {c.reference_post_title}
                          </p>
                        )}

                        <p className="text-xs text-gray-200 bg-white/[0.03] p-3 rounded-2xl border border-white/5 leading-relaxed">
                          {c.message}
                        </p>

                        {c.proposed_split && (
                          <p className="text-[11px] text-emerald-300 font-bold">
                            Partage proposé : {c.proposed_split}
                          </p>
                        )}

                        {c.status === 'pending' && (
                          <div className="space-y-2 pt-1">
                            <input
                              type="text"
                              value={responseNotes[c.id] || ''}
                              onChange={(e) =>
                                setResponseNotes((prev) => ({ ...prev, [c.id]: e.target.value }))
                              }
                              placeholder="Message de réponse (optionnel)..."
                              className="w-full bg-[#0B0B14] border border-white/15 rounded-xl px-3 py-2 text-xs text-white placeholder-gray-500"
                            />
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => handleRespond(c.id, 'accepted')}
                                className="flex-1 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs"
                              >
                                Accepter la collab ✅
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRespond(c.id, 'declined')}
                                className="px-4 py-2 rounded-xl bg-white/10 hover:bg-rose-500/25 text-gray-200 hover:text-rose-200 font-bold text-xs"
                              >
                                Décliner
                              </button>
                            </div>
                          </div>
                        )}

                        {/* Fil de discussion */}
                        <div className="pt-2 border-t border-white/10">
                          <button
                            type="button"
                            onClick={() => setExpandedCollabId(isExpanded ? null : c.id)}
                            className="text-[11px] font-bold text-amber-300 hover:underline flex items-center gap-1"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>Discussion ({(c.messages || []).length})</span>
                          </button>

                          {isExpanded && (
                            <div className="mt-2.5 space-y-2">
                              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                                {(c.messages || []).map((m) => (
                                  <div
                                    key={m.id}
                                    className={`p-2 rounded-xl text-xs ${
                                      m.sender_id === currentUser?.id
                                        ? 'bg-amber-500/15 border border-amber-400/30 ml-4'
                                        : 'bg-white/5 border border-white/10 mr-4'
                                    }`}
                                  >
                                    <span className="font-black text-white block text-[10px]">
                                      {m.sender_name}
                                    </span>
                                    <span className="text-gray-200">{m.content}</span>
                                  </div>
                                ))}
                              </div>
                              <form
                                onSubmit={(e) => handleSendDiscussion(e, c.id)}
                                className="flex items-center gap-1.5"
                              >
                                <input
                                  type="text"
                                  value={discussionInputs[c.id] || ''}
                                  onChange={(e) =>
                                    setDiscussionInputs((prev) => ({
                                      ...prev,
                                      [c.id]: e.target.value,
                                    }))
                                  }
                                  placeholder="Écrire au créateur de contenu..."
                                  className="flex-1 bg-[#0B0B14] border border-white/15 rounded-xl px-3 py-1.5 text-xs text-white"
                                />
                                <button
                                  type="submit"
                                  className="px-3 py-1.5 rounded-xl bg-amber-500 text-slate-950 font-black text-xs"
                                >
                                  <Send className="w-3.5 h-3.5" />
                                </button>
                              </form>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>

              {/* Propositions Envoyées */}
              <div className="space-y-3">
                <h3 className="text-xs font-black uppercase tracking-wider text-purple-300 px-1">
                  Propositions envoyées ({outgoingCollabs.length})
                </h3>
                {outgoingCollabs.length === 0 ? (
                  <div className="p-5 rounded-2xl bg-white/[0.03] border border-white/10 text-xs text-gray-400">
                    Vous n&apos;avez pas encore envoyé de proposition.
                  </div>
                ) : (
                  outgoingCollabs.map((c) => {
                    const st = STATUS_BADGES[c.status] || STATUS_BADGES.pending;
                    const StIcon = st.icon;
                    const isExpanded = expandedCollabId === c.id;
                    return (
                      <div
                        key={c.id}
                        className="rounded-3xl p-4 bg-[#131320] border border-white/15 space-y-3"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <span className="text-[10px] font-bold text-amber-300 uppercase">
                              {c.collab_type}
                            </span>
                            <h4 className="text-sm font-black text-white">{c.title}</h4>
                            <p className="text-[11px] text-gray-300">
                              À : <strong className="text-white">{c.recipient_name}</strong> ({c.recipient_category || 'Créateur de Contenu'})
                            </p>
                          </div>
                          <span className={`px-2.5 py-1 rounded-full text-[10px] font-black border flex items-center gap-1 ${st.cls}`}>
                            <StIcon className="w-3 h-3" />
                            <span>{st.label}</span>
                          </span>
                        </div>

                        <p className="text-xs text-gray-200 bg-white/[0.03] p-3 rounded-2xl border border-white/5 leading-relaxed">
                          {c.message}
                        </p>

                        {c.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() => handleRespond(c.id, 'cancelled')}
                            className="text-[11px] font-bold text-gray-400 hover:text-rose-300"
                          >
                            Annuler cette proposition
                          </button>
                        )}

                        <div className="pt-2 border-t border-white/10">
                          <button
                            type="button"
                            onClick={() => setExpandedCollabId(isExpanded ? null : c.id)}
                            className="text-[11px] font-bold text-purple-300 hover:underline flex items-center gap-1"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                            <span>Discussion ({(c.messages || []).length})</span>
                          </button>

                          {isExpanded && (
                            <div className="mt-2.5 space-y-2">
                              <div className="space-y-1.5 max-h-40 overflow-y-auto">
                                {(c.messages || []).map((m) => (
                                  <div
                                    key={m.id}
                                    className={`p-2 rounded-xl text-xs ${
                                      m.sender_id === currentUser?.id
                                        ? 'bg-purple-500/15 border border-purple-400/30 ml-4'
                                        : 'bg-white/5 border border-white/10 mr-4'
                                    }`}
                                  >
                                    <span className="font-black text-white block text-[10px]">
                                      {m.sender_name}
                                    </span>
                                    <span className="text-gray-200">{m.content}</span>
                                  </div>
                                ))}
                              </div>
                              <form
                                onSubmit={(e) => handleSendDiscussion(e, c.id)}
                                className="flex items-center gap-1.5"
                              >
                                <input
                                  type="text"
                                  value={discussionInputs[c.id] || ''}
                                  onChange={(e) =>
                                    setDiscussionInputs((prev) => ({
                                      ...prev,
                                      [c.id]: e.target.value,
                                    }))
                                  }
                                  placeholder="Relancer ou préciser..."
                                  className="flex-1 bg-[#0B0B14] border border-white/15 rounded-xl px-3 py-1.5 text-xs text-white"
                                />
                                <button
                                  type="submit"
                                  className="px-3 py-1.5 rounded-xl bg-purple-600 text-white font-black text-xs"
                                >
                                  <Send className="w-3.5 h-3.5" />
                                </button>
                              </form>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
            </div>
          )}

          {/* C. ANNUAIRE DES CRÉATEURS DE CONTENU CERTIFIÉS */}
          {filteredArtists.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center gap-2 px-1">
                <Users className="w-4 h-4 text-purple-400" />
                <h3 className="text-xs font-black uppercase tracking-wider text-white">
                  Créateurs de Contenu à Collaborer ({filteredArtists.length})
                </h3>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {filteredArtists.map((art) => (
                  <div
                    key={art.id}
                    className="rounded-3xl p-5 bg-[#131320] border border-white/10 shadow-xl flex flex-col justify-between space-y-4"
                  >
                    <div className="flex items-start gap-3.5">
                      <img
                        src={
                          art.avatar_url ||
                          'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=200'
                        }
                        alt={art.stage_name}
                        className="w-14 h-14 rounded-2xl object-cover border border-amber-400/40 flex-shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <h3 className="text-base font-black text-white truncate">{art.stage_name}</h3>
                          <VerifiedBadge artist={art} size="sm" />
                        </div>
                        <p className="text-xs text-amber-300 font-bold">{art.category || 'Créateur CDAR'}</p>
                        <p className="text-[11px] text-gray-400 mt-1 line-clamp-2">
                          {art.bio || 'Créateur certifié de la plateforme CDAR.'}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center justify-between pt-3 border-t border-white/10">
                      <div className="text-[11px] text-gray-300 font-semibold">
                        <span>{art.post_count || 0} pub.</span>
                        <span className="mx-1.5">•</span>
                        <span>{art.followers_count || 0} fan(s)</span>
                      </div>

                      <button
                        type="button"
                        onClick={() => openCollabModal(art)}
                        className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#FF5500] to-[#F59E0B] hover:brightness-110 text-white font-black text-xs flex items-center gap-1.5 shadow-md"
                      >
                        <Handshake className="w-3.5 h-3.5" />
                        <span>Proposer une collab</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 3. MODALE PROPOSER UNE COLLABORATION */}
      {collabTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm animate-in fade-in duration-200"
          onClick={() => setCollabTarget(null)}
        >
          <div
            className="w-full max-w-lg rounded-3xl bg-[#131320] border border-amber-400/30 p-6 shadow-2xl space-y-4 text-white"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-3">
                <img
                  src={
                    collabTarget.artist.avatar_url ||
                    'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150'
                  }
                  alt={collabTarget.artist.stage_name}
                  className="w-12 h-12 rounded-2xl object-cover border border-amber-400/40"
                />
                <div>
                  <span className="text-[10px] font-black uppercase tracking-wider text-amber-400">
                    Nouvelle Proposition de Collaboration
                  </span>
                  <h3 className="text-base font-black text-white flex items-center gap-1.5">
                    <span>{collabTarget.artist.stage_name}</span>
                    <VerifiedBadge artist={collabTarget.artist} size="sm" />
                  </h3>
                  <p className="text-[11px] text-gray-400">
                    {collabTarget.artist.category || 'Créateur de Contenu certifié'}
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setCollabTarget(null)}
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {collabTarget.post && (
              <div className="p-2.5 rounded-2xl bg-amber-500/10 border border-amber-400/25 text-[11px] text-amber-200">
                Inspiré par sa publication : <strong>{collabTarget.post.title || 'Contenu'}</strong>
              </div>
            )}

            {collabError && (
              <div className="p-3 rounded-2xl bg-rose-500/15 border border-rose-400/35 text-xs text-rose-300 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{collabError}</span>
              </div>
            )}

            <form onSubmit={handleSubmitCollab} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-gray-300 mb-1">
                    Type de collaboration
                  </label>
                  <select
                    value={collabType}
                    onChange={(e) => setCollabType(e.target.value)}
                    className="w-full bg-[#0B0B14] border border-white/15 rounded-xl px-3 py-2 text-xs text-white font-bold"
                  >
                    {COLLAB_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-gray-300 mb-1">
                    Partage / Modalités (optionnel)
                  </label>
                  <input
                    type="text"
                    value={collabSplit}
                    onChange={(e) => setCollabSplit(e.target.value)}
                    placeholder="Ex : 50% / 50% ou invit. croisée"
                    className="w-full bg-[#0B0B14] border border-white/15 rounded-xl px-3 py-2 text-xs text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-300 mb-1">
                  Titre du projet *
                </label>
                <input
                  type="text"
                  value={collabTitle}
                  onChange={(e) => setCollabTitle(e.target.value)}
                  placeholder="Ex : Featuring Afro-Rap sur mon prochain EP"
                  required
                  className="w-full bg-[#0B0B14] border border-white/15 rounded-xl px-3.5 py-2.5 text-xs text-white font-bold"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-300 mb-1">
                  Message &amp; Idée artistique *
                </label>
                <textarea
                  rows={4}
                  value={collabMessage}
                  onChange={(e) => setCollabMessage(e.target.value)}
                  placeholder="Présentez votre concept, les disponibilités et ce que vous souhaitez construire ensemble..."
                  required
                  className="w-full bg-[#0B0B14] border border-white/15 rounded-xl px-3.5 py-2.5 text-xs text-white"
                />
              </div>

              <button
                type="submit"
                disabled={collabSubmitting}
                className="w-full py-3 rounded-2xl bg-gradient-to-r from-[#FF5500] to-[#F59E0B] hover:brightness-110 text-white font-black text-xs flex items-center justify-center gap-2 shadow-lg disabled:opacity-50"
              >
                <Handshake className="w-4 h-4" />
                <span>
                  {collabSubmitting
                    ? 'Envoi en cours...'
                    : `Envoyer la proposition à ${collabTarget.artist.stage_name}`}
                </span>
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
