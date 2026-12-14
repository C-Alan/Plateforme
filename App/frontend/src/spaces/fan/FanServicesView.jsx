import React, { useState, useEffect } from 'react';
import {
  Gift, Calendar, MapPin, DollarSign, MessageCircle, Send, CheckCircle2,
  XCircle, Clock, ShieldAlert, Sparkles, Plus, X, AlertCircle, RefreshCw,
  Lock, PackageCheck
} from 'lucide-react';
import {
  apiGetArtists,
  apiGetMyServiceRequests,
  apiCreateServiceRequest,
  apiRespondServiceRequest,
  apiSendServiceMessage,
  apiPayServiceEscrow,
  apiConfirmServiceDelivery,
  apiDisputeServiceRequest,
} from '../../api';
import VerifiedBadge from '../shared/VerifiedBadge';

const SERVICE_TYPES = [
  'Dédicace Vidéo / Anniversaire 🎂',
  'Show Privé / Événement 🎤',
  'Message Audio Personnalisé 🎙️',
  'Apparition VIP / Prestation Scène 🌟',
  'Coaching / Atelier Privé 🎓',
  'Autre Prestation Sur-Mesure ✨',
];

const STATUS_META = {
  pending: { label: 'En attente de réponse', cls: 'bg-amber-500/15 text-amber-500 dark:text-amber-300 border-amber-400/40', icon: Clock },
  negotiating: { label: 'Négociation des modalités', cls: 'bg-sky-500/15 text-sky-600 dark:text-sky-300 border-sky-400/40', icon: MessageCircle },
  accepted: { label: 'Acceptée ✅', cls: 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border-emerald-400/40', icon: CheckCircle2 },
  declined: { label: 'Refusée', cls: 'bg-rose-500/15 text-rose-500 dark:text-rose-300 border-rose-400/40', icon: XCircle },
  cancelled: { label: 'Annulée', cls: 'bg-slate-500/15 text-slate-500 dark:text-gray-300 border-slate-400/30', icon: XCircle },
  blocked_admin: { label: 'Suspendue (Admin)', cls: 'bg-rose-600/20 text-rose-500 dark:text-rose-300 border-rose-500/50', icon: ShieldAlert },
};

export default function FanServicesView({ currentFan, initialArtist = null, initialRequestId = null, onClearInitialArtist }) {
  const [artists, setArtists] = useState([]);
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(Boolean(initialArtist));
  const [toast, setToast] = useState(null);
  const [formError, setFormError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  // Formulaire nouvelle demande
  const [selectedArtistId, setSelectedArtistId] = useState(initialArtist?.id || initialArtist?.artist_id || '');
  const [serviceType, setServiceType] = useState(SERVICE_TYPES[0]);
  const [title, setTitle] = useState('');
  const [budget, setBudget] = useState('25000');
  const [eventDate, setEventDate] = useState('');
  const [eventLocation, setEventLocation] = useState('');
  const [terms, setTerms] = useState('');
  const [description, setDescription] = useState('');

  // Discussion / Négociation / Litige
  const [expandedId, setExpandedId] = useState(initialRequestId || null);

  useEffect(() => {
    if (!initialRequestId) return;
    setExpandedId(initialRequestId);
    const t = setTimeout(() => {
      const el = document.getElementById(`fan-service-${initialRequestId}`);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 200);
    return () => clearTimeout(t);
  }, [initialRequestId, requests.length]);
  const [msgText, setMsgText] = useState({});
  const [msgBudget, setMsgBudget] = useState({});
  const [disputeOpenId, setDisputeOpenId] = useState(null);
  const [disputeReason, setDisputeReason] = useState('');

  useEffect(() => {
    if (initialArtist) {
      setSelectedArtistId(initialArtist.id || initialArtist.artist_id || '');
      setShowForm(true);
    }
  }, [initialArtist]);

  const loadData = async () => {
    setLoading(true);
    try {
      const [artsRes, reqsRes] = await Promise.all([
        apiGetArtists().catch(() => []),
        apiGetMyServiceRequests().catch(() => []),
      ]);
      const artList = Array.isArray(artsRes) ? artsRes : [];
      setArtists(artList);
      setRequests(Array.isArray(reqsRes) ? reqsRes : []);
      if (!selectedArtistId && artList.length > 0 && !initialArtist) {
        setSelectedArtistId(artList[0].id);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const notifyToast = (text) => {
    setToast(text);
    setTimeout(() => setToast(null), 4500);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (submitting) return;
    if (!selectedArtistId || !title.trim() || !description.trim()) {
      setFormError('Veuillez sélectionner un créateur de contenu et remplir le titre et la description.');
      return;
    }
    setSubmitting(true);
    setFormError(null);
    try {
      const created = await apiCreateServiceRequest({
        artist_id: selectedArtistId,
        service_type: serviceType,
        title: title.trim(),
        description: description.trim(),
        proposed_budget_cfa: parseFloat(budget) || 0,
        event_date: eventDate.trim() || null,
        event_location: eventLocation.trim() || null,
        terms_conditions: terms.trim() || null,
      });
      setRequests((prev) => [created, ...prev]);
      setTitle('');
      setDescription('');
      setTerms('');
      setEventDate('');
      setEventLocation('');
      setShowForm(false);
      if (onClearInitialArtist) onClearInitialArtist();
      setExpandedId(created.id);
      notifyToast('✨ Proposition de service envoyée au créateur de contenu (et déclarée au suivi CDAR) !');
    } catch (err) {
      setFormError(err.message || "Erreur lors de l'envoi de la demande");
    } finally {
      setSubmitting(false);
    }
  };

  const handleCancel = async (reqId) => {
    try {
      const updated = await apiRespondServiceRequest(reqId, { status: 'cancelled' });
      setRequests((prev) => prev.map((r) => (r.id === reqId ? updated : r)));
      notifyToast('Demande annulée.');
    } catch (err) {
      alert(err.message || 'Impossible d’annuler');
    }
  };

  const handlePayEscrow = async (reqId) => {
    try {
      const updated = await apiPayServiceEscrow(reqId, 'orange_money');
      setRequests((prev) => prev.map((r) => (r.id === reqId ? updated : r)));
      notifyToast('🔒 Montant sécurisé en séquestre CDAR ! Le créateur de contenu peut livrer votre prestation.');
    } catch (err) {
      alert(err.message || 'Paiement séquestre impossible');
    }
  };

  const handleConfirmDelivery = async (reqId) => {
    try {
      const updated = await apiConfirmServiceDelivery(reqId);
      setRequests((prev) => prev.map((r) => (r.id === reqId ? updated : r)));
      notifyToast('✅ Prestation validée ! Les fonds ont été libérés au créateur de contenu.');
    } catch (err) {
      alert(err.message || 'Validation impossible');
    }
  };

  const handleOpenDispute = async (reqId) => {
    const clean = disputeReason.trim();
    if (clean.length < 5) {
      alert('Veuillez préciser le motif du litige (5 caractères minimum).');
      return;
    }
    try {
      const updated = await apiDisputeServiceRequest(reqId, clean);
      setRequests((prev) => prev.map((r) => (r.id === reqId ? updated : r)));
      setDisputeOpenId(null);
      setDisputeReason('');
      notifyToast('⚠️ Litige transmis à l’équipe d’arbitrage CDAR. Les fonds restent gelés.');
    } catch (err) {
      alert(err.message || "Impossible d'ouvrir le litige");
    }
  };

  const handleSendMessage = async (e, reqId) => {
    e.preventDefault();
    const content = (msgText[reqId] || '').trim();
    if (!content) return;
    const rawBudget = msgBudget[reqId];
    const parsedBudget =
      rawBudget !== undefined && rawBudget !== '' ? parseFloat(rawBudget) : null;
    try {
      const sent = await apiSendServiceMessage(reqId, {
        content,
        proposed_budget_cfa: parsedBudget,
      });
      setRequests((prev) =>
        prev.map((r) =>
          r.id === reqId
            ? {
                ...r,
                proposed_budget_cfa:
                  parsedBudget !== null ? parsedBudget : r.proposed_budget_cfa,
                messages: [...(r.messages || []), sent],
              }
            : r
        )
      );
      setMsgText((prev) => ({ ...prev, [reqId]: '' }));
      setMsgBudget((prev) => ({ ...prev, [reqId]: '' }));
    } catch (err) {
      alert(err.message || "Erreur d'envoi du message");
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6 pb-20">
      {toast && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 bg-gradient-to-r from-emerald-600 to-teal-500 text-white text-xs font-black px-5 py-3 rounded-full shadow-2xl border border-emerald-300/40">
          {toast}
        </div>
      )}

      {/* Header */}
      <div className="rounded-3xl p-5 sm:p-6 bg-gradient-to-r from-[#1A132B] via-[#151322] to-[#12121A] border border-amber-400/25 shadow-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-white">
        <div>
          <div className="flex items-center gap-2">
            <span className="p-2 rounded-xl bg-amber-500/20 border border-amber-400/35 text-amber-300">
              <Gift className="w-5 h-5" />
            </span>
            <h2 className="text-xl sm:text-2xl font-black tracking-tight">
              Services Personnalisés &amp; Réservations
            </h2>
          </div>
          <p className="text-xs text-gray-300 mt-1 max-w-xl">
            Demandez une dédicace d&apos;anniversaire, réservez un créateur de contenu pour un show privé ou négociez une prestation sur-mesure sous supervision CDAR.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-center">
          <button
            type="button"
            onClick={() => setShowForm((prev) => !prev)}
            className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#FF5500] to-[#F59E0B] hover:brightness-110 text-white font-black text-xs flex items-center gap-1.5 shadow-lg"
          >
            {showForm ? <X className="w-4 h-4" /> : <Plus className="w-4 h-4" />}
            <span>{showForm ? 'Fermer' : 'Nouvelle demande'}</span>
          </button>

          <button
            type="button"
            onClick={loadData}
            className="p-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-gray-200"
            title="Actualiser"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      {/* Formulaire Nouvelle Demande */}
      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="rounded-3xl p-5 sm:p-6 bg-white dark:bg-[#131320] border border-amber-400/35 shadow-xl space-y-4"
        >
          <div className="flex items-center justify-between">
            <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-amber-500" />
              <span>Proposer un service personnalisé à un créateur de contenu</span>
            </h3>
            <span className="text-[10px] font-bold text-purple-500 dark:text-purple-300">
              Suivi &amp; conformité CDAR activés
            </span>
          </div>

          {formError && (
            <div className="p-3 rounded-2xl bg-rose-500/15 border border-rose-400/35 text-xs text-rose-500 dark:text-rose-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 flex-shrink-0" />
              <span>{formError}</span>
            </div>
          )}

          {artists.length === 0 ? (
            <p className="text-xs text-slate-500 dark:text-gray-400">
              Aucun créateur de contenu certifié disponible pour le moment.
            </p>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-gray-300 mb-1">
                    Créateur de Contenu certifié *
                  </label>
                  <select
                    value={selectedArtistId}
                    onChange={(e) => setSelectedArtistId(e.target.value)}
                    required
                    className="w-full bg-slate-50 dark:bg-[#0B0B14] border border-slate-200 dark:border-white/15 rounded-xl px-3 py-2.5 text-xs text-slate-900 dark:text-white font-bold"
                  >
                    {artists.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.stage_name} ({a.category || 'Créateur'})
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-gray-300 mb-1">
                    Type de prestation *
                  </label>
                  <select
                    value={serviceType}
                    onChange={(e) => setServiceType(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-[#0B0B14] border border-slate-200 dark:border-white/15 rounded-xl px-3 py-2.5 text-xs text-slate-900 dark:text-white font-bold"
                  >
                    {SERVICE_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-gray-300 mb-1">
                  Titre de votre demande *
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Ex : Vidéo dédicace pour les 25 ans de mon frère / Show privé mariage"
                  required
                  className="w-full bg-slate-50 dark:bg-[#0B0B14] border border-slate-200 dark:border-white/15 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white font-bold"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-gray-300 mb-1">
                    Budget proposé (F CFA)
                  </label>
                  <input
                    type="number"
                    min="0"
                    step="500"
                    value={budget}
                    onChange={(e) => setBudget(e.target.value)}
                    className="w-full bg-slate-50 dark:bg-[#0B0B14] border border-slate-200 dark:border-white/15 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white font-mono font-bold"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-gray-300 mb-1">
                    Date souhaitée
                  </label>
                  <input
                    type="text"
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                    placeholder="Ex : 15 Décembre 2026"
                    className="w-full bg-slate-50 dark:bg-[#0B0B14] border border-slate-200 dark:border-white/15 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 dark:text-gray-300 mb-1">
                    Lieu / Format
                  </label>
                  <input
                    type="text"
                    value={eventLocation}
                    onChange={(e) => setEventLocation(e.target.value)}
                    placeholder="Ex : Abidjan Cocody / Vidéo HD"
                    className="w-full bg-slate-50 dark:bg-[#0B0B14] border border-slate-200 dark:border-white/15 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-gray-300 mb-1">
                  Description du besoin *
                </label>
                <textarea
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Précisez le prénom à mentionner, l'ambiance du show, la durée attendue..."
                  required
                  className="w-full bg-slate-50 dark:bg-[#0B0B14] border border-slate-200 dark:border-white/15 rounded-xl px-3.5 py-2.5 text-xs text-slate-900 dark:text-white"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 dark:text-gray-300 mb-1">
                  Modalités &amp; Conditions proposées (optionnel)
                </label>
                <input
                  type="text"
                  value={terms}
                  onChange={(e) => setTerms(e.target.value)}
                  placeholder="Ex : Livraison sous 48h, acompte 50% à l'accord, durée 30 min..."
                  className="w-full bg-slate-50 dark:bg-[#0B0B14] border border-slate-200 dark:border-white/15 rounded-xl px-3.5 py-2 text-xs text-slate-900 dark:text-white"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 rounded-2xl bg-gradient-to-r from-[#FF5500] to-[#F59E0B] hover:brightness-110 text-white font-black text-xs shadow-lg disabled:opacity-50"
              >
                {submitting ? 'Envoi en cours...' : 'Envoyer la proposition de service 🚀'}
              </button>
            </>
          )}
        </form>
      )}

      {/* Liste des demandes */}
      {loading ? (
        <div className="py-12 text-center text-xs text-gray-400">
          Chargement de vos demandes de services...
        </div>
      ) : requests.length === 0 ? (
        <div className="rounded-3xl p-10 bg-white dark:bg-[#131320] border border-slate-200 dark:border-white/10 text-center space-y-2">
          <Gift className="w-8 h-8 text-amber-500 mx-auto" />
          <p className="text-sm font-bold text-slate-900 dark:text-white">Aucune demande de service pour le moment</p>
          <p className="text-xs text-slate-500 dark:text-gray-400 max-w-md mx-auto">
            Cliquez sur « Nouvelle demande » pour commander une dédicace ou réserver un créateur de contenu pour un événement privé.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {requests.map((r) => {
            const isFinalized = Boolean(r.completed_at || r.payment_status === 'released');
            const isInvalidOrClosed =
              ['cancelled', 'declined', 'blocked_admin'].includes(r.status) ||
              r.payment_status === 'refunded';
            const isLocked = isFinalized || isInvalidOrClosed;
            const st = isFinalized
              ? {
                  label: 'Service Finalisé 🔒',
                  cls: 'bg-emerald-500/20 text-emerald-600 dark:text-emerald-200 border-emerald-400/50',
                  icon: CheckCircle2,
                }
              : STATUS_META[r.status] || STATUS_META.pending;
            const StIcon = st.icon;
            const isExpanded = expandedId === r.id;
            const canChat = !isLocked;
            const canEditBudget = r.status !== 'accepted' && (r.payment_status || 'unpaid') === 'unpaid';

            return (
              <div
                key={r.id}
                id={`fan-service-${r.id}`}
                className={`rounded-3xl p-5 bg-white dark:bg-[#131320] border shadow-lg space-y-3.5 transition-all ${
                  initialRequestId === r.id
                    ? 'border-amber-400 ring-2 ring-amber-400/50'
                    : isFinalized
                      ? 'border-emerald-500/35 bg-emerald-950/[0.04]'
                      : isInvalidOrClosed
                        ? 'border-slate-300 dark:border-white/10 opacity-80'
                        : 'border-slate-200 dark:border-white/10'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src={r.artist_avatar || 'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150'}
                      alt={r.artist_name}
                      className="w-11 h-11 rounded-2xl object-cover border border-amber-400/40 flex-shrink-0"
                    />
                    <div className="min-w-0">
                      <span className="text-[10px] font-black uppercase text-amber-500 block">
                        {r.service_type} • {r.reference}
                      </span>
                      <h3 className="text-sm sm:text-base font-black text-slate-900 dark:text-white truncate">
                        {r.title}
                      </h3>
                      <p className="text-xs text-slate-500 dark:text-gray-400 flex items-center gap-1 flex-wrap">
                        <span>Créateur de Contenu :</span>
                        <strong className="text-slate-900 dark:text-white">{r.artist_name}</strong>
                        <VerifiedBadge verified={r.artist_verified} size="xs" />
                      </p>
                    </div>
                  </div>

                  <span className={`px-3 py-1 rounded-full text-[10px] font-black border flex items-center gap-1 ${st.cls}`}>
                    <StIcon className="w-3 h-3" />
                    <span>{st.label}</span>
                  </span>
                </div>

                <p className="text-xs text-slate-700 dark:text-gray-200 bg-slate-50 dark:bg-white/[0.03] p-3 rounded-2xl border border-slate-200/70 dark:border-white/5 leading-relaxed">
                  {r.description}
                </p>

                <div className="flex flex-wrap gap-2 text-[11px]">
                  <span className="px-2.5 py-1 rounded-xl bg-emerald-500/10 border border-emerald-400/30 text-emerald-700 dark:text-emerald-300 font-bold flex items-center gap-1">
                    <DollarSign className="w-3 h-3" />
                    <span>{(r.proposed_budget_cfa || 0).toLocaleString('fr-FR')} F CFA</span>
                  </span>
                  {r.event_date && (
                    <span className="px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-gray-300 flex items-center gap-1">
                      <Calendar className="w-3 h-3 text-amber-500" />
                      <span>{r.event_date}</span>
                    </span>
                  )}
                  {r.event_location && (
                    <span className="px-2.5 py-1 rounded-xl bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 text-slate-700 dark:text-gray-300 flex items-center gap-1">
                      <MapPin className="w-3 h-3 text-purple-400" />
                      <span>{r.event_location}</span>
                    </span>
                  )}
                </div>

                {r.terms_conditions && (
                  <p className="text-[11px] text-slate-600 dark:text-gray-300">
                    <strong>Modalités :</strong> {r.terms_conditions}
                  </p>
                )}

                {r.admin_note && (
                  <div className="p-2.5 rounded-xl bg-purple-500/10 border border-purple-400/30 text-[11px] text-purple-700 dark:text-purple-200 flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 text-purple-400 flex-shrink-0" />
                    <span><strong>Note Admin CDAR :</strong> {r.admin_note}</span>
                  </div>
                )}

                {/* Bloc Séquestre & Livraison */}
                {r.status === 'accepted' && (
                  <div className="p-3.5 rounded-2xl bg-slate-50 dark:bg-black/30 border border-emerald-500/25 space-y-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-black text-emerald-600 dark:text-emerald-300 flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5" />
                        {r.payment_status === 'released' || isFinalized
                          ? '✅ Paiement libéré — Service finalisé et verrouillé'
                          : r.payment_status === 'disputed'
                            ? '⚠️ Litige en cours — Séquestre gelé pour arbitrage Admin'
                            : r.payment_status === 'escrowed'
                              ? `🔒 ${Number(r.escrow_amount_cfa || 0).toLocaleString('fr-FR')} F CFA sécurisés en séquestre`
                              : r.payment_status === 'refunded'
                                ? '↩️ Séquestre remboursé'
                                : '💳 Service accepté — En attente du dépôt séquestre'}
                      </span>

                      {r.payment_status === 'unpaid' && (r.proposed_budget_cfa || 0) > 0 && (
                        <button
                          type="button"
                          onClick={() => handlePayEscrow(r.id)}
                          className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-500 text-white font-black text-xs shadow-md hover:brightness-110 flex items-center gap-1.5"
                        >
                          <Lock className="w-3.5 h-3.5" />
                          <span>Déposer {Number(r.proposed_budget_cfa).toLocaleString('fr-FR')} F (Séquestre)</span>
                        </button>
                      )}

                      {r.payment_status === 'escrowed' && (
                        <button
                          type="button"
                          onClick={() => setDisputeOpenId(disputeOpenId === r.id ? null : r.id)}
                          className="px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-400 font-bold text-[11px]"
                        >
                          ⚠️ Signaler un litige
                        </button>
                      )}
                    </div>

                    {disputeOpenId === r.id && (
                      <div className="p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 space-y-2">
                        <input
                          type="text"
                          value={disputeReason}
                          onChange={(e) => setDisputeReason(e.target.value)}
                          placeholder="Décrivez le problème constaté (retard, prestation non conforme...)..."
                          className="w-full bg-white dark:bg-[#0D0D14] border border-rose-400/35 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => { setDisputeOpenId(null); setDisputeReason(''); }}
                            className="px-3 py-1.5 rounded-lg bg-white/10 text-gray-300 font-bold text-[11px]"
                          >
                            Annuler
                          </button>
                          <button
                            type="button"
                            onClick={() => handleOpenDispute(r.id)}
                            className="px-3 py-1.5 rounded-lg bg-rose-600 text-white font-black text-[11px]"
                          >
                            Confirmer le litige
                          </button>
                        </div>
                      </div>
                    )}

                    {r.dispute_reason && (
                      <p className="text-[11px] text-rose-400 font-semibold">
                        Motif du litige : {r.dispute_reason}
                      </p>
                    )}

                    {r.delivered_at && (
                      <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-2">
                        <p className="font-bold text-emerald-700 dark:text-emerald-200 flex items-center gap-1.5">
                          <PackageCheck className="w-4 h-4" />
                          <span>Livraison reçue de {r.artist_name}</span>
                        </p>
                        {r.delivery_note && (
                          <p className="text-slate-700 dark:text-gray-200">{r.delivery_note}</p>
                        )}
                        {r.delivery_media_url && (
                          <a
                            href={r.delivery_media_url}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-amber-500 font-bold hover:underline"
                          >
                            📎 Ouvrir le fichier / lien livré
                          </a>
                        )}
                        {r.payment_status !== 'released' && !r.completed_at && (
                          <div>
                            <button
                              type="button"
                              onClick={() => handleConfirmDelivery(r.id)}
                              className="px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 font-black text-xs hover:brightness-110"
                            >
                              ✅ Confirmer la réception &amp; Libérer le paiement
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <div className="flex items-center justify-between pt-2 border-t border-slate-200 dark:border-white/10">
                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : r.id)}
                    className="text-xs font-bold text-amber-600 dark:text-amber-300 hover:underline flex items-center gap-1.5"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>Échanges sur les modalités ({(r.messages || []).length})</span>
                  </button>

                  {['pending', 'negotiating'].includes(r.status) && (
                    <button
                      type="button"
                      onClick={() => handleCancel(r.id)}
                      className="text-[11px] font-bold text-slate-400 hover:text-rose-500"
                    >
                      Annuler la demande
                    </button>
                  )}
                </div>

                {isExpanded && (
                  <div className="space-y-3 pt-2">
                    <div className="space-y-2 max-h-56 overflow-y-auto">
                      {(r.messages || []).length === 0 ? (
                        <p className="text-[11px] text-slate-400 italic">
                          Aucun échange supplémentaire pour le moment.
                        </p>
                      ) : (
                        r.messages.map((m) => (
                          <div
                            key={m.id}
                            className={`p-2.5 rounded-2xl text-xs border ${
                              m.sender_role === 'admin'
                                ? 'bg-purple-500/15 border-purple-400/40 text-purple-100'
                                : m.sender_id === currentFan?.id
                                  ? 'bg-amber-500/10 border-amber-400/30 ml-4'
                                  : 'bg-slate-100 dark:bg-white/5 border-slate-200 dark:border-white/10 mr-4'
                            }`}
                          >
                            <div className="flex items-center justify-between text-[10px] font-black mb-0.5">
                              <span>
                                {m.sender_name}{' '}
                                {m.sender_role === 'artist' && '• Créateur de Contenu'}
                                {m.sender_role === 'admin' && '• Régulation Admin'}
                              </span>
                              {m.proposed_budget_cfa !== null && m.proposed_budget_cfa !== undefined && (
                                <span className="text-emerald-500 font-mono">
                                  Budget proposé : {m.proposed_budget_cfa.toLocaleString('fr-FR')} F
                                </span>
                              )}
                            </div>
                            <p className="text-slate-800 dark:text-gray-200">{m.content}</p>
                          </div>
                        ))
                      )}
                    </div>

                    {canChat ? (
                      <form onSubmit={(e) => handleSendMessage(e, r.id)} className="flex flex-col sm:flex-row gap-2">
                        <input
                          type="text"
                          value={msgText[r.id] || ''}
                          onChange={(e) => setMsgText((prev) => ({ ...prev, [r.id]: e.target.value }))}
                          placeholder="Discuter des conditions, horaires ou détails..."
                          className="flex-1 bg-slate-50 dark:bg-[#0B0B14] border border-slate-200 dark:border-white/15 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white"
                        />
                        {canEditBudget && (
                          <input
                            type="number"
                            min="0"
                            step="500"
                            value={msgBudget[r.id] || ''}
                            onChange={(e) => setMsgBudget((prev) => ({ ...prev, [r.id]: e.target.value }))}
                            placeholder="Nouveau budget (opt.)"
                            className="sm:w-40 bg-slate-50 dark:bg-[#0B0B14] border border-slate-200 dark:border-white/15 rounded-xl px-3 py-2 text-xs text-slate-900 dark:text-white font-mono"
                          />
                        )}
                        <button
                          type="submit"
                          className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center justify-center gap-1"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>Envoyer</span>
                        </button>
                      </form>
                    ) : (
                      <div className="p-2.5 rounded-xl bg-slate-100 dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 text-[11px] font-bold text-slate-600 dark:text-gray-300 flex items-center gap-2">
                        <Lock className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
                        <span>
                          {isFinalized
                            ? 'Service finalisé — Dossier archivé et verrouillé en lecture seule.'
                            : `Service non valide ou clôturé (${st.label}) — Dossier verrouillé en lecture seule.`}
                        </span>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
