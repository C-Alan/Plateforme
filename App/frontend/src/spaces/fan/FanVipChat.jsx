import React, { useState, useEffect, useRef } from 'react';
import {
  MessageSquare, MessageCircle, Users, Lock, Sparkles, Send, Mic,
  Play, Pause, ShieldCheck, AlertCircle, Volume2, UserCheck, Heart,
  Smile, Gift, Pin, Radio, Check, ChevronRight, Flame, Hash, Star,
  Shield, Trash2, AlertTriangle, Ban
} from 'lucide-react';
import {
  apiCheckMessagingEligibility, apiGetConversations,
  apiGetConversationMessages, apiSendDirectMessage, apiSendTip,
  apiGetArtists, apiGetCommunities, apiJoinCommunity,
  apiGetCommunityMessages, apiSendCommunityMessage,
  apiDeleteCommunityMessage, apiModerateCommunityMember
} from '../../api';
import { useVoiceRecorder } from '../shared/useVoiceRecorder';
import VerifiedBadge from '../shared/VerifiedBadge';

export default function FanVipChat({
  currentFan,
  onOpenSubscriptionModal,
  defaultArtistId,
  initialChatMode = 'artists',
  initialCommunityId = null,
}) {
  // Onglet principal : 'artists' (Échanges Privés VIP 1-à-1) ou 'communities' (Communautés de Créateurs de Contenu)
  const [chatMode, setChatMode] = useState(initialChatMode || 'artists');

  // ==========================================
  // ÉTAT POUR LA MESSAGERIE PRIVÉE (1-À-1)
  // ==========================================
  const [artistsList, setArtistsList] = useState([]);

  const [selectedArtistId, setSelectedArtistId] = useState(defaultArtistId || '');
  const [eligibility, setEligibility] = useState(null);
  const [conversation, setConversation] = useState(null);
  const [messages, setMessages] = useState([]);
  const [textInput, setTextInput] = useState('');
  const [loadingDirect, setLoadingDirect] = useState(false);

  // Enregistreur de note vocale réel (MediaRecorder)
  const {
    isRecording: isRecordingVoice,
    duration: recordDuration,
    playingId: playingAudioId,
    startRecording: startVoiceRecording,
    cancelRecording: cancelVoiceRecording,
    stopAndGetAudioDataUrl,
    togglePlayback: toggleVoicePlayback,
  } = useVoiceRecorder();

  // ==========================================
  // ÉTAT POUR LES COMMUNAUTÉS DE CRÉATEURS DE CONTENU
  // ==========================================
  const [communities, setCommunities] = useState([]);

  const [selectedCommunityId, setSelectedCommunityId] = useState(initialCommunityId || '');

  useEffect(() => {
    if (initialChatMode) {
      setChatMode(initialChatMode);
    }
    if (initialCommunityId) {
      setChatMode('communities');
      setSelectedCommunityId(initialCommunityId);
    }
  }, [initialChatMode, initialCommunityId]);
  const [communityTextInput, setCommunityTextInput] = useState('');
  const [showCommModDrawer, setShowCommModDrawer] = useState(false);
  const [tipSuccess, setTipSuccess] = useState(null);

  const messagesEndRef = useRef(null);
  const communityEndRef = useRef(null);

  // Charger les vrais créateurs de contenu vérifiés et les communautés actives depuis le backend
  const refreshCommunities = async (keepSelection = true) => {
    try {
      const comms = await apiGetCommunities();
      if (Array.isArray(comms) && comms.length > 0) {
        const mappedComms = comms.map((c) => {
          const pinnedAnn = c.announcements?.[0];
          const persistedMsgs = Array.isArray(c.messages) ? c.messages : [];
          const annFallback = (c.announcements || []).map((a) => ({
            id: `ann_${a.id}`,
            user_name: c.artist_name || 'Créateur de Contenu',
            user_role: 'artist',
            badge: `${c.badge_icon || '👑'} Annonce Officielle`,
            content: `${a.title} — ${a.content}`,
            time: new Date(a.created_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })
          }));
          const finalMessages =
            persistedMsgs.length > 0
              ? persistedMsgs
              : annFallback.length > 0
                ? annFallback
                : [{
                    id: `welcome_${c.id}`,
                    user_name: c.artist_name,
                    user_role: 'artist',
                    badge: `${c.badge_icon || '👑'} Créateur de Contenu`,
                    content: c.welcome_message || `Bienvenue dans ${c.name} !`,
                    time: "Aujourd'hui"
                  }];
          return {
            id: c.id,
            artist_id: c.artist_id,
            artist_name: c.artist_name,
            name: c.name,
            description: c.description,
            avatar_url: c.artist_avatar || 'https://images.unsplash.com/photo-1516450360452-9312f5e86fc7?w=200',
            member_count: c.members_count || 1,
            online_count: Math.max(1, c.members_count || 1),
            is_member: c.is_member,
            is_moderator: Boolean(c.is_moderator),
            is_owner: Boolean(c.is_owner),
            my_role: c.my_role,
            my_status: c.my_status,
            members: c.members || [],
            pinned_message: pinnedAnn ? {
              author: c.artist_name,
              text: `${pinnedAnn.title} : ${pinnedAnn.content}`,
              time: new Date(pinnedAnn.created_at).toLocaleDateString('fr-FR')
            } : null,
            messages: finalMessages
          };
        });
        setCommunities(mappedComms);
        if (!keepSelection) {
          setSelectedCommunityId((prev) =>
            prev && mappedComms.some((x) => x.id === prev) ? prev : mappedComms[0].id
          );
        } else {
          setSelectedCommunityId((prev) => mappedComms.some((x) => x.id === prev) ? prev : mappedComms[0].id);
        }
      }
    } catch {
      // Ignore
    }
  };

  useEffect(() => {
    apiGetArtists().then((arts) => {
      if (Array.isArray(arts) && arts.length > 0) {
        const mapped = arts.map((a) => ({
          id: a.id,
          stage_name: a.stage_name,
          category: a.category || 'Musique',
          avatar_url: a.avatar_url || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150',
          is_online: true,
          has_vip: false
        }));
        setArtistsList(mapped);
        if (!defaultArtistId) {
          setSelectedArtistId((prev) => mapped.some((m) => m.id === prev) ? prev : mapped[0].id);
        }
      }
    }).catch(() => {});

    refreshCommunities(false);
  }, [defaultArtistId]);

  // Charger les données de la messagerie 1-à-1
  const checkDirectEligibility = async (aId) => {
    if (!aId) {
      setEligibility(null);
      setConversation(null);
      setMessages([]);
      setLoadingDirect(false);
      return;
    }
    setLoadingDirect(true);
    try {
      const elig = await apiCheckMessagingEligibility(aId).catch(() => ({ can_message: false, tier: 'none' }));
      setEligibility(elig);

      if (elig.can_message) {
        const convos = await apiGetConversations().catch(() => []);
        const existing = convos.find(c => c.artist_id === aId);
        if (existing) {
          setConversation(existing);
          const msgs = await apiGetConversationMessages(existing.id).catch(() => []);
          setMessages(msgs);
        } else {
          setConversation(null);
          setMessages([]);
        }
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoadingDirect(false);
    }
  };

  useEffect(() => {
    if (chatMode === 'artists') {
      checkDirectEligibility(selectedArtistId);
    }
  }, [selectedArtistId, chatMode]);

  // Polling des messages privés
  useEffect(() => {
    if (chatMode !== 'artists' || !conversation?.id) return;

    const interval = setInterval(async () => {
      try {
        const msgs = await apiGetConversationMessages(conversation.id);
        setMessages(msgs);
      } catch (err) {
        console.error(err);
      }
    }, 4500);

    return () => clearInterval(interval);
  }, [conversation?.id, chatMode]);

  // Envoi d'un message privé
  const handleSendDirectMessage = async (e) => {
    e.preventDefault();
    if (!textInput.trim()) return;

    const content = textInput.trim();
    setTextInput('');

    try {
      const sent = await apiSendDirectMessage(selectedArtistId, {
        content: content,
        message_type: 'text'
      });
      setMessages(prev => [...prev, sent]);
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    } catch (err) {
      alert(err.message || "Erreur lors de l'envoi du message");
    }
  };

  // Envoi d'une note vocale réelle enregistrée au micro
  const handleSendVoiceNote = async () => {
    const { dataUrl, durationSeconds } = await stopAndGetAudioDataUrl();
    if (!dataUrl) {
      alert("Aucun son capturé ou fichier audio trop volumineux.");
      return;
    }

    try {
      const sent = await apiSendDirectMessage(selectedArtistId, {
        content: `Note vocale (${durationSeconds}s)`,
        message_type: 'voice_note',
        media_url: dataUrl,
        duration_seconds: durationSeconds
      });
      setMessages(prev => [...prev, sent]);
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    } catch (err) {
      alert(err.message || "Erreur lors de l'envoi de la note vocale");
    }
  };

  // Polling des messages communautaires réels
  useEffect(() => {
    if (chatMode !== 'communities' || !selectedCommunityId) return;
    const interval = setInterval(async () => {
      try {
        const msgs = await apiGetCommunityMessages(selectedCommunityId);
        if (Array.isArray(msgs) && msgs.length > 0) {
          setCommunities((prev) =>
            prev.map((c) => (c.id === selectedCommunityId ? { ...c, messages: msgs } : c))
          );
        }
      } catch {
        // Ignore
      }
    }, 4500);
    return () => clearInterval(interval);
  }, [chatMode, selectedCommunityId]);

  // Envoi d'un message dans la communauté de créateur de contenu (persisté backend)
  const handleSendCommunityMessage = async (e) => {
    e.preventDefault();
    if (!communityTextInput.trim() || !selectedCommunityId) return;
    const content = communityTextInput.trim();
    setCommunityTextInput('');
    try {
      const sent = await apiSendCommunityMessage(selectedCommunityId, content);
      setCommunities(prev => prev.map(c => {
        if (c.id === selectedCommunityId) {
          const existingNonDefault = (c.messages || []).filter((m) => !String(m.id).startsWith('welcome_') && !String(m.id).startsWith('ann_'));
          return {
            ...c,
            messages: [...existingNonDefault, sent]
          };
        }
        return c;
      }));
      setTimeout(() => {
        communityEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 50);
    } catch (err) {
      setCommunityTextInput(content);
      alert(err.message || "Impossible d'envoyer le message");
    }
  };

  const handleDeleteCommunityMessage = async (messageId) => {
    if (!selectedCommunityId || !messageId) return;
    try {
      await apiDeleteCommunityMessage(selectedCommunityId, messageId);
      setCommunities((prev) =>
        prev.map((c) =>
          c.id === selectedCommunityId
            ? {
                ...c,
                messages: c.messages.map((m) =>
                  m.id === messageId
                    ? { ...m, is_deleted: true, content: '[Message supprimé par un modérateur]' }
                    : m
                ),
              }
            : c
        )
      );
    } catch (err) {
      alert(err.message);
    }
  };

  const handleModerateCommMember = async (memberId, payload) => {
    if (!selectedCommunityId || !memberId) return;
    try {
      await apiModerateCommunityMember(selectedCommunityId, memberId, payload);
      await refreshCommunities(true);
      setTipSuccess('🛡️ Action de modération appliquée.');
      setTimeout(() => setTipSuccess(null), 3000);
    } catch (err) {
      alert(err.message);
    }
  };

  // Réaction emoji rapide dans la communauté
  const handleSendReaction = (emoji) => {
    setCommunityTextInput(prev => `${prev} ${emoji} `.trim());
  };

  // Pourboire direct dans la communauté
  const handleCommunityTip = async (artistId) => {
    if (!artistId) return;
    try {
      await apiSendTip({
        artist_id: artistId,
        amount_cfa: 1000,
        payment_method: 'orange_money'
      });
      setTipSuccess("✨ Pourboire de 1 000 F CFA envoyé avec succès au créateur de contenu !");
      setTimeout(() => setTipSuccess(null), 3500);
    } catch (err) {
      alert(err.message || "Erreur lors de l'envoi du pourboire");
    }
  };

  const currentSelectedArtist = artistsList.find(a => a.id === selectedArtistId) || artistsList[0];
  const currentCommunity = communities.find(c => c.id === selectedCommunityId) || communities[0];

  return (
    <div className="max-w-3xl mx-auto space-y-4 pb-20 animate-in fade-in duration-300">

      {/* Toast Notification Pourboire */}
      {tipSuccess && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 bg-gradient-to-r from-emerald-600 via-teal-500 to-emerald-600 text-white text-xs font-black px-5 py-3 rounded-full shadow-2xl flex items-center gap-2.5 animate-bounce border border-emerald-400/40">
          <Sparkles className="w-4 h-4 text-amber-300" />
          <span>{tipSuccess}</span>
        </div>
      )}

      {/* 1. SÉLECTEUR DE MODE DU CHAT (MES CRÉATEURS DE CONTENU vs COMMUNAUTÉS) */}
      <div className="glass-panel p-2 rounded-3xl border border-slate-200 dark:border-white/10 shadow-lg dark:shadow-xl flex gap-1.5 bg-white/90 dark:bg-[#0E0E18]/80 transition-colors">
        <button
          onClick={() => setChatMode('artists')}
          className={`flex-1 py-2.5 px-3 rounded-2xl text-xs font-black flex items-center justify-center gap-2 transition-all ${chatMode === 'artists'
            ? 'bg-gradient-to-r from-purple-600 via-indigo-600 to-purple-600 text-white shadow-glow-purple'
            : 'text-slate-600 dark:text-gray-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5'
            }`}
        >
          <MessageCircle className="w-4 h-4 text-purple-400 dark:text-purple-300" />
          <span>Mes Créateurs de Contenu (Privé VIP)</span>
        </button>

        <button
          onClick={() => setChatMode('communities')}
          className={`flex-1 py-2.5 px-3 rounded-2xl text-xs font-black flex items-center justify-center gap-2 transition-all ${chatMode === 'communities'
            ? 'bg-gradient-to-r from-[#FF5500] to-[#FF8C00] text-white shadow-glow-orange'
            : 'text-slate-600 dark:text-gray-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-white/5'
            }`}
        >
          <Users className="w-4 h-4 text-orange-400 dark:text-orange-300" />
          <span>Communautés de Créateurs de Contenu</span>
        </button>
      </div>

      {/* ========================================================================= */}
      {/* SECTION 1 : ÉCHANGES DIRECTS PRIVÉS AVEC LES CRÉATEURS DE CONTENU (VIP 1-À-1)         */}
      {/* ========================================================================= */}
      {chatMode === 'artists' && (
        <div className="space-y-4">

          {/* Barre de sélection rapide du créateur de contenu */}
          <div className="glass-panel p-3 rounded-2xl border border-slate-200 dark:border-white/10 overflow-x-auto no-scrollbar flex items-center gap-2.5 transition-colors">
            <span className="text-[10px] font-bold text-slate-500 dark:text-gray-400 uppercase font-mono px-1 flex-shrink-0">
              Créateurs de Contenu :
            </span>

            {artistsList.map((art) => {
              const isSelected = art.id === selectedArtistId;

              return (
                <button
                  key={art.id}
                  onClick={() => setSelectedArtistId(art.id)}
                  className={`flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs font-bold transition-all flex-shrink-0 ${isSelected
                    ? 'bg-purple-600 text-white shadow-glow-purple'
                    : 'bg-slate-100 dark:bg-white/5 text-slate-700 dark:text-gray-300 hover:bg-slate-200 dark:hover:bg-white/10 hover:text-slate-900 dark:hover:text-white border border-slate-200 dark:border-white/5'
                    }`}
                >
                  <div className="relative w-6 h-6 rounded-full overflow-hidden border border-white/20">
                    <img src={art.avatar_url} alt="" className="w-full h-full object-cover" />
                    {art.is_online && (
                      <span className="absolute bottom-0 right-0 w-1.5 h-1.5 rounded-full bg-emerald-400 border border-black"></span>
                    )}
                  </div>
                  <span>{art.stage_name}</span>
                  <VerifiedBadge artist={art} size="xs" />
                </button>
              );
            })}
          </div>

          {/* Corps de la discussion Privée VIP */}
          {artistsList.length === 0 || !currentSelectedArtist ? (
            <div className="rounded-3xl p-10 bg-[#14141E] border border-white/10 text-center space-y-2 text-xs text-gray-400">
              <MessageSquare className="w-8 h-8 mx-auto text-purple-400/50" />
              <p className="font-bold text-gray-200">Aucun créateur de contenu vérifié disponible pour le moment.</p>
              <p>Dès qu'un créateur de contenu est validé par l'administration, vous pourrez échanger avec lui ici.</p>
            </div>
          ) : loadingDirect ? (
            <div className="h-[520px] rounded-3xl bg-[#14141E] border border-white/10 flex flex-col items-center justify-center text-gray-400 text-xs">
              <div className="w-8 h-8 border-2 border-purple-500 border-t-transparent rounded-full animate-spin mb-3"></div>
              <span>Vérification des privilèges de messagerie...</span>
            </div>
          ) : !eligibility?.can_message ? (
            /* Cas où le fan n'est pas encore abonné VIP pour ce créateur de contenu */
            <div className="relative overflow-hidden rounded-3xl p-8 bg-gradient-to-br from-[#1A1429] via-[#14121F] to-[#0D0B14] border border-purple-500/30 shadow-2xl text-center space-y-5">
              <div className="absolute top-0 right-0 w-80 h-40 bg-purple-600/15 blur-3xl pointer-events-none"></div>

              <div className="w-16 h-16 rounded-2xl bg-purple-500/15 border border-purple-500/30 text-purple-300 mx-auto flex items-center justify-center shadow-glow-purple">
                <Lock className="w-8 h-8" />
              </div>

              <div className="space-y-2 max-w-lg mx-auto">
                <span className="text-[10px] font-black uppercase tracking-wider px-3 py-1 rounded-full bg-purple-500/20 text-purple-300 border border-purple-500/30">
                  💎 Privilège Abonné VIP • {currentSelectedArtist.stage_name}
                </span>
                <h2 className="text-xl sm:text-2xl font-black text-white">
                  Messagerie Privée & Notes Vocales
                </h2>
                <p className="text-xs text-gray-300 leading-relaxed">
                  L'échange direct en privé avec <strong className="text-white">{currentSelectedArtist.stage_name}</strong> est réservé aux abonnés VIP et Super Fan. Envoyez vos questions, échangez des notes vocales et recevez des dédicaces exclusives.
                </p>
              </div>

              {/* Avantages VIP */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-left pt-2">
                <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 space-y-1">
                  <Mic className="w-4 h-4 text-purple-400" />
                  <h4 className="text-xs font-bold text-white">Notes Vocales 1-à-1</h4>
                  <p className="text-[10px] text-gray-400">Échangez des mémos vocaux authentiques.</p>
                </div>

                <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 space-y-1">
                  <Sparkles className="w-4 h-4 text-amber-400" />
                  <h4 className="text-xs font-bold text-white">Réponses Prioritaires</h4>
                  <p className="text-[10px] text-gray-400">Vos messages arrivent en tête de file.</p>
                </div>

                <div className="p-3.5 rounded-2xl bg-white/5 border border-white/10 space-y-1">
                  <ShieldCheck className="w-4 h-4 text-emerald-400" />
                  <h4 className="text-xs font-bold text-white">Canal Chiffré</h4>
                  <p className="text-[10px] text-gray-400">Intimité et respect total de la vie privée.</p>
                </div>
              </div>

              <button
                onClick={() => onOpenSubscriptionModal && onOpenSubscriptionModal(currentSelectedArtist?.id)}
                className="w-full sm:w-auto px-8 py-3.5 rounded-2xl bg-gradient-to-r from-purple-600 via-pink-600 to-amber-500 text-white font-black text-xs shadow-glow-purple hover:scale-105 transition-transform"
              >
                Rejoindre le Cercle VIP de {currentSelectedArtist.stage_name}
              </button>
            </div>
          ) : (
            /* Cas où le fan a accès à la messagerie VIP */
            <div className="bg-[#14141E] rounded-3xl border border-purple-500/30 flex flex-col h-[560px] shadow-2xl overflow-hidden">

              {/* Header Conversation */}
              <div className="p-4 border-b border-white/10 bg-gradient-to-r from-purple-900/30 to-[#12121E] flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <div className="relative">
                    <img
                      src={currentSelectedArtist.avatar_url}
                      alt={currentSelectedArtist.stage_name}
                      className="w-10 h-10 rounded-full object-cover border border-purple-500/40"
                    />
                    <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 border border-black"></span>
                  </div>

                  <div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <h3 className="text-sm font-black text-white">{currentSelectedArtist.stage_name}</h3>
                      <VerifiedBadge artist={currentSelectedArtist} size="sm" />
                      <VerifiedBadge artist={currentSelectedArtist} variant="chip" size="xs" />
                    </div>
                    <p className="text-[10px] text-purple-300 font-bold flex items-center gap-1">
                      <span>Canal VIP Actif</span>
                      <span>•</span>
                      <span className="text-emerald-400">En ligne</span>
                    </p>
                  </div>
                </div>

                <span className="px-3 py-1 rounded-full text-[10px] font-black bg-gradient-to-r from-purple-500/20 to-pink-500/20 border border-purple-500/40 text-purple-300 uppercase">
                  💎 {eligibility.tier}
                </span>
              </div>

              {/* Fil des messages 1-à-1 */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {messages.length === 0 ? (
                  <div className="text-center text-gray-500 text-xs py-16 space-y-2">
                    <MessageSquare className="w-8 h-8 mx-auto text-purple-400/50" />
                    <p className="font-bold text-gray-300">Votre salon privé avec {currentSelectedArtist.stage_name}</p>
                    <p className="text-[11px] text-gray-500">Envoyez votre premier message ou une note vocale au créateur de contenu.</p>
                  </div>
                ) : (
                  messages.map((msg) => {
                    const isMe = msg.sender_id === currentFan?.id;

                    return (
                      <div
                        key={msg.id}
                        className={`flex flex-col ${isMe ? 'items-end' : 'items-start'} space-y-1`}
                      >
                        <div
                          className={`max-w-[78%] p-3 rounded-2xl text-xs space-y-1.5 ${isMe
                            ? 'bg-gradient-to-r from-purple-600 to-indigo-600 text-white rounded-br-none shadow-glow-purple'
                            : 'bg-[#1E1E2C] text-gray-100 rounded-bl-none border border-white/10'
                            }`}
                        >
                          {!isMe && (
                            <span className="text-[10px] font-black text-purple-300 uppercase tracking-wider block">
                              {currentSelectedArtist.stage_name} (Créateur de Contenu)
                            </span>
                          )}

                          {(msg.message_type === 'voice_note' || msg.is_voice_note) ? (
                            <div className="flex items-center gap-3 py-1">
                              <button
                                onClick={() => toggleVoicePlayback(msg.id, msg.media_url)}
                                className="w-8 h-8 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center transition-transform active:scale-95 flex-shrink-0"
                              >
                                {playingAudioId === msg.id ? (
                                  <Pause className="w-3.5 h-3.5 fill-white text-white" />
                                ) : (
                                  <Play className="w-3.5 h-3.5 fill-white text-white translate-x-0.5" />
                                )}
                              </button>

                              <div className="flex-1 space-y-1">
                                <div className="flex items-center gap-1 h-3">
                                  <span className={`w-1 bg-white/80 rounded-full h-full ${playingAudioId === msg.id ? 'animate-pulse' : ''}`}></span>
                                  <span className="w-1 bg-white/60 rounded-full h-2/3"></span>
                                  <span className="w-1 bg-white/90 rounded-full h-5/6"></span>
                                  <span className="w-1 bg-white/50 rounded-full h-1/2"></span>
                                  <span className="w-1 bg-white/70 rounded-full h-3/4"></span>
                                </div>
                                <span className="text-[9px] opacity-80 font-mono">
                                  {msg.content || 'Note vocale'}
                                </span>
                              </div>
                            </div>
                          ) : (
                            <p className="leading-relaxed whitespace-pre-wrap">{msg.content}</p>
                          )}

                          <div className={`text-[9px] text-right ${isMe ? 'text-purple-200' : 'text-gray-400'}`}>
                            {new Date(msg.created_at || Date.now()).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Barre de saisie & enregistreur vocal */}
              <div className="p-3 border-t border-white/10 bg-black/40">
                {isRecordingVoice ? (
                  <div className="flex items-center justify-between p-2 rounded-xl bg-rose-500/20 border border-rose-500/40 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-ping"></span>
                      <span className="font-mono font-black text-rose-300">
                        Enregistrement... 00:{recordDuration.toString().padStart(2, '0')}
                      </span>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={cancelVoiceRecording}
                        className="px-2.5 py-1 text-[11px] text-gray-400 hover:text-white"
                      >
                        Annuler
                      </button>
                      <button
                        type="button"
                        onClick={handleSendVoiceNote}
                        className="px-3 py-1 rounded-lg bg-rose-600 text-white font-bold text-xs shadow-md"
                      >
                        Envoyer
                      </button>
                    </div>
                  </div>
                ) : (
                  <form onSubmit={handleSendDirectMessage} className="flex items-center gap-2">
                    <input
                      type="text"
                      placeholder={`Écrivez à ${currentSelectedArtist.stage_name}...`}
                      value={textInput}
                      onChange={(e) => setTextInput(e.target.value)}
                      className="flex-1 bg-white/5 border border-white/10 rounded-xl px-3.5 py-2.5 text-white text-xs placeholder-gray-500 focus:outline-none focus:border-purple-500"
                    />

                    <button
                      type="button"
                      onClick={startVoiceRecording}
                      className="p-2.5 rounded-xl bg-white/5 border border-white/10 text-gray-300 hover:text-purple-300 transition-all"
                      title="Enregistrer une note vocale"
                    >
                      <Mic className="w-4 h-4" />
                    </button>

                    <button
                      type="submit"
                      disabled={!textInput.trim()}
                      className="p-2.5 rounded-xl bg-gradient-to-r from-purple-600 to-indigo-600 text-white font-black text-xs hover:brightness-110 disabled:opacity-50"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  </form>
                )}
              </div>

            </div>
          )}

        </div>
      )}

      {/* ========================================================================= */}
      {/* SECTION 2 : COMMUNAUTÉS DE CRÉATEURS DE CONTENU (SALONS DE GROUPES PUBLICS & VIP)      */}
      {/* ========================================================================= */}
      {chatMode === 'communities' && (
        <div className="space-y-4">
          {communities.length === 0 || !currentCommunity ? (
            <div className="rounded-3xl p-10 bg-[#12121E] border border-white/10 text-center space-y-2 text-xs text-gray-400">
              <Users className="w-8 h-8 mx-auto text-orange-400/50" />
              <p className="font-bold text-gray-200">Aucune communauté de créateur de contenu active pour le moment.</p>
              <p>Les fan clubs créés par les créateurs de contenu vérifiés apparaîtront ici.</p>
            </div>
          ) : (
            <>
          {/* Liste des communautés de créateurs de contenu accessibles */}
          <div className="flex gap-2 overflow-x-auto no-scrollbar pb-1">
            {communities.map((comm) => {
              const isSelected = comm.id === selectedCommunityId;

              return (
                <button
                  key={comm.id}
                  onClick={() => setSelectedCommunityId(comm.id)}
                  className={`flex items-center gap-2.5 px-3.5 py-2 rounded-2xl text-xs font-bold transition-all flex-shrink-0 border ${isSelected
                    ? 'bg-gradient-to-r from-orange-500/20 to-amber-500/20 border-orange-500/60 text-white shadow-glow-orange'
                    : 'bg-[#12121E] border-white/10 text-gray-300 hover:border-white/20'
                    }`}
                >
                  <div className="w-7 h-7 rounded-xl overflow-hidden border border-white/20 flex-shrink-0">
                    <img src={comm.avatar_url} alt="" className="w-full h-full object-cover" />
                  </div>
                  <div className="text-left">
                    <div className="flex items-center gap-1">
                      <span className="truncate max-w-[140px] font-black">{comm.name}</span>
                    </div>
                    <span className="text-[10px] text-amber-400/90 font-mono">
                      {comm.online_count} en ligne
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Fenêtre de discussion du salon communautaire */}
          <div className="bg-[#12121E] rounded-3xl border border-white/10 flex flex-col h-[580px] shadow-2xl overflow-hidden">

            {/* Header Communauté */}
            <div className="p-4 border-b border-white/10 bg-gradient-to-r from-orange-950/30 via-[#161625] to-[#12121E] flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-2xl overflow-hidden border border-orange-500/40 shadow-md">
                  <img src={currentCommunity.avatar_url} alt="" className="w-full h-full object-cover" />
                </div>
                <div>
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <h3 className="text-sm font-black text-white">{currentCommunity.name}</h3>
                    <VerifiedBadge verified={Boolean(currentCommunity.artist_verified)} variant="chip" size="xs" />
                    {currentCommunity.is_moderator && (
                      <span className="px-2 py-0.5 rounded-full text-[9px] font-black bg-purple-600/40 text-purple-200 border border-purple-400/50 flex items-center gap-1">
                        <Shield className="w-2.5 h-2.5" /> Modérateur
                      </span>
                    )}
                  </div>
                  <p className="text-[10px] text-gray-400 flex items-center gap-1">
                    <span>{currentCommunity.member_count} membres</span>
                    <span>•</span>
                    <span className="text-emerald-400 font-bold flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
                      {currentCommunity.online_count} en direct
                    </span>
                  </p>
                </div>
              </div>

              {/* Boutons Modération, Rejoindre & Pourboire Créateur de Contenu */}
              <div className="flex items-center gap-2">
                {(currentCommunity.is_moderator || currentCommunity.is_owner) && (
                  <button
                    type="button"
                    onClick={() => setShowCommModDrawer((prev) => !prev)}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-black flex items-center gap-1 transition-all ${
                      showCommModDrawer
                        ? 'bg-purple-600 text-white border-purple-400'
                        : 'bg-purple-500/15 hover:bg-purple-500/25 text-purple-200 border-purple-500/35'
                    }`}
                  >
                    <Shield className="w-3.5 h-3.5" />
                    <span>Modérer ({currentCommunity.members?.length || 0})</span>
                  </button>
                )}
                {currentCommunity.id && !String(currentCommunity.id).startsWith('comm_') && !currentCommunity.is_member && (
                  <button
                    onClick={async () => {
                      try {
                        await apiJoinCommunity(currentCommunity.id);
                        setCommunities(prev => prev.map(c => c.id === currentCommunity.id ? { ...c, is_member: true, member_count: (c.member_count || 0) + 1 } : c));
                        setTipSuccess("✨ Vous avez rejoint la communauté !");
                        setTimeout(() => setTipSuccess(null), 3000);
                      } catch (err) {
                        alert(err.message);
                      }
                    }}
                    className="px-3 py-1.5 rounded-xl bg-emerald-500/20 hover:bg-emerald-500/30 text-emerald-300 border border-emerald-500/40 text-xs font-bold transition-colors"
                  >
                    + Rejoindre
                  </button>
                )}
                {currentCommunity.artist_id && (
                  <button
                    onClick={() => handleCommunityTip(currentCommunity.artist_id)}
                    className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-amber-500/15 to-orange-500/15 hover:from-amber-500/25 hover:to-orange-500/25 text-amber-300 border border-amber-500/30 text-xs font-bold flex items-center gap-1 shadow-sm active:scale-95 transition-transform"
                  >
                    <Gift className="w-3.5 h-3.5 text-amber-400" />
                    <span className="hidden sm:inline">Pourboire</span>
                  </button>
                )}
              </div>
            </div>

            {/* Tiroir Modération des Membres (Visible uniquement pour Modérateur / Créateur de Contenu) */}
            {showCommModDrawer && (currentCommunity.is_moderator || currentCommunity.is_owner) && (
              <div className="p-3.5 bg-[#0D0D18] border-b border-purple-500/30 max-h-52 overflow-y-auto space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-black text-purple-200 flex items-center gap-1.5">
                    <Shield className="w-3.5 h-3.5 text-purple-400" />
                    Modération des membres de {currentCommunity.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => setShowCommModDrawer(false)}
                    className="text-gray-400 hover:text-white text-xs font-bold"
                  >
                    Fermer
                  </button>
                </div>

                {(currentCommunity.members || []).filter((m) => m.user_id !== currentCommunity.artist_id).length === 0 ? (
                  <p className="text-[11px] text-gray-500">Aucun autre membre à modérer.</p>
                ) : (
                  <div className="space-y-1.5">
                    {(currentCommunity.members || [])
                      .filter((m) => m.user_id !== currentCommunity.artist_id)
                      .map((m) => {
                        const isOtherMod = m.role === 'moderator';
                        return (
                          <div
                            key={m.member_id}
                            className="px-3 py-2 rounded-xl bg-white/5 border border-white/10 flex items-center justify-between gap-2"
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="font-bold text-white truncate">{m.name}</span>
                              {isOtherMod && (
                                <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-purple-500/30 text-purple-200 font-bold">
                                  🛡️ Mod
                                </span>
                              )}
                              {m.status === 'warned' && (
                                <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 font-bold">
                                  ⚠️ ({m.warning_count})
                                </span>
                              )}
                              {m.status === 'suspended' && (
                                <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-rose-500/20 text-rose-300 font-bold">
                                  🚫 Suspendu
                                </span>
                              )}
                            </div>

                            {(!isOtherMod || currentCommunity.is_owner) && (
                              <div className="flex items-center gap-1 flex-shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleModerateCommMember(m.member_id, { add_warning: true })}
                                  className="p-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/30 text-amber-300"
                                  title="Avertir ce membre"
                                >
                                  <AlertTriangle className="w-3 h-3" />
                                </button>
                                {m.status === 'suspended' ? (
                                  <button
                                    type="button"
                                    onClick={() => handleModerateCommMember(m.member_id, { status: 'active' })}
                                    className="px-2 py-1 rounded-lg bg-emerald-500/20 text-emerald-300 text-[10px] font-bold"
                                  >
                                    Réintégrer
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => handleModerateCommMember(m.member_id, { status: 'suspended' })}
                                    className="p-1.5 rounded-lg bg-rose-500/15 hover:bg-rose-500/30 text-rose-300"
                                    title="Suspendre de la communauté"
                                  >
                                    <Ban className="w-3 h-3" />
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                  </div>
                )}
              </div>
            )}

            {/* Bannière Message Épinglé du créateur de contenu */}
            {currentCommunity.pinned_message && (
              <div className="px-4 py-2 bg-gradient-to-r from-amber-500/10 via-orange-500/10 to-transparent border-b border-amber-500/20 flex items-start gap-2.5 text-xs">
                <Pin className="w-3.5 h-3.5 text-amber-400 mt-0.5 flex-shrink-0" />
                <div className="min-w-0 flex-1">
                  <span className="font-bold text-amber-300 text-[11px] font-mono block">
                    {currentCommunity.pinned_message.author} • {currentCommunity.pinned_message.time}
                  </span>
                  <p className="text-[11px] text-gray-200 line-clamp-2">
                    {currentCommunity.pinned_message.text}
                  </p>
                </div>
              </div>
            )}

            {/* Fil des messages de la communauté */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3.5">
              {currentCommunity.messages.map((cmsg) => {
                const isArtist = cmsg.user_role === 'artist';
                const isModMsg = cmsg.user_role === 'moderator';
                const isMe =
                  (cmsg.user_id && cmsg.user_id === currentFan?.id) ||
                  cmsg.user_name === currentFan?.display_name;
                const canDeleteThisMsg =
                  (currentCommunity.is_moderator || currentCommunity.is_owner) &&
                  !isArtist &&
                  !cmsg.is_deleted &&
                  !String(cmsg.id).startsWith('welcome_') &&
                  !String(cmsg.id).startsWith('ann_');

                return (
                  <div
                    key={cmsg.id}
                    className={`p-3 rounded-2xl space-y-1 ${isArtist
                      ? 'bg-gradient-to-r from-amber-950/40 via-orange-950/30 to-[#1A1A2A] border border-amber-500/40 shadow-lg'
                      : isModMsg
                        ? 'bg-purple-500/15 border border-purple-500/35'
                        : isMe
                          ? 'bg-orange-500/15 border border-orange-500/30 ml-8'
                          : 'bg-white/5 border border-white/5'
                      }`}
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <div className="flex items-center gap-1.5">
                        <span className={`font-black ${isArtist ? 'text-amber-300' : isModMsg ? 'text-purple-200' : 'text-white'}`}>
                          {cmsg.user_name}
                        </span>
                        <span className={`text-[9px] px-2 py-0.5 rounded-full font-bold font-mono ${isArtist
                          ? 'bg-amber-400 text-slate-950 font-black'
                          : isModMsg
                            ? 'bg-purple-600/50 text-purple-200 border border-purple-400/50 font-black'
                            : cmsg.user_role === 'super_fan'
                              ? 'bg-pink-500/20 text-pink-300 border border-pink-500/30'
                              : 'bg-purple-500/20 text-purple-300 border border-purple-500/30'
                          }`}>
                          {cmsg.badge}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5">
                        {canDeleteThisMsg && (
                          <button
                            type="button"
                            onClick={() => handleDeleteCommunityMessage(cmsg.id)}
                            className="p-1 rounded bg-white/5 hover:bg-rose-500/30 text-gray-400 hover:text-rose-300"
                            title="Supprimer ce message"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                        <span className="text-[10px] text-gray-400 font-mono">
                          {cmsg.time}
                        </span>
                      </div>
                    </div>

                    <p className={`text-xs leading-relaxed ${cmsg.is_deleted ? 'italic text-gray-500' : 'text-gray-200'}`}>
                      {cmsg.content}
                    </p>
                  </div>
                );
              })}
              <div ref={communityEndRef} />
            </div>

            {/* Barre de saisie communautaire avec réactions emojis */}
            <div className="p-3 border-t border-white/10 bg-black/40 space-y-2">
              {currentCommunity.my_status === 'suspended' ? (
                <div className="p-2.5 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-bold flex items-center gap-2">
                  <Ban className="w-4 h-4 flex-shrink-0" />
                  <span>Votre accès à l&apos;écriture dans cette communauté a été suspendu.</span>
                </div>
              ) : (
                <>
                  {/* Emojis rapides */}
                  <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
                    {['🔥', '❤️', '👏', '🎵', '🚀', '👑'].map((em) => (
                      <button
                        key={em}
                        type="button"
                        onClick={() => handleSendReaction(em)}
                        className="w-7 h-7 rounded-xl bg-white/5 hover:bg-white/15 flex items-center justify-center text-sm transition-transform active:scale-90"
                      >
                        {em}
                      </button>
                    ))}
                  </div>

                  {/* Formulaire d'envoi */}
                  <form onSubmit={handleSendCommunityMessage} className="flex items-center gap-2">
                    <input
                      type="text"
                      placeholder={`Échanger avec la communauté de ${currentCommunity.artist_name || 'fans'}...`}
                      value={communityTextInput}
                      onChange={(e) => setCommunityTextInput(e.target.value)}
                      className="flex-1 bg-white/5 border border-white/10 rounded-xl px-3.5 py-2.5 text-white text-xs placeholder-gray-500 focus:outline-none focus:border-orange-500"
                    />

                    <button
                      type="submit"
                      disabled={!communityTextInput.trim()}
                      className="p-2.5 rounded-xl bg-gradient-to-r from-[#FF5500] to-[#FF8C00] text-white font-black text-xs hover:brightness-110 disabled:opacity-50 shadow-glow-orange"
                    >
                      <Send className="w-4 h-4" />
                    </button>
                  </form>
                </>
              )}
            </div>

          </div>
            </>
          )}
        </div>
      )}

    </div>
  );
}
