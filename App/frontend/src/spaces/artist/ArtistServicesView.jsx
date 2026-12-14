import React, { useState, useEffect } from 'react';
import {
  Briefcase, Calendar, MapPin, DollarSign, MessageCircle, Send,
  CheckCircle2, XCircle, Clock, ShieldAlert, RefreshCw, Lock, PackageCheck
} from 'lucide-react';
import {
  apiGetMyServiceRequests,
  apiRespondServiceRequest,
  apiSendServiceMessage,
  apiDeliverService,
} from '../../api';

const STATUS_META = {
  pending: { label: 'Nouvelle demande', cls: 'bg-amber-500/15 text-amber-300 border-amber-400/40', icon: Clock },
  negotiating: { label: 'En négociation', cls: 'bg-sky-500/15 text-sky-300 border-sky-400/40', icon: MessageCircle },
  accepted: { label: 'Acceptée ✅', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/40', icon: CheckCircle2 },
  declined: { label: 'Refusée', cls: 'bg-rose-500/15 text-rose-300 border-rose-400/40', icon: XCircle },
  cancelled: { label: 'Annulée par le fan', cls: 'bg-white/10 text-gray-300 border-white/15', icon: XCircle },
  blocked_admin: { label: 'Suspendue (Admin)', cls: 'bg-rose-600/20 text-rose-300 border-rose-500/50', icon: ShieldAlert },
};

export default function ArtistServicesView({ currentUser, onPendingCountChange }) {
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [responseNotes, setResponseNotes] = useState({});
  const [counterBudgets, setCounterBudgets] = useState({});
  const [counterTerms, setCounterTerms] = useState({});
  const [expandedId, setExpandedId] = useState(null);
  const [chatInputs, setChatInputs] = useState({});
  const [deliveryNotes, setDeliveryNotes] = useState({});
  const [deliveryUrls, setDeliveryUrls] = useState({});
  const [toast, setToast] = useState(null);

  const syncCounts = (list) => {
    if (onPendingCountChange) {
      const cnt = (list || []).filter((r) =>
        ['pending', 'negotiating'].includes(r.status)
      ).length;
      onPendingCountChange(cnt);
    }
  };

  const loadRequests = async () => {
    setLoading(true);
    try {
      const res = await apiGetMyServiceRequests();
      const list = Array.isArray(res) ? res : [];
      setRequests(list);
      syncCounts(list);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRequests();
  }, []);

  const showToast = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const handleDecision = async (reqId, statusValue) => {
    const rawBudget = counterBudgets[reqId];
    const parsedBudget =
      rawBudget !== undefined && rawBudget !== '' ? parseFloat(rawBudget) : null;
    try {
      const updated = await apiRespondServiceRequest(reqId, {
        status: statusValue,
        artist_response_note: (responseNotes[reqId] || '').trim() || null,
        proposed_budget_cfa: parsedBudget,
        terms_conditions: (counterTerms[reqId] || '').trim() || null,
      });
      const next = requests.map((r) => (r.id === reqId ? updated : r));
      setRequests(next);
      syncCounts(next);
      setResponseNotes((prev) => ({ ...prev, [reqId]: '' }));
      showToast(
        statusValue === 'accepted'
          ? '✅ Service accepté ! Les détails sont confirmés au fan et à l’administration.'
          : statusValue === 'negotiating'
            ? '💬 Contre-proposition envoyée au fan.'
            : 'Demande refusée.'
      );
    } catch (err) {
      alert(err.message || 'Action impossible');
    }
  };

  const handleSendChat = async (e, reqId) => {
    e.preventDefault();
    const content = (chatInputs[reqId] || '').trim();
    if (!content) return;
    try {
      const sent = await apiSendServiceMessage(reqId, { content });
      setRequests((prev) =>
        prev.map((r) =>
          r.id === reqId
            ? { ...r, messages: [...(r.messages || []), sent] }
            : r
        )
      );
      setChatInputs((prev) => ({ ...prev, [reqId]: '' }));
    } catch (err) {
      alert(err.message || "Erreur d'envoi");
    }
  };

  const handleDeliver = async (reqId) => {
    const note = (deliveryNotes[reqId] || '').trim();
    const url = (deliveryUrls[reqId] || '').trim();
    if (!note && !url) {
      alert('Renseignez un message de livraison ou un lien/média.');
      return;
    }
    try {
      const updated = await apiDeliverService(reqId, {
        delivery_note: note || null,
        delivery_media_url: url || null,
      });
      setRequests((prev) => prev.map((r) => (r.id === reqId ? updated : r)));
      showToast('📦 Prestation marquée comme livrée ! Le fan a été notifié.');
    } catch (err) {
      alert(err.message || 'Livraison impossible');
    }
  };

  const pendingCount = requests.filter((r) => ['pending', 'negotiating'].includes(r.status)).length;
  const acceptedCount = requests.filter((r) => r.status === 'accepted').length;

  return (
    <div className="space-y-6">
      {toast && (
        <div className="fixed top-20 left-1/2 -translate-x-1/2 z-50 bg-gradient-to-r from-emerald-600 to-teal-500 text-white text-xs font-black px-5 py-3 rounded-full shadow-2xl border border-emerald-300/40">
          {toast}
        </div>
      )}

      {/* Header */}
      <div className="rounded-3xl p-5 sm:p-6 bg-gradient-to-r from-[#1E1428] via-[#171322] to-[#12121A] border border-amber-500/25 shadow-2xl space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <span className="p-2 rounded-xl bg-amber-500/20 border border-amber-400/35 text-amber-300">
                <Briefcase className="w-5 h-5" />
              </span>
              <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                Demandes de Services Personnalisés
              </h2>
            </div>
            <p className="text-xs text-gray-300 mt-1 max-w-2xl">
              Dédicaces d&apos;anniversaire, shows privés et prestations sur-mesure demandées par vos fans. Négociez les modalités, acceptez ou refusez librement sous contrôle réglementaire CDAR.
            </p>
          </div>

          <button
            type="button"
            onClick={loadRequests}
            className="self-start sm:self-center px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-bold text-gray-200 flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Actualiser</span>
          </button>
        </div>

        <div className="grid grid-cols-3 gap-3">
          <div className="p-3 rounded-2xl bg-white/[0.04] border border-amber-400/25">
            <span className="text-[10px] font-bold text-amber-300 uppercase block">À traiter</span>
            <span className="text-xl font-black text-white">{pendingCount}</span>
          </div>
          <div className="p-3 rounded-2xl bg-white/[0.04] border border-emerald-400/25">
            <span className="text-[10px] font-bold text-emerald-300 uppercase block">Acceptées</span>
            <span className="text-xl font-black text-white">{acceptedCount}</span>
          </div>
          <div className="p-3 rounded-2xl bg-white/[0.04] border border-purple-400/25">
            <span className="text-[10px] font-bold text-purple-300 uppercase block">Total reçues</span>
            <span className="text-xl font-black text-white">{requests.length}</span>
          </div>
        </div>
      </div>

      {/* Liste */}
      {loading ? (
        <div className="py-12 text-center text-xs text-gray-400">
          Chargement des demandes de services...
        </div>
      ) : requests.length === 0 ? (
        <div className="rounded-3xl p-10 bg-white/[0.03] border border-white/10 text-center space-y-2">
          <Briefcase className="w-8 h-8 text-amber-400 mx-auto" />
          <p className="text-sm font-bold text-white">Aucune demande de service reçue</p>
          <p className="text-xs text-gray-400">
            Lorsqu&apos;un fan sollicitera une dédicace ou un show privé, sa proposition apparaîtra ici.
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
                  cls: 'bg-emerald-500/20 text-emerald-200 border-emerald-400/50',
                  icon: CheckCircle2,
                }
              : STATUS_META[r.status] || STATUS_META.pending;
            const StIcon = st.icon;
            const isExpanded = expandedId === r.id;
            const canDecide = !isLocked && ['pending', 'negotiating'].includes(r.status);

            return (
              <div
                key={r.id}
                className={`rounded-3xl p-5 bg-[#131320] border shadow-xl space-y-4 transition-all ${
                  isFinalized
                    ? 'border-emerald-500/35'
                    : isInvalidOrClosed
                      ? 'border-white/10 opacity-80'
                      : 'border-white/15'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-purple-600 to-amber-500 flex items-center justify-center text-white font-black text-sm flex-shrink-0">
                      {(r.fan_name || 'F')[0]?.toUpperCase()}
                    </div>
                    <div className="min-w-0">
                      <span className="text-[10px] font-black uppercase text-amber-400 block">
                        {r.service_type} • {r.reference}
                      </span>
                      <h3 className="text-base font-black text-white truncate">{r.title}</h3>
                      <p className="text-xs text-gray-300">
                        Demandé par <strong className="text-white">{r.fan_name}</strong> ({r.fan_country || 'CI'})
                      </p>
                    </div>
                  </div>

                  <span className={`px-3 py-1 rounded-full text-[10px] font-black border flex items-center gap-1 ${st.cls}`}>
                    <StIcon className="w-3 h-3" />
                    <span>{st.label}</span>
                  </span>
                </div>

                <p className="text-xs text-gray-200 bg-white/[0.03] p-3.5 rounded-2xl border border-white/10 leading-relaxed">
                  {r.description}
                </p>

                <div className="flex flex-wrap gap-2 text-[11px]">
                  <span className="px-2.5 py-1 rounded-xl bg-emerald-500/15 border border-emerald-400/35 text-emerald-300 font-black flex items-center gap-1">
                    <DollarSign className="w-3 h-3" />
                    <span>Budget : {(r.proposed_budget_cfa || 0).toLocaleString('fr-FR')} F CFA</span>
                  </span>
                  {r.event_date && (
                    <span className="px-2.5 py-1 rounded-xl bg-white/5 border border-white/10 text-gray-200 flex items-center gap-1">
                      <Calendar className="w-3 h-3 text-amber-400" />
                      <span>{r.event_date}</span>
                    </span>
                  )}
                  {r.event_location && (
                    <span className="px-2.5 py-1 rounded-xl bg-white/5 border border-white/10 text-gray-200 flex items-center gap-1">
                      <MapPin className="w-3 h-3 text-purple-300" />
                      <span>{r.event_location}</span>
                    </span>
                  )}
                </div>

                {r.terms_conditions && (
                  <p className="text-[11px] text-gray-300">
                    <strong className="text-white">Modalités actuelles :</strong> {r.terms_conditions}
                  </p>
                )}

                {r.admin_note && (
                  <div className="p-2.5 rounded-xl bg-purple-500/15 border border-purple-400/35 text-[11px] text-purple-200 flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 text-purple-300 flex-shrink-0" />
                    <span><strong>Note Admin CDAR :</strong> {r.admin_note}</span>
                  </div>
                )}

                {/* Séquestre & Livraison de la Prestation */}
                {r.status === 'accepted' && (
                  <div className="p-4 rounded-2xl bg-black/30 border border-emerald-500/25 space-y-3 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-black text-emerald-300 flex items-center gap-1.5">
                        <Lock className="w-3.5 h-3.5" />
                        {r.payment_status === 'released' || isFinalized
                          ? '✅ Paiement libéré dans votre portefeuille — Service finalisé 🔒'
                          : r.payment_status === 'disputed'
                            ? '⚠️ Litige en cours — Séquestre gelé pour arbitrage Admin'
                            : r.payment_status === 'escrowed'
                              ? `🔒 ${Number(r.escrow_amount_cfa || 0).toLocaleString('fr-FR')} F CFA sécurisés en séquestre CDAR`
                              : '⏳ En attente du dépôt séquestre par le fan'}
                      </span>
                    </div>

                    {r.delivered_at ? (
                      <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 space-y-1">
                        <p className="font-bold text-emerald-200 flex items-center gap-1.5">
                          <PackageCheck className="w-4 h-4" />
                          <span>Livraison envoyée au fan</span>
                        </p>
                        {r.delivery_note && <p className="text-gray-200">{r.delivery_note}</p>}
                        {r.delivery_media_url && (
                          <p className="text-[11px] text-amber-300 truncate">📎 {r.delivery_media_url}</p>
                        )}
                      </div>
                    ) : !isLocked && r.payment_status !== 'disputed' ? (
                      <div className="space-y-2">
                        <input
                          type="text"
                          value={deliveryNotes[r.id] || ''}
                          onChange={(e) => setDeliveryNotes((prev) => ({ ...prev, [r.id]: e.target.value }))}
                          placeholder="Message de livraison (ex: Voici votre dédicace vidéo !)"
                          className="w-full bg-[#0B0B14] border border-white/15 rounded-xl px-3 py-2 text-xs text-white"
                        />
                        <div className="flex flex-col sm:flex-row gap-2">
                          <input
                            type="text"
                            value={deliveryUrls[r.id] || ''}
                            onChange={(e) => setDeliveryUrls((prev) => ({ ...prev, [r.id]: e.target.value }))}
                            placeholder="Lien vidéo/audio ou référence (optionnel)"
                            className="flex-1 bg-[#0B0B14] border border-white/15 rounded-xl px-3 py-2 text-xs text-white"
                          />
                          <button
                            type="button"
                            onClick={() => handleDeliver(r.id)}
                            className="px-4 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-500 text-white font-black text-xs hover:brightness-110 flex items-center justify-center gap-1.5"
                          >
                            <PackageCheck className="w-3.5 h-3.5" />
                            <span>Livrer la prestation</span>
                          </button>
                        </div>
                      </div>
                    ) : null}
                  </div>
                )}

                {/* Contrôles de décision Créateur de Contenu */}
                {canDecide && (
                  <div className="p-4 rounded-2xl bg-black/30 border border-white/10 space-y-3">
                    <span className="text-[11px] font-black uppercase tracking-wider text-amber-300 block">
                      Répondre ou négocier les modalités
                    </span>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <input
                        type="number"
                        min="0"
                        step="500"
                        value={counterBudgets[r.id] || ''}
                        onChange={(e) => setCounterBudgets((prev) => ({ ...prev, [r.id]: e.target.value }))}
                        placeholder={`Contre-tarif (actuel : ${r.proposed_budget_cfa || 0} F)`}
                        className="bg-[#0B0B14] border border-white/15 rounded-xl px-3 py-2 text-xs text-white font-mono"
                      />
                      <input
                        type="text"
                        value={counterTerms[r.id] || ''}
                        onChange={(e) => setCounterTerms((prev) => ({ ...prev, [r.id]: e.target.value }))}
                        placeholder="Conditions / délais proposés (optionnel)"
                        className="bg-[#0B0B14] border border-white/15 rounded-xl px-3 py-2 text-xs text-white"
                      />
                    </div>

                    <input
                      type="text"
                      value={responseNotes[r.id] || ''}
                      onChange={(e) => setResponseNotes((prev) => ({ ...prev, [r.id]: e.target.value }))}
                      placeholder="Message pour le fan (ex : Disponible le samedi à partir de 19h)..."
                      className="w-full bg-[#0B0B14] border border-white/15 rounded-xl px-3 py-2 text-xs text-white"
                    />

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => handleDecision(r.id, 'accepted')}
                        className="flex-1 py-2 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs"
                      >
                        Accepter le service ✅
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDecision(r.id, 'negotiating')}
                        className="py-2 px-3 rounded-xl bg-sky-600/80 hover:bg-sky-500 text-white font-black text-xs"
                      >
                        Négocier modalités 💬
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDecision(r.id, 'declined')}
                        className="py-2 px-4 rounded-xl bg-white/10 hover:bg-rose-500/25 text-gray-200 hover:text-rose-200 font-bold text-xs"
                      >
                        Refuser ❌
                      </button>
                    </div>
                  </div>
                )}

                {/* Fil de discussion */}
                <div className="pt-2 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => setExpandedId(isExpanded ? null : r.id)}
                    className="text-xs font-bold text-amber-300 hover:underline flex items-center gap-1.5"
                  >
                    <MessageCircle className="w-3.5 h-3.5" />
                    <span>Discussion complète ({(r.messages || []).length})</span>
                  </button>

                  {isExpanded && (
                    <div className="mt-3 space-y-2.5">
                      <div className="space-y-1.5 max-h-48 overflow-y-auto">
                        {(r.messages || []).map((m) => (
                          <div
                            key={m.id}
                            className={`p-2.5 rounded-2xl text-xs border ${
                              m.sender_role === 'admin'
                                ? 'bg-purple-500/15 border-purple-400/40'
                                : m.sender_id === currentUser?.id
                                  ? 'bg-amber-500/15 border-amber-400/30 ml-4'
                                  : 'bg-white/5 border-white/10 mr-4'
                            }`}
                          >
                            <div className="flex items-center justify-between text-[10px] font-black mb-0.5 text-white">
                              <span>
                                {m.sender_name} {m.sender_role === 'admin' && '• Régulation Admin'}
                              </span>
                              {m.proposed_budget_cfa !== null && m.proposed_budget_cfa !== undefined && (
                                <span className="text-emerald-300 font-mono">
                                  Tarif : {m.proposed_budget_cfa.toLocaleString('fr-FR')} F
                                </span>
                              )}
                            </div>
                            <p className="text-gray-200">{m.content}</p>
                          </div>
                        ))}
                      </div>

                      {!isLocked ? (
                        <form onSubmit={(e) => handleSendChat(e, r.id)} className="flex items-center gap-2">
                          <input
                            type="text"
                            value={chatInputs[r.id] || ''}
                            onChange={(e) => setChatInputs((prev) => ({ ...prev, [r.id]: e.target.value }))}
                            placeholder="Écrire au fan..."
                            className="flex-1 bg-[#0B0B14] border border-white/15 rounded-xl px-3 py-2 text-xs text-white"
                          />
                          <button
                            type="submit"
                            className="px-3.5 py-2 rounded-xl bg-amber-500 text-slate-950 font-black text-xs"
                          >
                            <Send className="w-3.5 h-3.5" />
                          </button>
                        </form>
                      ) : (
                        <div className="p-2.5 rounded-xl bg-white/[0.04] border border-white/10 text-[11px] font-bold text-gray-300 flex items-center gap-2">
                          <Lock className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
                          <span>
                            {isFinalized
                              ? 'Service finalisé — Prestation terminée et verrouillée en lecture seule.'
                              : 'Service clôturé ou non valide — Dossier verrouillé en lecture seule.'}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
