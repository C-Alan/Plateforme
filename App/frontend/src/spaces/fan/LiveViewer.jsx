import React, { useState, useEffect, useRef } from 'react';
import {
  Radio, Play, Users, Gift, Sparkles, Send, Lock, ShieldCheck,
  Ticket, Flame, ArrowLeft, Maximize2, Minimize2, MessageCircle,
  RefreshCw, X, Volume2, Shield, Trash2, VolumeX, Ban, Pin, BarChart3, Clock
} from 'lucide-react';
import {
  apiGetActiveLives,
  apiGetLiveDetail,
  apiJoinLive,
  apiLeaveLive,
  apiPurchaseLiveTicket,
  apiGetLiveMessages,
  apiSendLiveMessage,
  apiSendLiveTip,
  apiDeleteLiveMessage,
  apiModerateLiveUser,
  apiPinLiveMessage,
  apiGetLivePolls,
  apiVoteLivePoll
} from '../../api';
import { LIVE_RTC_CONFIG, getLiveWebSocketUrl } from '../shared/liveRtc';
import VerifiedBadge from '../shared/VerifiedBadge';

export default function LiveViewer({
  currentFan,
  onOpenSubscriptionModal,
  initialLiveId,
  onClearInitialLive,
}) {
  const [lives, setLives] = useState([]);
  const [selectedLive, setSelectedLive] = useState(null);
  const [liveDetail, setLiveDetail] = useState(null);
  const [isFullScreenRoom, setIsFullScreenRoom] = useState(false);
  const [isNativeFullscreen, setIsNativeFullscreen] = useState(false);
  const [isChatOpen, setIsChatOpen] = useState(true);
  const [messages, setMessages] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [activePoll, setActivePoll] = useState(null);

  // WebRTC flux distant réel
  const [hasRemoteStream, setHasRemoteStream] = useState(false);
  const [broadcasterOnline, setBroadcasterOnline] = useState(false);
  const [needsUnmute, setNeedsUnmute] = useState(false);

  // Floating reactions state
  const [floatingEmojis, setFloatingEmojis] = useState([]);

  // Tipping popup
  const [isTipping, setIsTipping] = useState(false);
  const [tipAmount, setTipAmount] = useState('1000');
  const [tipMethod, setTipMethod] = useState('orange_money');
  const [isProcessingTip, setIsProcessingTip] = useState(false);
  const [tipSuccessMsg, setTipSuccessMsg] = useState(null);

  // Ticket purchasing
  const [isPurchasingTicket, setIsPurchasingTicket] = useState(false);
  const [ticketMethod, setTicketMethod] = useState('wave');

  const messagesEndRef = useRef(null);
  const roomContainerRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const joinedLiveIdRef = useRef(null);
  const wsRef = useRef(null);
  const pcRef = useRef(null);

  const cleanupWebRTC = () => {
    if (pcRef.current) {
      try {
        pcRef.current.close();
      } catch {
        // Ignore
      }
      pcRef.current = null;
    }
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // Ignore
      }
      wsRef.current = null;
    }
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = null;
    }
    setHasRemoteStream(false);
    setBroadcasterOnline(false);
    setNeedsUnmute(false);
  };

  const loadLives = async () => {
    setLoading(true);
    try {
      const data = await apiGetActiveLives();
      const list = Array.isArray(data) ? data : [];
      setLives(list);
      return list;
    } catch (err) {
      console.error(err);
      return [];
    } finally {
      setLoading(false);
    }
  };

  const enterFullScreenLive = async (live) => {
    if (!live) return;
    if (joinedLiveIdRef.current && joinedLiveIdRef.current !== live.id) {
      apiLeaveLive(joinedLiveIdRef.current).catch(() => {});
    }
    cleanupWebRTC();
    setSelectedLive(live);
    setLiveDetail(live);
    setIsFullScreenRoom(true);
    joinedLiveIdRef.current = live.id;
    try {
      const joined = await apiJoinLive(live.id);
      setLiveDetail(joined);
      setSelectedLive(joined);
    } catch (err) {
      console.error(err);
    }
  };

  const exitFullScreenLive = async () => {
    cleanupWebRTC();
    if (document.fullscreenElement) {
      try {
        await document.exitFullscreen();
      } catch {
        // Ignorer si déjà quitté
      }
    }
    const leavingId = joinedLiveIdRef.current;
    joinedLiveIdRef.current = null;
    setIsFullScreenRoom(false);
    if (onClearInitialLive) onClearInitialLive();
    if (leavingId) {
      apiLeaveLive(leavingId)
        .then(() => loadLives())
        .catch(() => loadLives());
    } else {
      loadLives();
    }
  };

  const toggleNativeFullscreen = async () => {
    if (!roomContainerRef.current) return;
    try {
      if (!document.fullscreenElement) {
        await roomContainerRef.current.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Fallback CSS plein écran fixe déjà actif
    }
  };

  useEffect(() => {
    const onFsChange = () => {
      setIsNativeFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  useEffect(() => {
    loadLives().then((list) => {
      if (initialLiveId && list.length > 0) {
        const found = list.find((l) => l.id === initialLiveId);
        if (found) {
          enterFullScreenLive(found);
        }
      }
    });

    return () => {
      cleanupWebRTC();
      if (joinedLiveIdRef.current) {
        apiLeaveLive(joinedLiveIdRef.current).catch(() => {});
        joinedLiveIdRef.current = null;
      }
    };
  }, []);

  useEffect(() => {
    if (initialLiveId && lives.length > 0 && !isFullScreenRoom) {
      const found = lives.find((l) => l.id === initialLiveId);
      if (found) {
        enterFullScreenLive(found);
      }
    }
  }, [initialLiveId, lives.length]);

  useEffect(() => {
    if (!isFullScreenRoom) return;
    const onKey = (e) => {
      if (e.key === 'Escape' && !document.fullscreenElement) {
        if (isTipping) setIsTipping(false);
        else exitFullScreenLive();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isFullScreenRoom, isTipping]);

  // Poll live detail while inside room
  useEffect(() => {
    if (!isFullScreenRoom || !selectedLive?.id) return;
    const fetchDetail = async () => {
      try {
        const detail = await apiGetLiveDetail(selectedLive.id);
        setLiveDetail(detail);
      } catch (err) {
        console.error(err);
      }
    };
    const interval = setInterval(fetchDetail, 5000);
    return () => clearInterval(interval);
  }, [isFullScreenRoom, selectedLive?.id]);

  // Poll chat messages while inside room
  useEffect(() => {
    if (!isFullScreenRoom || !selectedLive?.id) return;
    const fetchMessages = async () => {
      try {
        const msgs = await apiGetLiveMessages(selectedLive.id);
        setMessages(Array.isArray(msgs) ? msgs : []);
      } catch (err) {
        console.error(err);
      }
    };
    fetchMessages();
    const interval = setInterval(fetchMessages, 3000);
    return () => clearInterval(interval);
  }, [isFullScreenRoom, selectedLive?.id]);

  const activeLiveObj = liveDetail || selectedLive;
  const hasAccess = activeLiveObj ? Boolean(activeLiveObj.has_access) : false;
  const isModerator = Boolean(activeLiveObj?.is_moderator);
  const isBanned = Boolean(activeLiveObj?.is_banned);
  const mutedUntil = activeLiveObj?.muted_until ? new Date(activeLiveObj.muted_until) : null;
  const isMuted = Boolean(mutedUntil && mutedUntil > new Date());
  const slowModeSeconds = Number(activeLiveObj?.slow_mode_seconds || 0);
  const pinnedMessageText = activeLiveObj?.pinned_message_text || '';
  const statusLower = activeLiveObj?.status?.toLowerCase();

  useEffect(() => {
    if (!isFullScreenRoom || !activeLiveObj?.id || !hasAccess) {
      setActivePoll(null);
      return;
    }
    apiGetLivePolls(activeLiveObj.id)
      .then((polls) => {
        const active = Array.isArray(polls) ? polls.find((p) => p.is_active) : null;
        setActivePoll(active || null);
      })
      .catch(() => setActivePoll(null));
  }, [isFullScreenRoom, activeLiveObj?.id, hasAccess]);

  // Connexion WebRTC réelle au direct du créateur de contenu
  useEffect(() => {
    if (!isFullScreenRoom || !activeLiveObj?.id || !hasAccess || statusLower !== 'live') {
      cleanupWebRTC();
      return;
    }

    const ws = new WebSocket(getLiveWebSocketUrl(activeLiveObj.id));
    wsRef.current = ws;

    const setupPeerConnection = () => {
      if (pcRef.current) {
        try {
          pcRef.current.close();
        } catch {
          // Ignore
        }
      }
      const pc = new RTCPeerConnection(LIVE_RTC_CONFIG);
      pcRef.current = pc;

      pc.ontrack = (event) => {
        const stream = event.streams && event.streams[0];
        if (stream && remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = stream;
          setHasRemoteStream(true);
          remoteVideoRef.current.play().catch(() => {
            if (remoteVideoRef.current) {
              remoteVideoRef.current.muted = true;
              setNeedsUnmute(true);
              remoteVideoRef.current.play().catch(() => {});
            }
          });
        }
      };

      pc.onicecandidate = (event) => {
        if (event.candidate && ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              type: 'ice_candidate',
              candidate: event.candidate,
            })
          );
        }
      };

      return pc;
    };

    ws.onmessage = async (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.type === 'joined_room') {
          setBroadcasterOnline(Boolean(data.broadcaster_online));
        } else if (data.type === 'broadcaster_online') {
          setBroadcasterOnline(true);
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify({ type: 'request_offer' }));
          }
        } else if (data.type === 'broadcaster_offline') {
          setBroadcasterOnline(false);
          setHasRemoteStream(false);
          if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
        } else if (data.type === 'offer' && data.sdp) {
          setBroadcasterOnline(true);
          const pc = setupPeerConnection();
          await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          if (ws.readyState === WebSocket.OPEN) {
            ws.send(
              JSON.stringify({
                type: 'answer',
                sdp: pc.localDescription,
              })
            );
          }
        } else if (data.type === 'ice_candidate' && data.candidate && pcRef.current) {
          await pcRef.current.addIceCandidate(new RTCIceCandidate(data.candidate));
        } else if (data.type === 'reaction' && data.emoji) {
          spawnFloatingEmoji(data.emoji);
        } else if (data.type === 'chat_message_deleted' && data.message_id) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === data.message_id
                ? { ...m, is_deleted: true, message: '[Message supprimé par un modérateur]' }
                : m
            )
          );
        } else if (data.type === 'moderator_updated' && data.user_id === currentFan?.id) {
          const updated = await apiGetLiveDetail(activeLiveObj.id).catch(() => null);
          if (updated) setLiveDetail(updated);
          setTipSuccessMsg(
            data.is_moderator
              ? '🛡️ Vous êtes modérateur de ce live !'
              : 'Vos droits de modérateur pour ce live ont été retirés.'
          );
          setTimeout(() => setTipSuccessMsg(null), 4000);
        } else if (data.type === 'user_moderated' && data.target_user_id === currentFan?.id) {
          const updated = await apiGetLiveDetail(activeLiveObj.id).catch(() => null);
          if (updated) setLiveDetail(updated);
          if (data.action === 'ban') {
            cleanupWebRTC();
            setHasRemoteStream(false);
          } else if (data.action === 'mute') {
            setTipSuccessMsg('🔇 Vous avez été temporairement réduit au silence par la modération.');
            setTimeout(() => setTipSuccessMsg(null), 4000);
          } else if (data.action === 'unmute' || data.action === 'unban') {
            setTipSuccessMsg('✅ Votre accès au chat a été rétabli.');
            setTimeout(() => setTipSuccessMsg(null), 3500);
          }
        } else if (data.type === 'pinned_message_updated') {
          setLiveDetail((prev) =>
            prev ? { ...prev, pinned_message_text: data.pinned_message_text || null } : prev
          );
        } else if (data.type === 'slow_mode_updated') {
          setLiveDetail((prev) =>
            prev ? { ...prev, slow_mode_seconds: Number(data.slow_mode_seconds || 0) } : prev
          );
        } else if (data.type === 'live_poll_updated' && data.poll) {
          setActivePoll(data.poll);
        }
      } catch (err) {
        console.error('Erreur signalisation fan WebRTC:', err);
      }
    };

    return () => {
      cleanupWebRTC();
    };
  }, [isFullScreenRoom, activeLiveObj?.id, hasAccess, statusLower]);

  const spawnFloatingEmoji = (emoji) => {
    const id = Date.now() + Math.random();
    setFloatingEmojis((prev) => [
      ...prev,
      { id, emoji, left: Math.floor(Math.random() * 70) + 15 },
    ]);
    setTimeout(() => {
      setFloatingEmojis((prev) => prev.filter((item) => item.id !== id));
    }, 2000);
  };

  const triggerReaction = (emoji) => {
    spawnFloatingEmoji(emoji);
    if (wsRef.current && wsRef.current.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'reaction', emoji }));
    }
  };

  const handleUnmute = () => {
    if (remoteVideoRef.current) {
      remoteVideoRef.current.muted = false;
      remoteVideoRef.current.play().catch(() => {});
    }
    setNeedsUnmute(false);
  };

  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (!chatInput.trim() || !selectedLive || isMuted || isBanned) return;
    try {
      const newMsg = await apiSendLiveMessage(selectedLive.id, chatInput.trim());
      setMessages((prev) => [...prev, newMsg]);
      setChatInput('');
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    } catch (err) {
      alert(err.message);
    }
  };

  const handleDeleteChatMsg = async (messageId) => {
    if (!activeLiveObj?.id) return;
    try {
      await apiDeleteLiveMessage(activeLiveObj.id, messageId);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === messageId
            ? { ...m, is_deleted: true, message: '[Message supprimé par un modérateur]' }
            : m
        )
      );
    } catch (err) {
      alert(err.message);
    }
  };

  const handleModerateParticipant = async (targetUserId, action, durationMinutes = 5) => {
    if (!activeLiveObj?.id || !targetUserId) return;
    try {
      await apiModerateLiveUser(activeLiveObj.id, {
        target_user_id: targetUserId,
        action,
        duration_minutes: durationMinutes,
      });
      setTipSuccessMsg(
        action === 'mute'
          ? `🔇 Utilisateur rendu muet (${durationMinutes} min).`
          : '🚫 Utilisateur exclu du live.'
      );
      setTimeout(() => setTipSuccessMsg(null), 3000);
    } catch (err) {
      alert(err.message);
    }
  };

  const handlePinMessage = async (msgText) => {
    if (!activeLiveObj?.id) return;
    try {
      const res = await apiPinLiveMessage(activeLiveObj.id, msgText || null);
      setLiveDetail((prev) =>
        prev ? { ...prev, pinned_message_text: res.pinned_message_text || null } : prev
      );
    } catch (err) {
      alert(err.message);
    }
  };

  const handleVoteLivePoll = async (pollId, optionId) => {
    if (!activeLiveObj?.id) return;
    try {
      const updated = await apiVoteLivePoll(activeLiveObj.id, pollId, optionId);
      setActivePoll(updated);
    } catch (err) {
      alert(err.message);
    }
  };

  const handleSendTip = async () => {
    if (!selectedLive) return;
    setIsProcessingTip(true);
    try {
      await apiSendLiveTip(selectedLive.id, {
        amount_cfa: parseFloat(tipAmount),
        payment_method: tipMethod,
      });
      setIsTipping(false);
      setTipSuccessMsg(
        `✨ Don de ${parseFloat(tipAmount).toLocaleString('fr-FR')} F CFA envoyé avec succès !`
      );
      setTimeout(() => setTipSuccessMsg(null), 4000);
      const msgs = await apiGetLiveMessages(selectedLive.id);
      setMessages(Array.isArray(msgs) ? msgs : []);
    } catch (err) {
      alert(err.message);
    } finally {
      setIsProcessingTip(false);
    }
  };

  const handleBuyTicket = async () => {
    if (!selectedLive) return;
    setIsPurchasingTicket(true);
    try {
      await apiPurchaseLiveTicket(selectedLive.id, {
        payment_method: ticketMethod,
        phone_number: currentFan?.phone_number || '',
      });
      const detail = await apiGetLiveDetail(selectedLive.id);
      setLiveDetail(detail);
      setTipSuccessMsg('🎉 Billet validé avec succès ! Bon direct !');
      setTimeout(() => setTipSuccessMsg(null), 4000);
    } catch (err) {
      alert(err.message);
    } finally {
      setIsPurchasingTicket(false);
    }
  };

  const replayUrl = statusLower === 'ended' ? activeLiveObj?.replay_url : null;

  // =========================================================================
  // MODE PLEIN ÉCRAN IMMERSIF (COUVRE 100% DE L'ÉCRAN QUAND LE FAN REJOINT)
  // =========================================================================
  if (isFullScreenRoom && activeLiveObj) {
    return (
      <div
        ref={roomContainerRef}
        className="fixed inset-0 z-50 w-screen h-screen bg-[#05050A] text-white flex flex-col lg:flex-row overflow-hidden select-none animate-in fade-in duration-300"
      >
        <style>{`
          @keyframes liveFloatUp {
            0% { transform: translateY(0) scale(0.8); opacity: 1; }
            50% { transform: translateY(-90px) scale(1.3); opacity: 0.95; }
            100% { transform: translateY(-190px) scale(1.5); opacity: 0; }
          }
          .animate-live-float {
            animation: liveFloatUp 1.9s ease-out forwards;
          }
        `}</style>

        {/* Toast Don */}
        {tipSuccessMsg && (
          <div className="fixed top-16 left-1/2 -translate-x-1/2 z-[60] bg-gradient-to-r from-emerald-600 via-teal-500 to-emerald-600 text-white text-xs font-black px-5 py-3 rounded-full shadow-2xl flex items-center gap-2.5 animate-bounce border border-emerald-300/40">
            <Sparkles className="w-4 h-4 text-amber-300" />
            <span>{tipSuccessMsg}</span>
          </div>
        )}

        {/* SCÈNE VIDÉO PLEIN ÉCRAN RÉELLE */}
        <div className="flex-1 relative h-full min-h-[54vh] bg-black flex flex-col justify-between p-4 sm:p-6 overflow-hidden">
          {/* Emojis flottants */}
          <div className="absolute inset-0 pointer-events-none z-30 overflow-hidden">
            {floatingEmojis.map((item) => (
              <div
                key={item.id}
                className="absolute bottom-14 text-3xl sm:text-4xl animate-live-float"
                style={{ left: `${item.left}%` }}
              >
                {item.emoji}
              </div>
            ))}
          </div>

          {hasAccess ? (
            <div className="absolute inset-0 z-0 bg-[#06060D] flex items-center justify-center">
              {statusLower === 'live' ? (
                <>
                  <video
                    ref={remoteVideoRef}
                    autoPlay
                    playsInline
                    disablePictureInPicture
                    onContextMenu={(e) => e.preventDefault()}
                    className={`w-full h-full object-contain bg-black ${hasRemoteStream ? '' : 'hidden'}`}
                  />

                  {!hasRemoteStream && (
                    <div className="flex flex-col items-center justify-center text-center px-6 space-y-3">
                      <div className="w-16 h-16 rounded-full bg-rose-500/15 border border-rose-500/35 flex items-center justify-center text-rose-400">
                        <Radio className="w-8 h-8 animate-pulse" />
                      </div>
                      <h3 className="text-base sm:text-lg font-black text-white">
                        {broadcasterOnline
                          ? 'Connexion au flux vidéo en direct...'
                          : "En attente du signal vidéo du créateur de contenu"}
                      </h3>
                      <p className="text-xs text-gray-400 max-w-md">
                        {broadcasterOnline
                          ? `Réception du flux WebRTC de ${activeLiveObj.artist_name || "le créateur de contenu"}...`
                          : `${activeLiveObj.artist_name || "Le créateur de contenu"} n'a pas encore activé sa caméra dans la régie.`}
                      </p>
                    </div>
                  )}

                  {hasRemoteStream && needsUnmute && (
                    <button
                      type="button"
                      onClick={handleUnmute}
                      className="absolute top-20 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-full bg-amber-500 text-slate-950 font-black text-xs flex items-center gap-1.5 shadow-xl animate-bounce"
                    >
                      <Volume2 className="w-4 h-4" />
                      <span>Activer le son du direct</span>
                    </button>
                  )}
                </>
              ) : statusLower === 'ended' ? (
                replayUrl ? (
                  <video
                    src={replayUrl}
                    controls
                    controlsList="nodownload noplaybackrate"
                    disablePictureInPicture
                    onContextMenu={(e) => e.preventDefault()}
                    autoPlay
                    playsInline
                    className="w-full h-full object-contain bg-black"
                  />
                ) : (
                  <div className="text-center px-6 space-y-2">
                    <Radio className="w-10 h-10 text-gray-500 mx-auto" />
                    <p className="text-sm font-black text-white">Session en direct terminée</p>
                    <p className="text-xs text-gray-400">
                      Aucun enregistrement replay vidéo n&apos;est disponible pour cette session.
                    </p>
                  </div>
                )
              ) : (
                <div className="text-center px-6 space-y-2">
                  <Radio className="w-10 h-10 text-amber-400 mx-auto animate-pulse" />
                  <p className="text-sm font-black text-white">
                    Live programmé — Salle d&apos;attente ouverte
                  </p>
                  <p className="text-xs text-gray-400 max-w-sm">
                    La diffusion vidéo réelle démarrera dès que {activeLiveObj.artist_name || "le créateur de contenu"} lancera le direct.
                  </p>
                </div>
              )}
            </div>
          ) : isBanned ? (
            /* Écran si exclu par la modération */
            <div className="absolute inset-0 z-20 bg-gradient-to-b from-[#1A0D12] via-[#120A0E] to-black flex flex-col items-center justify-center p-6 text-center space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-rose-500/20 border border-rose-500/40 text-rose-400 flex items-center justify-center">
                <Ban className="w-8 h-8" />
              </div>
              <div className="max-w-md space-y-2">
                <h3 className="text-lg sm:text-xl font-black text-white">
                  Accès retiré par la modération
                </h3>
                <p className="text-xs sm:text-sm text-gray-300">
                  Vous avez été exclu de ce direct par le créateur de contenu ou un modérateur de ce live.
                </p>
              </div>
            </div>
          ) : (
            /* Écran verrouillé VIP / Billet PPV */
            <div className="absolute inset-0 z-20 bg-gradient-to-b from-[#12101A] via-[#151120] to-black flex flex-col items-center justify-center p-6 text-center space-y-4">
              <div className="w-16 h-16 rounded-2xl bg-amber-500/15 border border-amber-500/35 text-amber-400 flex items-center justify-center shadow-glow-orange">
                <Lock className="w-8 h-8" />
              </div>

              <div className="max-w-md space-y-2">
                <h3 className="text-lg sm:text-xl font-black text-white">
                  {activeLiveObj.access_type?.toLowerCase() === 'subscribers'
                    ? 'Direct Réservé aux Membres VIP'
                    : "Billet d'Accès Pay-Per-View Requis"}
                </h3>
                <p className="text-xs sm:text-sm text-gray-300">
                  {activeLiveObj.access_type?.toLowerCase() === 'subscribers'
                    ? 'Rejoignez les abonnés VIP ou Super Fan pour accéder immédiatement à ce direct en plein écran.'
                    : `Débloquez ce direct au tarif de ${activeLiveObj.ticket_price_cfa?.toLocaleString('fr-FR')} F CFA.`}
                </p>
              </div>

              {activeLiveObj.access_type?.toLowerCase() === 'subscribers' ? (
                <button
                  onClick={() =>
                    onOpenSubscriptionModal &&
                    onOpenSubscriptionModal(activeLiveObj.artist_id)
                  }
                  className="px-6 py-3 rounded-xl bg-gradient-to-r from-purple-600 via-pink-600 to-amber-500 text-white font-black text-xs shadow-glow-purple hover:scale-105 transition-transform"
                >
                  💎 Rejoindre le Club VIP pour Débloquer
                </button>
              ) : (
                <div className="w-full max-w-sm space-y-3 p-4 bg-white/5 border border-white/15 rounded-2xl">
                  <div className="flex justify-between text-xs font-bold text-gray-200">
                    <span>Prix du ticket :</span>
                    <span className="text-amber-400 font-black">
                      {activeLiveObj.ticket_price_cfa?.toLocaleString('fr-FR')} F CFA
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-2">
                    {['wave', 'orange_money', 'mtn_momo'].map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setTicketMethod(m)}
                        className={`py-2 px-1 text-[11px] font-bold rounded-lg border capitalize ${
                          ticketMethod === m
                            ? 'bg-amber-500 text-slate-950 border-amber-400 font-black'
                            : 'bg-black/30 text-gray-400 border-white/10'
                        }`}
                      >
                        {m.replace('_', ' ')}
                      </button>
                    ))}
                  </div>

                  <button
                    onClick={handleBuyTicket}
                    disabled={isPurchasingTicket}
                    className="w-full py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 font-black text-xs shadow-glow-orange hover:brightness-110 flex items-center justify-center gap-2"
                  >
                    <Ticket className="w-4 h-4" />
                    <span>
                      {isPurchasingTicket
                        ? 'Validation du paiement...'
                        : 'Acheter mon Billet Mobile Money'}
                    </span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* BARRE SUPÉRIEURE PLEIN ÉCRAN */}
          <div className="relative z-30 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={exitFullScreenLive}
                className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-black/70 hover:bg-black/90 backdrop-blur-md border border-white/20 text-white text-xs font-black transition-all"
              >
                <ArrowLeft className="w-4 h-4" />
                <span>Quitter</span>
              </button>

              <span
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[11px] font-black uppercase ${
                  statusLower === 'live'
                    ? 'bg-red-600 text-white animate-pulse shadow-glow-orange'
                    : statusLower === 'ended'
                      ? 'bg-slate-700 text-gray-200'
                      : 'bg-amber-500/20 text-amber-300 border border-amber-400/40'
                }`}
              >
                <span className="w-2 h-2 rounded-full bg-white animate-ping" />
                <span>
                  {statusLower === 'live'
                    ? 'EN DIRECT'
                    : statusLower === 'ended'
                      ? 'TERMINÉ'
                      : 'PROGRAMMÉ'}
                </span>
              </span>

              <span className="bg-black/65 backdrop-blur-md px-3 py-1.5 rounded-full text-xs font-black text-white flex items-center gap-1.5 border border-white/15">
                <Users className="w-3.5 h-3.5 text-cyan-400" />
                <span>{activeLiveObj.current_viewers || 1} spectateurs</span>
              </span>

              <span className="hidden sm:inline-flex items-center gap-1.5 bg-black/55 backdrop-blur-md px-3 py-1.5 rounded-full text-xs font-bold text-amber-200 border border-white/10">
                <span>{activeLiveObj.artist_name || 'Créateur de Contenu CDAR'}</span>
                <VerifiedBadge verified={activeLiveObj.artist_verified} size="sm" />
              </span>

              {isModerator && (
                <span className="inline-flex items-center gap-1 bg-purple-600/80 backdrop-blur-md px-3 py-1.5 rounded-full text-[11px] font-black text-white border border-purple-300/40 shadow-md">
                  <Shield className="w-3.5 h-3.5" />
                  <span>Modérateur</span>
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              {hasAccess && (
                <button
                  type="button"
                  onClick={() => setIsTipping(true)}
                  className="flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 font-black text-xs shadow-glow-orange hover:scale-105 transition-transform"
                >
                  <Gift className="w-4 h-4 fill-slate-950" />
                  <span className="hidden sm:inline">Envoyer un Pourboire</span>
                  <span className="sm:hidden">Tip</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setIsChatOpen((prev) => !prev)}
                className={`flex items-center gap-1.5 px-3 py-2 rounded-full backdrop-blur-md border text-xs font-bold transition-all ${
                  isChatOpen
                    ? 'bg-rose-600/80 border-rose-400 text-white'
                    : 'bg-black/65 border-white/20 text-gray-200 hover:bg-black/85'
                }`}
                title="Afficher / Masquer le Chat"
              >
                <MessageCircle className="w-4 h-4" />
                <span className="hidden sm:inline">Chat ({messages.length})</span>
              </button>

              <button
                type="button"
                onClick={toggleNativeFullscreen}
                className="p-2 rounded-full bg-black/65 hover:bg-black/85 backdrop-blur-md border border-white/20 text-white transition-all"
                title={isNativeFullscreen ? 'Quitter plein écran navigateur' : 'Plein écran navigateur'}
              >
                {isNativeFullscreen ? (
                  <Minimize2 className="w-4 h-4" />
                ) : (
                  <Maximize2 className="w-4 h-4" />
                )}
              </button>
            </div>
          </div>

          {/* BARRE INFÉRIEURE PLEIN ÉCRAN */}
          {hasAccess && (
            <div className="relative z-30 flex flex-wrap items-end justify-between gap-3 pt-4">
              <div className="max-w-xl bg-black/55 backdrop-blur-md px-4 py-2.5 rounded-2xl border border-white/10">
                <h2 className="text-white font-black text-base sm:text-xl drop-shadow">
                  {activeLiveObj.title}
                </h2>
                <p className="text-gray-300 text-xs mt-0.5 line-clamp-1">
                  {activeLiveObj.description || 'Diffusion exclusive en direct sur CDAR'}
                </p>
              </div>

              <div className="flex items-center gap-1.5 bg-black/65 backdrop-blur-md p-1.5 rounded-2xl border border-white/15">
                {[
                  { emoji: '❤️', label: 'Cœur' },
                  { emoji: '🔥', label: 'Flamme' },
                  { emoji: '👏', label: 'Bravo' },
                  { emoji: '🎵', label: 'Musique' },
                  { emoji: '🤩', label: 'Wow' },
                ].map((r) => (
                  <button
                    key={r.label}
                    type="button"
                    onClick={() => triggerReaction(r.emoji)}
                    className="w-9 h-9 rounded-xl bg-white/10 hover:bg-white/25 flex items-center justify-center text-base hover:scale-125 transition-transform active:scale-95"
                    title={r.label}
                  >
                    {r.emoji}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* CHAT EN DIRECT LATÉRAL */}
        {isChatOpen && (
          <div className="w-full lg:w-[360px] h-[44vh] lg:h-full bg-[#0C0C15]/95 backdrop-blur-xl border-t lg:border-t-0 lg:border-l border-white/15 flex flex-col flex-shrink-0 z-30">
            <div className="p-3.5 border-b border-white/10 flex items-center justify-between bg-black/30">
              <div className="flex items-center gap-2">
                <Flame className="w-4 h-4 text-orange-400" />
                <h4 className="text-xs font-black text-white">Chat en Direct</h4>
                {slowModeSeconds > 0 && (
                  <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-400/30 font-bold flex items-center gap-0.5">
                    <Clock className="w-2.5 h-2.5" /> {slowModeSeconds}s
                  </span>
                )}
              </div>
              <div className="flex items-center gap-2">
                <span className="text-[10px] text-gray-400 font-medium">
                  {messages.length} messages
                </span>
                <button
                  type="button"
                  onClick={() => setIsChatOpen(false)}
                  className="lg:hidden text-gray-400 hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {pinnedMessageText && (
              <div className="px-3.5 py-2 bg-amber-500/15 border-b border-amber-500/30 flex items-center justify-between gap-2 text-[11px] text-amber-200">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Pin className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
                  <span className="truncate font-bold">{pinnedMessageText}</span>
                </div>
                {isModerator && (
                  <button
                    type="button"
                    onClick={() => handlePinMessage('')}
                    className="text-[10px] text-amber-300 hover:text-white font-black flex-shrink-0"
                  >
                    Retirer
                  </button>
                )}
              </div>
            )}

            {activePoll && activePoll.is_active && (
              <div className="px-3.5 py-2.5 bg-purple-500/15 border-b border-purple-500/30 space-y-2 text-[11px]">
                <div className="flex items-center justify-between font-black text-purple-200">
                  <span className="flex items-center gap-1">
                    <BarChart3 className="w-3.5 h-3.5 text-purple-400" />
                    {activePoll.question}
                  </span>
                  <span className="text-[10px] text-gray-300">{activePoll.total_votes} votes</span>
                </div>
                <div className="space-y-1.5">
                  {(activePoll.options || []).map((opt) => {
                    const pct = activePoll.total_votes > 0
                      ? Math.round((opt.votes / activePoll.total_votes) * 100)
                      : 0;
                    const chosen = activePoll.my_vote === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => handleVoteLivePoll(activePoll.id, opt.id)}
                        className={`w-full text-left relative overflow-hidden rounded-lg px-2.5 py-1.5 border transition-all ${
                          chosen
                            ? 'border-purple-400 bg-purple-600/30 text-white font-black'
                            : 'border-white/15 bg-black/30 text-gray-200 hover:border-purple-400/50'
                        }`}
                      >
                        <div
                          className="absolute inset-y-0 left-0 bg-purple-500/25 transition-all"
                          style={{ width: `${pct}%` }}
                        />
                        <div className="relative z-10 flex items-center justify-between text-[10px]">
                          <span>{opt.text}</span>
                          <span className="font-mono font-bold">{pct}%</span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-3.5 space-y-2.5">
              {messages.length === 0 ? (
                <div className="text-center text-gray-500 text-xs py-10">
                  Soyez le premier à réagir dans le chat !
                </div>
              ) : (
                messages.map((msg) => {
                  const isTip = msg.is_tip || msg.is_tip_notification;
                  const role = msg.user_role || msg.author_role;
                  const name = msg.user_name || msg.author_name;
                  const tier = msg.badge || msg.author_tier;
                  const text = msg.message || msg.content;
                  const canModTarget =
                    isModerator &&
                    msg.user_id &&
                    msg.user_id !== currentFan?.id &&
                    msg.user_id !== activeLiveObj.artist_id &&
                    tier !== 'artist' &&
                    tier !== 'system' &&
                    tier !== 'moderator';
                  return (
                    <div
                      key={msg.id}
                      className={`p-2.5 rounded-xl text-xs space-y-1 ${
                        isTip
                          ? 'bg-gradient-to-r from-amber-500/20 via-orange-500/20 to-amber-500/20 border border-amber-500/40 text-amber-200'
                          : role === 'artist' || tier === 'artist'
                            ? 'bg-rose-500/15 border border-rose-500/35 text-rose-100'
                            : tier === 'moderator'
                              ? 'bg-purple-500/15 border border-purple-500/40 text-purple-100'
                              : 'bg-white/5 border border-white/10 text-gray-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                          <span className="font-extrabold text-[11px] text-white truncate">{name}</span>
                          {(role === 'artist' || tier === 'artist') && (
                            <span className="text-[9px] bg-rose-500 text-white font-black px-1.5 rounded-full uppercase">
                              Créateur de Contenu
                            </span>
                          )}
                          {tier === 'moderator' && (
                            <span className="text-[9px] bg-purple-600/50 text-purple-200 font-black px-1.5 rounded-full border border-purple-400/50">
                              🛡️ Modérateur
                            </span>
                          )}
                          {tier === 'vip' && (
                            <span className="text-[9px] bg-purple-500/30 text-purple-300 font-bold px-1.5 rounded-full border border-purple-500/40">
                              💎 VIP
                            </span>
                          )}
                          {tier === 'super_fan' && (
                            <span className="text-[9px] bg-amber-500/30 text-amber-300 font-bold px-1.5 rounded-full border border-amber-500/40">
                              ⭐ Super Fan
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 flex-shrink-0">
                          {canModTarget && (
                            <div className="flex items-center gap-1">
                              {!msg.is_deleted && (
                                <button
                                  type="button"
                                  onClick={() => handlePinMessage(`${name}: ${text}`)}
                                  className="p-1 rounded bg-white/5 hover:bg-amber-500/30 text-gray-400 hover:text-amber-300"
                                  title="Épingler ce message"
                                >
                                  <Pin className="w-3 h-3" />
                                </button>
                              )}
                              {!msg.is_deleted && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteChatMsg(msg.id)}
                                  className="p-1 rounded bg-white/5 hover:bg-rose-500/30 text-gray-400 hover:text-rose-300"
                                  title="Supprimer ce message"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleModerateParticipant(msg.user_id, 'mute', 5)}
                                className="p-1 rounded bg-white/5 hover:bg-amber-500/30 text-gray-400 hover:text-amber-300"
                                title="Rendre muet 5 min"
                              >
                                <VolumeX className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleModerateParticipant(msg.user_id, 'ban')}
                                className="p-1 rounded bg-white/5 hover:bg-rose-500/30 text-gray-400 hover:text-rose-300"
                                title="Exclure du live"
                              >
                                <Ban className="w-3 h-3" />
                              </button>
                            </div>
                          )}
                          <span className="text-[9px] text-gray-500">
                            {new Date(msg.created_at).toLocaleTimeString('fr-FR', {
                              hour: '2-digit',
                              minute: '2-digit',
                            })}
                          </span>
                        </div>
                      </div>
                      <p className={`text-[11px] ${msg.is_deleted ? 'italic text-gray-500' : isTip ? 'font-black text-amber-300' : 'text-gray-200'}`}>
                        {text}
                      </p>
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            <form
              onSubmit={handleSendMessage}
              className="p-3 border-t border-white/10 bg-black/40 flex gap-2"
            >
              <input
                type="text"
                placeholder={
                  isBanned
                    ? 'Exclu du live'
                    : isMuted
                      ? 'Vous êtes temporairement muet dans le chat'
                      : hasAccess
                        ? isModerator
                          ? 'Envoyer un message (Modérateur)...'
                          : 'Envoyer un message...'
                        : 'Accès requis pour chatter'
                }
                disabled={!hasAccess || isMuted || isBanned}
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                className="flex-1 bg-white/5 border border-white/15 rounded-xl px-3 py-2 text-white text-xs placeholder-gray-500 focus:outline-none focus:border-rose-500 disabled:opacity-50"
              />
              <button
                type="submit"
                disabled={!hasAccess || isMuted || isBanned || !chatInput.trim()}
                className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-rose-600 to-orange-500 text-white font-black text-xs flex items-center justify-center hover:brightness-110 disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        )}

        {/* Modal Pourboire */}
        {isTipping && (
          <div className="fixed inset-0 z-[70] bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
            <div className="bg-[#14141E] border border-amber-500/35 rounded-3xl max-w-sm w-full p-6 shadow-2xl space-y-4">
              <div className="flex justify-between items-center border-b border-white/10 pb-3">
                <h3 className="text-sm font-black text-white flex items-center gap-2">
                  <Gift className="w-4 h-4 text-amber-400" />
                  Envoyer un Pourboire en Direct
                </h3>
                <button
                  onClick={() => setIsTipping(false)}
                  className="text-gray-400 hover:text-white text-sm font-bold"
                >
                  ✕
                </button>
              </div>

              <p className="text-xs text-gray-300">
                Soutenez {activeLiveObj.artist_name || "le créateur de contenu"} pendant sa prestation !
              </p>

              <div className="grid grid-cols-4 gap-2">
                {['500', '1000', '2500', '5000'].map((amt) => (
                  <button
                    key={amt}
                    type="button"
                    onClick={() => setTipAmount(amt)}
                    className={`py-2 text-xs font-black rounded-xl border transition-all ${
                      tipAmount === amt
                        ? 'bg-amber-500 text-slate-950 border-amber-400 shadow-glow-orange'
                        : 'bg-black/30 border-white/10 text-gray-300 hover:text-white'
                    }`}
                  >
                    {amt} F
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-3 gap-2 pt-1">
                {['orange_money', 'wave', 'mtn_momo'].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setTipMethod(m)}
                    className={`py-2 px-1 text-[10px] font-bold rounded-lg border capitalize ${
                      tipMethod === m
                        ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                        : 'border-white/10 bg-black/20 text-gray-400'
                    }`}
                  >
                    {m.replace('_', ' ')}
                  </button>
                ))}
              </div>

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsTipping(false)}
                  className="flex-1 py-2.5 rounded-xl bg-white/5 border border-white/10 text-gray-300 text-xs font-bold"
                >
                  Annuler
                </button>
                <button
                  type="button"
                  onClick={handleSendTip}
                  disabled={isProcessingTip}
                  className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 font-black text-xs shadow-glow-orange"
                >
                  {isProcessingTip ? 'Envoi...' : 'Envoyer le Don'}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // CATALOGUE DES LIVES DISPONIBLES
  // =========================================================================
  return (
    <div className="space-y-6 pb-20">
      <div className="rounded-3xl p-5 sm:p-6 bg-gradient-to-r from-[#221116] via-[#181220] to-[#12121A] border border-rose-500/30 shadow-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-white">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-rose-500/20 border border-rose-500/35 text-rose-400">
              <Radio className="w-5 h-5 animate-pulse" />
            </span>
            <h2 className="text-xl sm:text-2xl font-black tracking-tight">
              Lives &amp; Directs en Temps Réel
            </h2>
          </div>
          <p className="text-xs text-gray-300 mt-1 max-w-xl">
            Rejoignez le flux vidéo et audio en direct des créateurs de contenu certifiés en mode plein écran immersif.
          </p>
        </div>

        <button
          type="button"
          onClick={loadLives}
          className="self-start sm:self-center px-3.5 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-gray-200 flex items-center gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Actualiser</span>
        </button>
      </div>

      {loading ? (
        <div className="py-16 text-center text-xs text-gray-400">
          Recherche des directs en cours...
        </div>
      ) : lives.length === 0 ? (
        <div className="glass-panel rounded-3xl p-12 text-center space-y-3 border border-slate-200 dark:border-white/10">
          <Radio className="w-9 h-9 text-rose-500 mx-auto" />
          <p className="text-sm font-bold text-slate-900 dark:text-white">
            Aucun live disponible actuellement
          </p>
          <p className="text-xs text-slate-500 dark:text-gray-400">
            Dès qu&apos;un créateur de contenu certifié lancera une session en direct avec sa caméra ou son micro, vous pourrez la rejoindre ici en plein écran.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {lives.map((l) => {
            const st = l.status?.toLowerCase();
            const isLiveNow = st === 'live';
            const isEnded = st === 'ended';

            return (
              <div
                key={l.id}
                className="rounded-3xl overflow-hidden bg-white dark:bg-[#14141E] border border-slate-200 dark:border-white/15 shadow-xl flex flex-col justify-between group"
              >
                <div className="relative h-44 bg-gradient-to-br from-[#1B0D18] via-[#121022] to-[#0A0912] overflow-hidden flex items-center justify-center">
                  {l.artist_avatar ? (
                    <img
                      src={l.artist_avatar}
                      alt={l.artist_name || l.title}
                      className="w-full h-full object-cover opacity-70 group-hover:scale-105 transition-transform duration-500"
                    />
                  ) : (
                    <Radio className="w-12 h-12 text-rose-500/70" />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/35 to-black/30" />

                  <div className="absolute top-3 left-3 right-3 flex items-center justify-between">
                    <span
                      className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase flex items-center gap-1.5 ${
                        isLiveNow
                          ? 'bg-red-600 text-white animate-pulse'
                          : isEnded
                            ? 'bg-gray-700 text-gray-200'
                            : 'bg-amber-500 text-slate-950'
                      }`}
                    >
                      <span className="w-1.5 h-1.5 rounded-full bg-current" />
                      <span>
                        {isLiveNow
                          ? l.is_broadcasting
                            ? 'En Direct (Caméra Active)'
                            : 'En Direct'
                          : isEnded
                            ? 'Terminé'
                            : 'Programmé'}
                      </span>
                    </span>

                    <span className="px-2.5 py-1 rounded-full bg-black/65 backdrop-blur-md text-[10px] font-bold text-white border border-white/15">
                      {l.access_type?.toLowerCase() === 'free'
                        ? '✓ Gratuit'
                        : l.access_type?.toLowerCase() === 'ppv_ticket'
                          ? `🎟️ ${l.ticket_price_cfa?.toLocaleString('fr-FR')} F`
                          : '💎 VIP'}
                    </span>
                  </div>

                  <div className="absolute bottom-3 left-3 right-3 text-white">
                    <p className="text-[11px] font-bold text-amber-300 flex items-center gap-1">
                      <span>{l.artist_name || 'Créateur de Contenu CDAR'}</span>
                      <VerifiedBadge verified={l.artist_verified} size="xs" />
                    </p>
                    <h3 className="text-base font-black truncate">{l.title}</h3>
                  </div>
                </div>

                <div className="p-4 space-y-3">
                  <p className="text-xs text-slate-600 dark:text-gray-300 line-clamp-2">
                    {l.description || 'Session interactive en direct avec le créateur de contenu et ses fans.'}
                  </p>

                  <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-white/10">
                    <span className="text-xs font-bold text-slate-500 dark:text-gray-400 flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-cyan-500" />
                      <span>{l.current_viewers || 0} spectateurs</span>
                    </span>

                    <button
                      type="button"
                      onClick={() => enterFullScreenLive(l)}
                      className="px-4 py-2 rounded-xl bg-gradient-to-r from-rose-600 to-orange-500 hover:brightness-110 text-white font-black text-xs flex items-center gap-1.5 shadow-md active:scale-95 transition-all"
                    >
                      <Play className="w-3.5 h-3.5 fill-white" />
                      <span>
                        {isEnded ? 'Voir le Replay' : 'Rejoindre en plein écran'}
                      </span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
