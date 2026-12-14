import React, { useState, useEffect, useRef } from 'react';
import {
  Radio, Video, Mic, MicOff, VideoOff, Users, Gift, Sparkles, Send,
  Play, Square, AlertCircle, ShieldCheck, Ticket, Flame, Monitor, Camera,
  Shield, Trash2, VolumeX, Ban, Pin, BarChart3, Clock
} from 'lucide-react';
import {
  apiGetActiveLives,
  apiCreateLive,
  apiStartLive,
  apiStopLive,
  apiGetLiveMessages,
  apiSendLiveMessage,
  apiGetLiveModerators,
  apiAddLiveModerator,
  apiRemoveLiveModerator,
  apiDeleteLiveMessage,
  apiModerateLiveUser,
  apiPinLiveMessage,
  apiSetLiveSlowMode,
  apiGetLivePolls,
  apiCreateLivePoll
} from '../../api';
import { LIVE_RTC_CONFIG, getLiveWebSocketUrl } from '../shared/liveRtc';

export default function LiveBroadcaster({ onWalletRefresh }) {
  const [lives, setLives] = useState([]);
  const [activeLive, setActiveLive] = useState(null);
  const [messages, setMessages] = useState([]);
  const [chatInput, setChatInput] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Contrôles média réels
  const [localStream, setLocalStream] = useState(null);
  const [mediaSourceType, setMediaSourceType] = useState('camera'); // 'camera' | 'screen'
  const [mediaError, setMediaError] = useState(null);
  const [isCameraOn, setIsCameraOn] = useState(true);
  const [isMicOn, setIsMicOn] = useState(true);
  const [audioLevels, setAudioLevels] = useState([8, 8, 8, 8, 8]);
  const [liveDuration, setLiveDuration] = useState(0);
  const [connectedPeersCount, setConnectedPeersCount] = useState(0);
  const [floatingReactions, setFloatingReactions] = useState([]);
  const [showModPanel, setShowModPanel] = useState(false);
  const [modPanel, setModPanel] = useState({ moderators: [], candidates: [], active_sanctions: [] });
  const [selectedCandidateId, setSelectedCandidateId] = useState('');
  const [modNotice, setModNotice] = useState(null);
  const [pinnedText, setPinnedText] = useState('');
  const [slowModeSeconds, setSlowModeSeconds] = useState(0);
  const [activePoll, setActivePoll] = useState(null);
  const [showPollCreator, setShowPollCreator] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOpts, setPollOpts] = useState(['', '']);

  // Modal création live
  const [isCreating, setIsCreating] = useState(false);
  const [formTitle, setFormTitle] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formAccessType, setFormAccessType] = useState('free'); // free | subscribers | ppv_ticket
  const [formTicketPrice, setFormTicketPrice] = useState('2000');
  const [formMinTier, setFormMinTier] = useState('vip');

  const localVideoRef = useRef(null);
  const messagesEndRef = useRef(null);
  const wsRef = useRef(null);
  const peerConnsRef = useRef({});
  const streamRef = useRef(null);
  const recorderRef = useRef(null);
  const recordedChunksRef = useRef([]);
  const audioCtxRef = useRef(null);
  const rafRef = useRef(null);

  const stopAudioMeter = () => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    setAudioLevels([8, 8, 8, 8, 8]);
  };

  const startAudioMeter = (stream) => {
    stopAudioMeter();
    if (!stream || stream.getAudioTracks().length === 0) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 32;
      src.connect(analyser);
      audioCtxRef.current = ctx;

      const data = new Uint8Array(analyser.frequencyBinCount);
      const tick = () => {
        analyser.getByteFrequencyData(data);
        const bands = [0, 2, 4, 6, 8].map((idx) => {
          const val = data[idx] || 0;
          return Math.max(10, Math.min(100, Math.round((val / 255) * 100)));
        });
        setAudioLevels(bands);
        rafRef.current = requestAnimationFrame(tick);
      };
      tick();
    } catch {
      // Ignore si AudioContext bloqué avant geste utilisateur
    }
  };

  const stopLocalMedia = () => {
    stopAudioMeter();
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setLocalStream(null);
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = null;
    }
  };

  const startLocalMedia = async (mode = 'camera') => {
    setMediaError(null);
    if (!navigator.mediaDevices) {
      setMediaError('Votre navigateur ne supporte pas la capture vidéo/audio en direct.');
      return null;
    }

    stopLocalMedia();

    try {
      let stream = null;
      if (mode === 'screen') {
        stream = await navigator.mediaDevices.getDisplayMedia({
          video: true,
          audio: true,
        });
        setMediaSourceType('screen');
      } else {
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: true,
          });
        } catch (camErr) {
          // Si aucune webcam n'est détectée, tente le micro seul
          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          setIsCameraOn(false);
        }
        setMediaSourceType('camera');
      }

      streamRef.current = stream;
      setLocalStream(stream);
      setIsCameraOn(stream.getVideoTracks().some((t) => t.enabled));
      setIsMicOn(stream.getAudioTracks().some((t) => t.enabled));

      if (localVideoRef.current) {
        localVideoRef.current.srcObject = stream;
      }
      startAudioMeter(stream);

      // Si des fans sont déjà connectés en WebRTC, on met à jour les pistes
      Object.values(peerConnsRef.current).forEach((pc) => {
        const senders = pc.getSenders();
        stream.getTracks().forEach((track) => {
          const existing = senders.find((s) => s.track && s.track.kind === track.kind);
          if (existing) {
            existing.replaceTrack(track).catch(() => {});
          }
        });
      });

      return stream;
    } catch (err) {
      setMediaError(
        err?.name === 'NotAllowedError'
          ? "Permission caméra/micro refusée. Autorisez l'accès dans votre navigateur pour diffuser en direct."
          : `Impossible d'accéder à la caméra ou au micro (${err?.message || 'périphérique introuvable'}).`
      );
      return null;
    }
  };

  const closeAllPeers = () => {
    Object.values(peerConnsRef.current).forEach((pc) => {
      try {
        pc.close();
      } catch {
        // Ignore
      }
    });
    peerConnsRef.current = {};
    setConnectedPeersCount(0);
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch {
        // Ignore
      }
      wsRef.current = null;
    }
  };

  const loadLives = async () => {
    try {
      const data = await apiGetActiveLives();
      const list = Array.isArray(data) ? data : [];
      setLives(list);
      if (list.length > 0) {
        setActiveLive((prev) => (prev ? list.find((l) => l.id === prev.id) || list[0] : list[0]));
      } else {
        setActiveLive(null);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLives();
    return () => {
      closeAllPeers();
      stopLocalMedia();
    };
  }, []);

  // Re-attacher le MediaStream à la balise video lorsque activeLive ou localStream change
  useEffect(() => {
    if (localVideoRef.current && localStream) {
      localVideoRef.current.srcObject = localStream;
    }
  }, [localStream, activeLive?.id]);

  // Bascule réelle des pistes caméra et micro
  useEffect(() => {
    if (!streamRef.current) return;
    streamRef.current.getVideoTracks().forEach((t) => {
      t.enabled = isCameraOn;
    });
  }, [isCameraOn]);

  useEffect(() => {
    if (!streamRef.current) return;
    streamRef.current.getAudioTracks().forEach((t) => {
      t.enabled = isMicOn;
    });
  }, [isMicOn]);

  // Enregistrement réel du replay côté navigateur pendant le direct
  useEffect(() => {
    if (activeLive?.status?.toLowerCase() !== 'live' || !localStream) {
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // Ignore
        }
      }
      return;
    }

    if (typeof MediaRecorder === 'undefined') return;
    try {
      recordedChunksRef.current = [];
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
        ? 'video/webm;codecs=vp8,opus'
        : MediaRecorder.isTypeSupported('video/webm')
          ? 'video/webm'
          : '';
      const recorder = mimeType
        ? new MediaRecorder(localStream, { mimeType, videoBitsPerSecond: 600000 })
        : new MediaRecorder(localStream);
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          recordedChunksRef.current.push(ev.data);
        }
      };
      recorder.start(1000);
      recorderRef.current = recorder;
    } catch {
      // MediaRecorder non supporté pour ce flux
    }
  }, [activeLive?.id, activeLive?.status, localStream]);

  // Signalisation WebSocket + Connexions WebRTC vers chaque spectateur
  useEffect(() => {
    if (!activeLive?.id || activeLive?.status?.toLowerCase() !== 'live' || !localStream) {
      closeAllPeers();
      return;
    }

    const ws = new WebSocket(getLiveWebSocketUrl(activeLive.id));
    wsRef.current = ws;

    const createOfferForViewer = async (viewerId) => {
      if (!streamRef.current || ws.readyState !== WebSocket.OPEN) return;
      if (peerConnsRef.current[viewerId]) {
        try {
          peerConnsRef.current[viewerId].close();
        } catch {
          // Ignore
        }
      }

      const pc = new RTCPeerConnection(LIVE_RTC_CONFIG);
      peerConnsRef.current[viewerId] = pc;
      setConnectedPeersCount(Object.keys(peerConnsRef.current).length);

      streamRef.current.getTracks().forEach((track) => {
        pc.addTrack(track, streamRef.current);
      });

      pc.onicecandidate = (event) => {
        if (event.candidate && ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              type: 'ice_candidate',
              target_id: viewerId,
              candidate: event.candidate,
            })
          );
        }
      };

      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        if (ws.readyState === WebSocket.OPEN) {
          ws.send(
            JSON.stringify({
              type: 'offer',
              target_id: viewerId,
              sdp: pc.localDescription,
            })
          );
        }
      } catch (err) {
        console.error('Erreur création offre WebRTC:', err);
      }
    };

    ws.onmessage = async (event) => {
      try {
        const data = JSON.parse(event.data);
        if (data.type === 'room_ready' && Array.isArray(data.viewer_ids)) {
          for (const vid of data.viewer_ids) {
            await createOfferForViewer(vid);
          }
        } else if (data.type === 'viewer_joined' && data.viewer_id) {
          await createOfferForViewer(data.viewer_id);
        } else if (data.type === 'viewer_left' && data.viewer_id) {
          const pc = peerConnsRef.current[data.viewer_id];
          if (pc) {
            pc.close();
            delete peerConnsRef.current[data.viewer_id];
            setConnectedPeersCount(Object.keys(peerConnsRef.current).length);
          }
        } else if (data.type === 'answer' && data.from_id && data.sdp) {
          const pc = peerConnsRef.current[data.from_id];
          if (pc) {
            await pc.setRemoteDescription(new RTCSessionDescription(data.sdp));
          }
        } else if (data.type === 'ice_candidate' && data.from_id && data.candidate) {
          const pc = peerConnsRef.current[data.from_id];
          if (pc) {
            await pc.addIceCandidate(new RTCIceCandidate(data.candidate));
          }
        } else if (data.type === 'reaction' && data.emoji) {
          const rid = Date.now() + Math.random();
          setFloatingReactions((prev) => [
            ...prev,
            { id: rid, emoji: data.emoji, left: Math.floor(Math.random() * 70) + 15 },
          ]);
          setTimeout(() => {
            setFloatingReactions((prev) => prev.filter((r) => r.id !== rid));
          }, 1900);
        } else if (data.type === 'chat_message_deleted' && data.message_id) {
          setMessages((prev) =>
            prev.map((m) =>
              m.id === data.message_id
                ? { ...m, is_deleted: true, message: '[Message supprimé par un modérateur]' }
                : m
            )
          );
        } else if (data.type === 'moderator_updated' || data.type === 'user_moderated') {
          loadLiveModerators(activeLive.id);
        } else if (data.type === 'pinned_message_updated') {
          setPinnedText(data.pinned_message_text || '');
        } else if (data.type === 'slow_mode_updated') {
          setSlowModeSeconds(Number(data.slow_mode_seconds || 0));
        } else if (data.type === 'live_poll_updated' && data.poll) {
          setActivePoll(data.poll);
        }
      } catch (err) {
        console.error('Erreur WS broadcaster:', err);
      }
    };

    return () => {
      closeAllPeers();
    };
  }, [activeLive?.id, activeLive?.status, localStream]);

  const loadLiveModerators = async (liveId) => {
    if (!liveId) return;
    try {
      const data = await apiGetLiveModerators(liveId);
      setModPanel({
        moderators: data?.moderators || [],
        candidates: data?.candidates || [],
        active_sanctions: data?.active_sanctions || [],
      });
    } catch {
      // Ignore si live non prêt
    }
  };

  useEffect(() => {
    if (activeLive?.id) {
      loadLiveModerators(activeLive.id);
      setPinnedText(activeLive.pinned_message_text || '');
      setSlowModeSeconds(Number(activeLive.slow_mode_seconds || 0));
      apiGetLivePolls(activeLive.id)
        .then((polls) => {
          const active = Array.isArray(polls) ? polls.find((p) => p.is_active) || polls[0] : null;
          setActivePoll(active || null);
        })
        .catch(() => setActivePoll(null));
    }
  }, [activeLive?.id]);

  // Poll chat messages
  useEffect(() => {
    if (!activeLive) return;
    const fetchMessages = async () => {
      try {
        const msgs = await apiGetLiveMessages(activeLive.id);
        setMessages(Array.isArray(msgs) ? msgs : []);
      } catch (err) {
        console.error(err);
      }
    };
    fetchMessages();
    const interval = setInterval(fetchMessages, 3000);
    return () => clearInterval(interval);
  }, [activeLive?.id]);

  // Compteur de durée réel quand le live est actif
  useEffect(() => {
    let timer;
    if (activeLive?.status?.toLowerCase() === 'live') {
      timer = setInterval(() => {
        setLiveDuration((prev) => prev + 1);
      }, 1000);
    } else {
      setLiveDuration(0);
    }
    return () => clearInterval(timer);
  }, [activeLive?.status]);

  const handleCreateLive = async (e) => {
    e.preventDefault();
    if (!formTitle.trim()) return;
    setError(null);

    try {
      const payload = {
        title: formTitle.trim(),
        description: formDesc.trim() || null,
        access_type: formAccessType,
        ticket_price_cfa: formAccessType === 'ppv_ticket' ? parseFloat(formTicketPrice) : 0,
        min_tier: formAccessType === 'subscribers' ? formMinTier : 'vip',
        stream_url: null,
      };

      const created = await apiCreateLive(payload);
      setIsCreating(false);
      setFormTitle('');
      setFormDesc('');
      await loadLives();
      setActiveLive(created);
    } catch (err) {
      setError(err.message);
    }
  };

  const handleStartLive = async () => {
    if (!activeLive) return;
    if (!streamRef.current) {
      const started = await startLocalMedia('camera');
      if (!started) return;
    }
    try {
      const updated = await apiStartLive(activeLive.id);
      setActiveLive(updated);
      await loadLives();
    } catch (err) {
      alert(err.message);
    }
  };

  const extractReplayDataUrl = () => {
    return new Promise((resolve) => {
      const chunks = recordedChunksRef.current;
      if (!recorderRef.current || chunks.length === 0) {
        resolve(null);
        return;
      }
      const finishBlob = () => {
        const blob = new Blob(recordedChunksRef.current, { type: 'video/webm' });
        recordedChunksRef.current = [];
        if (blob.size === 0 || blob.size > 8 * 1024 * 1024) {
          resolve(null);
          return;
        }
        const reader = new FileReader();
        reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null);
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(blob);
      };

      if (recorderRef.current.state !== 'inactive') {
        recorderRef.current.onstop = finishBlob;
        try {
          recorderRef.current.stop();
        } catch {
          resolve(null);
        }
      } else {
        finishBlob();
      }
    });
  };

  const handleStopLive = async () => {
    if (!activeLive) return;
    if (!window.confirm('Êtes-vous sûr de vouloir arrêter le Live en direct ?')) return;
    try {
      const replayUrl = await extractReplayDataUrl();
      closeAllPeers();
      stopLocalMedia();
      const updated = await apiStopLive(activeLive.id, replayUrl ? { replay_url: replayUrl } : null);
      setActiveLive(updated);
      await loadLives();
      if (onWalletRefresh) onWalletRefresh();
    } catch (err) {
      alert(err.message);
    }
  };

  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (!chatInput.trim() || !activeLive) return;
    try {
      const newMsg = await apiSendLiveMessage(activeLive.id, chatInput.trim());
      setMessages((prev) => [...prev, newMsg]);
      setChatInput('');
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    } catch (err) {
      alert(err.message);
    }
  };

  const notifyMod = (txt) => {
    setModNotice(txt);
    setTimeout(() => setModNotice(null), 3500);
  };

  const handleAssignLiveModerator = async (userId) => {
    if (!activeLive?.id || !userId) return;
    try {
      await apiAddLiveModerator(activeLive.id, userId);
      setSelectedCandidateId('');
      await loadLiveModerators(activeLive.id);
      notifyMod('🛡️ Modérateur ajouté pour ce live.');
    } catch (err) {
      alert(err.message);
    }
  };

  const handleRemoveLiveModerator = async (mod) => {
    if (!activeLive?.id) return;
    try {
      const revokeComm = mod.source === 'community' || mod.source === 'community+live';
      await apiRemoveLiveModerator(activeLive.id, mod.user_id, revokeComm);
      await loadLiveModerators(activeLive.id);
      notifyMod('Modérateur retiré de ce live.');
    } catch (err) {
      alert(err.message);
    }
  };

  const handleDeleteLiveMsg = async (messageId) => {
    if (!activeLive?.id) return;
    try {
      await apiDeleteLiveMessage(activeLive.id, messageId);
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
    if (!activeLive?.id || !targetUserId) return;
    try {
      await apiModerateLiveUser(activeLive.id, {
        target_user_id: targetUserId,
        action,
        duration_minutes: durationMinutes,
      });
      await loadLiveModerators(activeLive.id);
      notifyMod(
        action === 'mute'
          ? `🔇 Spectateur rendu muet (${durationMinutes} min).`
          : action === 'ban'
            ? '🚫 Spectateur exclu du live.'
            : '✅ Sanction levée.'
      );
    } catch (err) {
      alert(err.message);
    }
  };

  const handlePinMessage = async (textToPin) => {
    if (!activeLive?.id) return;
    try {
      const res = await apiPinLiveMessage(activeLive.id, textToPin || null);
      setPinnedText(res.pinned_message_text || '');
      notifyMod(res.pinned_message_text ? '📌 Message épinglé en direct !' : 'Message désépinglé.');
    } catch (err) {
      alert(err.message);
    }
  };

  const handleSlowModeChange = async (secs) => {
    if (!activeLive?.id) return;
    try {
      const res = await apiSetLiveSlowMode(activeLive.id, secs);
      setSlowModeSeconds(res.slow_mode_seconds || 0);
      notifyMod(res.slow_mode_seconds > 0 ? `🐢 Mode lent activé (${res.slow_mode_seconds}s)` : 'Mode lent désactivé.');
    } catch (err) {
      alert(err.message);
    }
  };

  const handleCreateLivePoll = async (e) => {
    e.preventDefault();
    if (!activeLive?.id) return;
    const valid = pollOpts.map((o) => o.trim()).filter(Boolean);
    if (!pollQuestion.trim() || valid.length < 2) {
      alert('Renseignez une question et au moins 2 options.');
      return;
    }
    try {
      const created = await apiCreateLivePoll(activeLive.id, pollQuestion.trim(), valid);
      setActivePoll(created);
      setShowPollCreator(false);
      setPollQuestion('');
      setPollOpts(['', '']);
      notifyMod('📊 Sondage éclair lancé dans le chat !');
    } catch (err) {
      alert(err.message);
    }
  };

  const formatTimer = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  return (
    <div className="space-y-6">
      {/* Top Banner & Action */}
      <div className="relative overflow-hidden rounded-3xl p-6 bg-gradient-to-r from-[#1F1212] via-[#1A141A] to-[#12121E] border border-red-500/25 shadow-2xl">
        <div className="absolute top-0 right-0 w-80 h-40 bg-gradient-to-bl from-rose-500/20 via-orange-500/10 to-transparent blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="p-2 rounded-xl bg-rose-500/20 border border-rose-500/30 text-rose-400">
                <Radio className="w-5 h-5 animate-pulse" />
              </span>
              <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                Régie Live Réelle &amp; Directs Créateur de Contenu
              </h2>
            </div>
            <p className="text-xs text-gray-300 mt-1 max-w-xl">
              Diffusez votre caméra et votre micro en direct réel (WebRTC) vers vos fans en plein écran, avec chat interactif et pourboires Mobile Money.
            </p>
          </div>

          <button
            onClick={() => setIsCreating(true)}
            className="flex items-center gap-2 px-4 py-2.5 rounded-xl bg-gradient-to-r from-rose-600 via-orange-500 to-amber-500 text-white font-extrabold text-xs shadow-glow-orange hover:brightness-110 transition-all flex-shrink-0"
          >
            <Sparkles className="w-4 h-4" />
            <span>Programmer un Nouveau Live</span>
          </button>
        </div>

        {/* Sélecteur de session si plusieurs lives */}
        {lives.length > 1 && (
          <div className="relative z-10 flex gap-2 overflow-x-auto no-scrollbar pt-4">
            {lives.map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => setActiveLive(l)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border flex-shrink-0 ${
                  activeLive?.id === l.id
                    ? 'bg-rose-600 text-white border-rose-400'
                    : 'bg-white/5 text-gray-300 border-white/10 hover:text-white'
                }`}
              >
                {l.title} ({l.status})
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Modal Créer un Live */}
      {isCreating && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-md flex items-center justify-center p-4">
          <div className="bg-[#14141E] border border-white/10 rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-4">
            <div className="flex justify-between items-center border-b border-white/10 pb-3">
              <h3 className="text-base font-black text-white flex items-center gap-2">
                <Radio className="w-4 h-4 text-rose-500" />
                Configuration du Live Stream
              </h3>
              <button
                onClick={() => setIsCreating(false)}
                className="text-gray-400 hover:text-white text-sm font-bold"
              >
                ✕
              </button>
            </div>

            {error && (
              <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs flex items-center gap-2">
                <AlertCircle className="w-4 h-4 flex-shrink-0" />
                <span>{error}</span>
              </div>
            )}

            <form onSubmit={handleCreateLive} className="space-y-4 text-xs">
              <div>
                <label className="block text-gray-300 font-bold mb-1">Titre du Live *</label>
                <input
                  type="text"
                  required
                  placeholder="Ex: Session acoustique en direct depuis mon studio"
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  className="w-full bg-black/40 border border-white/10 rounded-xl px-3.5 py-2.5 text-white placeholder-gray-500 focus:outline-none focus:border-rose-500"
                />
              </div>

              <div>
                <label className="block text-gray-300 font-bold mb-1">Description / Contexte</label>
                <textarea
                  rows="2"
                  placeholder="Parlez de ce moment unique à vos fans..."
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  className="w-full bg-black/40 border border-white/10 rounded-xl px-3.5 py-2.5 text-white placeholder-gray-500 focus:outline-none focus:border-rose-500 resize-none"
                />
              </div>

              <div>
                <label className="block text-gray-300 font-bold mb-1.5">Type d&apos;Accès &amp; Monétisation</label>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'free', title: 'Gratuit', desc: 'Découverte libre' },
                    { id: 'subscribers', title: 'Abonnés VIP', desc: 'Réservé aux membres' },
                    { id: 'ppv_ticket', title: 'Pay-Per-View', desc: 'Billet Mobile Money' }
                  ].map((t) => (
                    <button
                      type="button"
                      key={t.id}
                      onClick={() => setFormAccessType(t.id)}
                      className={`p-2.5 rounded-xl border text-left transition-all ${
                        formAccessType === t.id
                          ? 'border-rose-500 bg-rose-500/15 text-white shadow-glow-orange'
                          : 'border-white/10 bg-black/20 text-gray-400 hover:text-white'
                      }`}
                    >
                      <p className="font-extrabold text-[11px]">{t.title}</p>
                      <p className="text-[9px] text-gray-400 mt-0.5">{t.desc}</p>
                    </button>
                  ))}
                </div>
              </div>

              {formAccessType === 'ppv_ticket' && (
                <div className="p-3 bg-amber-500/10 border border-amber-500/30 rounded-xl space-y-2">
                  <label className="block text-amber-300 font-bold text-xs flex items-center gap-1.5">
                    <Ticket className="w-3.5 h-3.5" />
                    Prix du Billet d&apos;Accès (F CFA)
                  </label>
                  <input
                    type="number"
                    min="500"
                    step="500"
                    value={formTicketPrice}
                    onChange={(e) => setFormTicketPrice(e.target.value)}
                    className="w-full bg-black/60 border border-amber-500/40 rounded-xl px-3 py-2 text-white font-black"
                  />
                </div>
              )}

              {formAccessType === 'subscribers' && (
                <div className="p-3 bg-purple-500/10 border border-purple-500/30 rounded-xl space-y-2">
                  <label className="block text-purple-300 font-bold text-xs flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Palier Minimum Requis
                  </label>
                  <select
                    value={formMinTier}
                    onChange={(e) => setFormMinTier(e.target.value)}
                    className="w-full bg-black/60 border border-purple-500/40 rounded-xl px-3 py-2 text-white font-bold"
                  >
                    <option value="vip">💎 Club VIP</option>
                    <option value="super_fan">⭐ Super Fan</option>
                  </select>
                </div>
              )}

              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setIsCreating(false)}
                  className="flex-1 py-2.5 rounded-xl bg-white/5 border border-white/10 text-gray-300 font-bold"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="flex-1 py-2.5 rounded-xl bg-gradient-to-r from-rose-600 to-orange-500 text-white font-black shadow-glow-orange"
                >
                  Créer le Live
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Main Broadcaster Screen */}
      {!activeLive ? (
        <div className="glass-panel rounded-3xl p-10 sm:p-12 text-center space-y-3 border border-slate-200 dark:border-white/10 bg-white/80 dark:bg-[#151522]/90 shadow-2xl">
          <div className="w-14 h-14 rounded-2xl bg-rose-500/10 border border-rose-500/20 text-rose-500 mx-auto flex items-center justify-center">
            <Radio className="w-7 h-7" />
          </div>
          <h3 className="text-slate-900 dark:text-white font-black text-base">Aucun Live actif ou programmé</h3>
          <p className="text-slate-500 dark:text-gray-400 text-xs max-w-md mx-auto">
            Créez votre session de diffusion réelle pour diffuser votre caméra et micro en direct vers vos fans.
          </p>
          <button
            onClick={() => setIsCreating(true)}
            className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-rose-600 to-orange-500 text-white text-xs font-black shadow-glow-orange mt-2 hover:brightness-110 active:scale-95 transition-all"
          >
            Créer un Live maintenant
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Régie Vidéo Réelle & Contrôles (2 Colonnes) */}
          <div className="lg:col-span-2 space-y-4">
            {mediaError && (
              <div className="p-3 rounded-2xl bg-rose-500/15 border border-rose-400/35 text-xs text-rose-300 flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 flex-shrink-0" />
                  <span>{mediaError}</span>
                </div>
                <button
                  type="button"
                  onClick={() => startLocalMedia(mediaSourceType)}
                  className="px-2.5 py-1 rounded-lg bg-rose-500 text-white font-bold text-[11px]"
                >
                  Réessayer
                </button>
              </div>
            )}

            <div className="relative aspect-video rounded-3xl overflow-hidden bg-[#08080E] border border-white/15 shadow-2xl flex flex-col justify-between p-4">
              {/* Réactions flottantes des fans en direct */}
              <div className="absolute inset-0 pointer-events-none z-20 overflow-hidden">
                {floatingReactions.map((r) => (
                  <span
                    key={r.id}
                    className="absolute bottom-10 text-3xl animate-bounce"
                    style={{ left: `${r.left}%` }}
                  >
                    {r.emoji}
                  </span>
                ))}
              </div>

              {/* Flux Caméra / Écran Réel (Zéro image fictive) */}
              <div className="absolute inset-0 z-0 bg-black flex items-center justify-center">
                {localStream ? (
                  <>
                    <video
                      ref={localVideoRef}
                      autoPlay
                      muted
                      playsInline
                      className={`w-full h-full object-cover ${isCameraOn ? '' : 'hidden'}`}
                    />
                    {!isCameraOn && (
                      <div className="flex flex-col items-center justify-center text-gray-400 space-y-2">
                        <VideoOff className="w-12 h-12 text-rose-400" />
                        <p className="text-xs font-bold text-white">Caméra coupée (Audio actif)</p>
                      </div>
                    )}
                  </>
                ) : activeLive.status?.toLowerCase() === 'ended' && activeLive.replay_url ? (
                  <video
                    src={activeLive.replay_url}
                    controls
                    playsInline
                    className="w-full h-full object-contain bg-black"
                  />
                ) : (
                  <div className="flex flex-col items-center justify-center text-center p-6 space-y-3">
                    <div className="w-14 h-14 rounded-2xl bg-white/5 border border-white/15 flex items-center justify-center text-rose-400">
                      <Camera className="w-7 h-7" />
                    </div>
                    <div className="space-y-1">
                      <p className="text-sm font-black text-white">
                        {activeLive.status?.toLowerCase() === 'ended'
                          ? 'Live terminé'
                          : 'Caméra non activée'}
                      </p>
                      <p className="text-xs text-gray-400 max-w-xs">
                        {activeLive.status?.toLowerCase() === 'ended'
                          ? 'Ce direct est terminé.'
                          : 'Activez votre caméra et votre microphone réels pour diffuser en direct vers vos fans.'}
                      </p>
                    </div>
                    {activeLive.status?.toLowerCase() !== 'ended' && (
                      <div className="flex flex-wrap justify-center gap-2">
                        <button
                          type="button"
                          onClick={() => startLocalMedia('camera')}
                          className="px-4 py-2 rounded-xl bg-gradient-to-r from-rose-600 to-orange-500 text-white font-black text-xs flex items-center gap-1.5 shadow-lg"
                        >
                          <Camera className="w-4 h-4" />
                          <span>Activer Caméra &amp; Micro</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => startLocalMedia('screen')}
                          className="px-4 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-bold text-xs flex items-center gap-1.5"
                        >
                          <Monitor className="w-4 h-4" />
                          <span>Partager l&apos;écran</span>
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Watermark Régie */}
              <div className="relative z-10 flex items-center justify-between flex-wrap gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-black uppercase tracking-wider ${
                      activeLive.status?.toLowerCase() === 'live'
                        ? 'bg-rose-600 text-white animate-pulse shadow-glow-orange'
                        : activeLive.status?.toLowerCase() === 'ended'
                          ? 'bg-gray-700 text-gray-300'
                          : 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                    }`}
                  >
                    <span className="w-2 h-2 rounded-full bg-white animate-ping" />
                    {activeLive.status?.toLowerCase() === 'live'
                      ? 'EN DIRECT RÉEL'
                      : activeLive.status?.toLowerCase() === 'ended'
                        ? 'TERMINÉ'
                        : 'PROGRAMMÉ'}
                  </span>

                  {activeLive.status?.toLowerCase() === 'live' && (
                    <span className="bg-black/70 backdrop-blur-md px-2.5 py-1 rounded-full text-[11px] font-mono text-white border border-white/10">
                      {formatTimer(liveDuration)}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  <span className="bg-black/70 backdrop-blur-md px-3 py-1 rounded-full text-xs font-black text-white flex items-center gap-1.5 border border-white/10">
                    <Users className="w-3.5 h-3.5 text-cyan-400" />
                    <span>
                      {Math.max(activeLive.current_viewers || 0, connectedPeersCount)} spectateur(s)
                    </span>
                  </span>

                  <span className="bg-black/70 border border-amber-500/40 px-3 py-1 rounded-full text-xs font-black text-amber-300 flex items-center gap-1.5">
                    <Gift className="w-3.5 h-3.5 text-amber-400" />
                    <span>{(activeLive.total_tips_cfa || 0).toLocaleString('fr-FR')} F CFA</span>
                  </span>
                </div>
              </div>

              {/* Titre et bouton Démarrer / Terminer */}
              <div className="relative z-10 bg-black/70 backdrop-blur-md p-3 rounded-2xl border border-white/10 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-white font-extrabold text-sm truncate">{activeLive.title}</h3>
                  <div className="flex items-center gap-2 mt-0.5">
                    <span className="text-[10px] text-gray-300 uppercase font-bold">
                      Accès :{' '}
                      {activeLive.access_type?.toLowerCase() === 'free'
                        ? 'Gratuit Libre'
                        : activeLive.access_type?.toLowerCase() === 'ppv_ticket'
                          ? `Billet ${activeLive.ticket_price_cfa} F CFA`
                          : 'Membres VIP'}
                    </span>
                    <span className="text-gray-500">•</span>
                    <span className="text-[10px] text-orange-400 font-mono">{activeLive.reference}</span>
                  </div>
                </div>

                {activeLive.status?.toLowerCase() !== 'live' && activeLive.status?.toLowerCase() !== 'ended' ? (
                  <button
                    onClick={handleStartLive}
                    className="flex items-center gap-2 px-4 py-2 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 text-white font-black text-xs shadow-glow-orange hover:brightness-110 flex-shrink-0"
                  >
                    <Play className="w-4 h-4 fill-white" />
                    <span>Lancer le Direct</span>
                  </button>
                ) : activeLive.status?.toLowerCase() === 'live' ? (
                  <button
                    onClick={handleStopLive}
                    className="flex items-center gap-2 px-4 py-2 rounded-xl bg-rose-700 hover:bg-rose-600 text-white font-black text-xs border border-rose-400 flex-shrink-0"
                  >
                    <Square className="w-3.5 h-3.5 fill-white" />
                    <span>Terminer le Live</span>
                  </button>
                ) : (
                  <span className="text-[11px] font-bold text-gray-400 px-3 py-1 bg-white/5 rounded-lg flex-shrink-0">
                    {activeLive.replay_url ? 'Replay enregistré' : 'Session clôturée'}
                  </span>
                )}
              </div>
            </div>

            {/* Barre de contrôles techniques réels */}
            <div className="p-3.5 glass-panel bg-white/80 dark:bg-[#14141E] rounded-2xl border border-slate-200 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 transition-colors">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (!localStream) startLocalMedia('camera');
                    else setIsCameraOn((prev) => !prev);
                  }}
                  className={`p-2.5 rounded-xl border transition-all ${
                    isCameraOn && localStream
                      ? 'bg-slate-100 dark:bg-white/10 border-slate-300 dark:border-white/20 text-slate-800 dark:text-white'
                      : 'bg-rose-500/20 border-rose-500/40 text-rose-500'
                  }`}
                  title={isCameraOn ? 'Couper la caméra' : 'Activer la caméra'}
                >
                  {isCameraOn ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    if (!localStream) startLocalMedia('camera');
                    else setIsMicOn((prev) => !prev);
                  }}
                  className={`p-2.5 rounded-xl border transition-all ${
                    isMicOn && localStream
                      ? 'bg-slate-100 dark:bg-white/10 border-slate-300 dark:border-white/20 text-slate-800 dark:text-white'
                      : 'bg-rose-500/20 border-rose-500/40 text-rose-500'
                  }`}
                  title={isMicOn ? 'Couper le micro' : 'Activer le micro'}
                >
                  {isMicOn ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                </button>

                <button
                  type="button"
                  onClick={() => startLocalMedia(mediaSourceType === 'camera' ? 'screen' : 'camera')}
                  className="px-3 py-2 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-slate-800 dark:text-gray-200 flex items-center gap-1.5"
                >
                  {mediaSourceType === 'camera' ? <Monitor className="w-3.5 h-3.5" /> : <Camera className="w-3.5 h-3.5" />}
                  <span>{mediaSourceType === 'camera' ? 'Partager écran' : 'Revenir à la caméra'}</span>
                </button>
              </div>

              {/* VU-mètre audio réel Web Audio API */}
              <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-black/40 border border-slate-200 dark:border-white/5">
                <span className="text-[10px] text-slate-600 dark:text-gray-400 font-bold">
                  Micro réel :
                </span>
                <div className="flex items-end gap-0.5 h-4">
                  {audioLevels.map((lvl, idx) => (
                    <div
                      key={idx}
                      className={`w-1 rounded-full transition-all duration-75 ${
                        isMicOn && localStream ? 'bg-emerald-400' : 'bg-gray-500'
                      }`}
                      style={{ height: `${isMicOn && localStream ? lvl : 15}%` }}
                    />
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowModPanel((prev) => !prev)}
                  className={`px-3 py-1.5 rounded-xl border text-xs font-black flex items-center gap-1.5 transition-all ${
                    showModPanel
                      ? 'bg-purple-600 text-white border-purple-400'
                      : 'bg-purple-500/15 hover:bg-purple-500/25 border-purple-500/35 text-purple-300'
                  }`}
                >
                  <Shield className="w-3.5 h-3.5" />
                  <span>Modérateurs ({modPanel.moderators.length})</span>
                </button>
                <span className="text-[11px] text-slate-500 dark:text-gray-400 font-medium hidden sm:inline">
                  {connectedPeersCount > 0
                    ? `${connectedPeersCount} flux WebRTC actif(s)`
                    : 'WebRTC temps réel'}
                </span>
              </div>
            </div>

            {/* Panneau Équipe de Modération du Live */}
            {showModPanel && (
              <div className="p-4 rounded-2xl bg-[#12121D] border border-purple-500/30 space-y-3 text-xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Shield className="w-4 h-4 text-purple-400" />
                    <h4 className="font-black text-white">Équipe de Modération &amp; Sanctions</h4>
                  </div>
                  <span className="text-[10px] text-gray-400">
                    Les modérateurs de votre communauté sont inclus automatiquement
                  </span>
                </div>

                {modNotice && (
                  <div className="px-3 py-1.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 text-[11px] font-bold">
                    {modNotice}
                  </div>
                )}

                {/* Ajouter un membre de communauté comme modérateur ponctuel */}
                {modPanel.candidates.length > 0 && (
                  <div className="flex flex-col sm:flex-row gap-2">
                    <select
                      value={selectedCandidateId}
                      onChange={(e) => setSelectedCandidateId(e.target.value)}
                      className="flex-1 bg-black/40 border border-white/15 rounded-xl px-3 py-2 text-white text-xs"
                    >
                      <option value="">Sélectionner un membre de votre communauté...</option>
                      {modPanel.candidates.map((c) => (
                        <option key={c.user_id} value={c.user_id}>
                          {c.name} ({c.role})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!selectedCandidateId}
                      onClick={() => handleAssignLiveModerator(selectedCandidateId)}
                      className="px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 disabled:opacity-40 text-white font-black text-xs"
                    >
                      + Nommer Modérateur
                    </button>
                  </div>
                )}

                {/* Modérateurs actifs */}
                <div className="space-y-1.5">
                  <p className="text-[10px] font-bold uppercase tracking-wider text-gray-400">
                    Modérateurs actifs ({modPanel.moderators.length})
                  </p>
                  {modPanel.moderators.length === 0 ? (
                    <p className="text-[11px] text-gray-500">
                      Aucun modérateur pour ce live. Cliquez sur 🛡️ à côté d&apos;un spectateur dans le chat ou choisissez un membre ci-dessus.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-2">
                      {modPanel.moderators.map((m) => (
                        <div
                          key={m.user_id}
                          className="px-2.5 py-1.5 rounded-xl bg-purple-500/15 border border-purple-500/30 flex items-center gap-2 text-purple-200"
                        >
                          <Shield className="w-3 h-3 text-purple-400" />
                          <span className="font-bold">{m.name}</span>
                          <span className="text-[9px] text-purple-300/75 uppercase">
                            {m.source === 'community' ? 'Club' : m.source === 'community+live' ? 'Club+Live' : 'Live'}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveLiveModerator(m)}
                            className="text-rose-300 hover:text-rose-200 font-black text-[11px] ml-1"
                            title="Retirer ce modérateur du live"
                          >
                            ✕
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Sanctions actives */}
                {modPanel.active_sanctions.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-white/10">
                    <p className="text-[10px] font-bold uppercase tracking-wider text-rose-300">
                      Sanctions actives ({modPanel.active_sanctions.length})
                    </p>
                    <div className="space-y-1">
                      {modPanel.active_sanctions.map((s) => (
                        <div
                          key={s.id}
                          className="px-3 py-1.5 rounded-xl bg-rose-500/10 border border-rose-500/25 flex items-center justify-between text-[11px]"
                        >
                          <span className="text-gray-200">
                            <strong className="text-white">{s.target_name}</strong> —{' '}
                            {s.action_type === 'ban' ? '🚫 Exclu' : '🔇 Muet'}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              handleModerateParticipant(
                                s.target_user_id,
                                s.action_type === 'ban' ? 'unban' : 'unmute'
                              )
                            }
                            className="px-2 py-0.5 rounded-lg bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 font-bold text-[10px]"
                          >
                            Lever
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Chat en direct */}
          <div className="glass-panel bg-white/80 dark:bg-[#14141E] rounded-3xl border border-slate-200 dark:border-white/10 flex flex-col h-[520px] shadow-2xl overflow-hidden transition-colors">
            <div className="p-3.5 border-b border-slate-200 dark:border-white/10 flex items-center justify-between gap-2 bg-slate-50/80 dark:bg-black/20">
              <div className="flex items-center gap-2">
                <Flame className="w-4 h-4 text-orange-500" />
                <h4 className="text-xs font-black text-slate-900 dark:text-white">Discussion En Direct</h4>
              </div>
              <div className="flex items-center gap-1.5">
                <select
                  value={slowModeSeconds}
                  onChange={(e) => handleSlowModeChange(Number(e.target.value))}
                  className="bg-white/10 border border-white/15 rounded-lg px-2 py-1 text-[10px] font-bold text-gray-200"
                  title="Mode lent du chat"
                >
                  <option value={0} className="bg-[#14141E]">Lent: Off</option>
                  <option value={5} className="bg-[#14141E]">Lent: 5s</option>
                  <option value={15} className="bg-[#14141E]">Lent: 15s</option>
                  <option value={30} className="bg-[#14141E]">Lent: 30s</option>
                </select>
                <button
                  type="button"
                  onClick={() => setShowPollCreator((p) => !p)}
                  className={`px-2 py-1 rounded-lg border text-[10px] font-black flex items-center gap-1 ${
                    showPollCreator
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : 'bg-white/5 border-white/15 text-amber-300 hover:bg-white/10'
                  }`}
                  title="Lancer un sondage éclair dans le live"
                >
                  <BarChart3 className="w-3 h-3" />
                  <span>Sondage</span>
                </button>
              </div>
            </div>

            {showPollCreator && (
              <form onSubmit={handleCreateLivePoll} className="p-3 bg-[#10101C] border-b border-amber-500/30 space-y-2 text-xs">
                <input
                  type="text"
                  value={pollQuestion}
                  onChange={(e) => setPollQuestion(e.target.value)}
                  placeholder="Question du sondage éclair..."
                  className="w-full bg-black/40 border border-white/15 rounded-xl px-2.5 py-1.5 text-white text-xs"
                />
                <div className="grid grid-cols-2 gap-1.5">
                  {pollOpts.map((opt, idx) => (
                    <input
                      key={idx}
                      type="text"
                      value={opt}
                      onChange={(e) =>
                        setPollOpts((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))
                      }
                      placeholder={`Option ${idx + 1}`}
                      className="bg-black/40 border border-white/15 rounded-lg px-2 py-1 text-white text-[11px]"
                    />
                  ))}
                </div>
                <div className="flex items-center justify-between">
                  {pollOpts.length < 4 ? (
                    <button
                      type="button"
                      onClick={() => setPollOpts((p) => [...p, ''])}
                      className="text-[10px] text-amber-300 font-bold"
                    >
                      + Option
                    </button>
                  ) : <span />}
                  <button
                    type="submit"
                    className="px-3 py-1 rounded-lg bg-amber-500 text-slate-950 font-black text-[11px]"
                  >
                    Lancer le sondage
                  </button>
                </div>
              </form>
            )}

            {pinnedText && (
              <div className="px-3.5 py-2 bg-amber-500/15 border-b border-amber-500/30 flex items-center justify-between gap-2 text-[11px] text-amber-200">
                <div className="flex items-center gap-1.5 min-w-0">
                  <Pin className="w-3.5 h-3.5 text-amber-400 flex-shrink-0" />
                  <span className="truncate font-bold">{pinnedText}</span>
                </div>
                <button
                  type="button"
                  onClick={() => handlePinMessage('')}
                  className="text-[10px] text-amber-300 hover:text-white font-black flex-shrink-0"
                >
                  Retirer
                </button>
              </div>
            )}

            {activePoll && activePoll.is_active && (
              <div className="px-3.5 py-2.5 bg-purple-500/10 border-b border-purple-500/25 space-y-1.5 text-[11px]">
                <div className="flex items-center justify-between font-black text-purple-200">
                  <span className="flex items-center gap-1">
                    <BarChart3 className="w-3.5 h-3.5 text-purple-400" />
                    {activePoll.question}
                  </span>
                  <span className="text-[10px] text-gray-400">{activePoll.total_votes} votes</span>
                </div>
                <div className="space-y-1">
                  {(activePoll.options || []).map((opt) => {
                    const pct = activePoll.total_votes > 0
                      ? Math.round((opt.votes / activePoll.total_votes) * 100)
                      : 0;
                    return (
                      <div key={opt.id} className="flex items-center justify-between text-[10px] text-gray-200">
                        <span className="truncate">{opt.text}</span>
                        <span className="font-mono font-bold text-purple-300">{pct}% ({opt.votes})</span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {messages.length === 0 ? (
                <div className="text-center text-gray-500 text-xs py-12">
                  Soyez le premier à saluer la communauté !
                </div>
              ) : (
                messages.map((msg) => {
                  const isTip = msg.is_tip || msg.is_tip_notification;
                  const role = msg.user_role || msg.author_role;
                  const name = msg.user_name || msg.author_name;
                  const tier = msg.badge || msg.author_tier;
                  const text = msg.message || msg.content;
                  const isSelfOrSystem =
                    msg.user_id === activeLive.artist_id || tier === 'artist' || tier === 'system';
                  const isSenderMod =
                    tier === 'moderator' || modPanel.moderators.some((m) => m.user_id === msg.user_id);
                  return (
                    <div
                      key={msg.id}
                      className={`p-2.5 rounded-xl text-xs space-y-1 transition-all group ${
                        isTip
                          ? 'bg-gradient-to-r from-amber-500/20 via-orange-500/20 to-amber-500/20 border border-amber-500/40 text-amber-200 shadow-glow-orange'
                          : role === 'artist' || tier === 'artist'
                            ? 'bg-rose-500/15 border border-rose-500/30 text-rose-200'
                            : tier === 'moderator'
                              ? 'bg-purple-500/15 border border-purple-500/35 text-purple-100'
                              : 'bg-white/5 border border-white/5 text-gray-200'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                          <span className="font-extrabold text-[11px] text-white truncate">{name}</span>
                          {(role === 'artist' || tier === 'artist') && (
                            <span className="text-[9px] bg-rose-500 text-white font-black px-1.5 py-0.2 rounded-full uppercase">
                              Créateur de Contenu
                            </span>
                          )}
                          {isSenderMod && tier !== 'artist' && (
                            <span className="text-[9px] bg-purple-600/40 text-purple-200 font-black px-1.5 py-0.2 rounded-full border border-purple-400/50">
                              🛡️ Modérateur
                            </span>
                          )}
                          {tier === 'vip' && (
                            <span className="text-[9px] bg-purple-500/30 text-purple-300 font-bold px-1.5 py-0.2 rounded-full border border-purple-500/40">
                              💎 VIP
                            </span>
                          )}
                          {tier === 'super_fan' && (
                            <span className="text-[9px] bg-amber-500/30 text-amber-300 font-bold px-1.5 py-0.2 rounded-full border border-amber-500/40">
                              ⭐ Super Fan
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1 flex-shrink-0">
                          {!isSelfOrSystem && msg.user_id && (
                            <div className="flex items-center gap-1">
                              {!isSenderMod && (
                                <button
                                  type="button"
                                  onClick={() => handleAssignLiveModerator(msg.user_id)}
                                  className="p-1 rounded bg-purple-500/15 hover:bg-purple-500/30 text-purple-300"
                                  title="Nommer modérateur du live"
                                >
                                  <Shield className="w-3 h-3" />
                                </button>
                              )}
                              {!msg.is_deleted && (
                                <button
                                  type="button"
                                  onClick={() => handlePinMessage(`${name}: ${text}`)}
                                  className="p-1 rounded bg-white/5 hover:bg-amber-500/30 text-gray-400 hover:text-amber-300"
                                  title="Épingler ce message en haut du chat"
                                >
                                  <Pin className="w-3 h-3" />
                                </button>
                              )}
                              {!msg.is_deleted && (
                                <button
                                  type="button"
                                  onClick={() => handleDeleteLiveMsg(msg.id)}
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
                      <p className={`text-[11px] ${msg.is_deleted ? 'italic text-gray-500' : isTip ? 'font-black text-amber-300' : 'text-gray-300'}`}>
                        {text}
                      </p>
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            <form onSubmit={handleSendMessage} className="p-3 border-t border-white/10 bg-black/40 flex gap-2">
              <input
                type="text"
                placeholder="Écrire un message en tant que créateur de contenu..."
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                className="flex-1 bg-white/5 border border-white/10 rounded-xl px-3 py-2 text-white text-xs placeholder-gray-500 focus:outline-none focus:border-rose-500"
              />
              <button
                type="submit"
                className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-rose-600 to-orange-500 text-white font-black text-xs flex items-center justify-center hover:brightness-110"
              >
                <Send className="w-3.5 h-3.5" />
              </button>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
