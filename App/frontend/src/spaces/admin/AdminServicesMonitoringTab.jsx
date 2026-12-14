import React, { useState, useEffect } from 'react';
import {
  ShieldAlert, CheckCircle2, AlertTriangle, Ban, MessageCircle,
  DollarSign, Calendar, MapPin, RefreshCw, Bell, Lock
} from 'lucide-react';
import { apiGetAdminServiceRequests, apiRegulateServiceRequest } from '../../api';

export default function AdminServicesMonitoringTab({ onUnreviewedChange }) {
  const [data, setData] = useState({
    total_count: 0,
    unreviewed_count: 0,
    pending_count: 0,
    accepted_count: 0,
    blocked_count: 0,
    items: [],
  });
  const [statusFilter, setStatusFilter] = useState('all');
  const [notes, setNotes] = useState({});
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState(null);

  const loadData = async (filter = statusFilter) => {
    setLoading(true);
    try {
      const res = await apiGetAdminServiceRequests(filter);
      if (res) {
        setData(res);
        if (onUnreviewedChange) onUnreviewedChange(res.unreviewed_count || 0);
      }
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData(statusFilter);
  }, [statusFilter]);

  const handleRegulate = async (requestId, action) => {
    try {
      await apiRegulateServiceRequest(requestId, {
        action,
        admin_note: (notes[requestId] || '').trim() || null,
      });
      setNotes((prev) => ({ ...prev, [requestId]: '' }));
      setToast(
        action === 'block'
          ? '🚫 Service suspendu pour non-conformité.'
          : action === 'warn'
            ? '⚠️ Avertissement réglementaire enregistré.'
            : action === 'force_release'
              ? '⚖️ Séquestre libéré en faveur du créateur de contenu.'
              : action === 'force_refund'
                ? '↩️ Remboursement intégral accordé au fan.'
                : '✅ Conformité validée et marquée vérifiée.'
      );
      setTimeout(() => setToast(null), 4000);
      loadData(statusFilter);
    } catch (err) {
      alert(err.message || 'Erreur de régulation');
    }
  };

  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {toast && (
        <div className="p-3.5 rounded-2xl bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 text-xs font-bold">
          {toast}
        </div>
      )}

      {/* Alerte nouvelles activités à contrôler */}
      {data.unreviewed_count > 0 && (
        <div className="p-4 rounded-2xl bg-gradient-to-r from-amber-500/20 via-orange-500/15 to-rose-500/15 border border-amber-400/40 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-amber-200 text-xs font-bold">
            <Bell className="w-5 h-5 text-amber-400 animate-bounce" />
            <span>
              <strong>{data.unreviewed_count} proposition(s) ou mise à jour de service</strong> en attente de contrôle réglementaire Admin.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setStatusFilter('unreviewed')}
            className="px-3.5 py-1.5 rounded-xl bg-amber-500 text-slate-950 font-black text-xs"
          >
            Filtrer à vérifier
          </button>
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="p-4 rounded-2xl bg-[#14141E] border border-white/10">
          <span className="text-[10px] font-bold uppercase text-gray-400 block">Total Services</span>
          <span className="text-2xl font-black text-white">{data.total_count}</span>
        </div>
        <div className="p-4 rounded-2xl bg-[#1A1424] border border-amber-400/30">
          <span className="text-[10px] font-bold uppercase text-amber-300 block">À contrôler</span>
          <span className="text-2xl font-black text-amber-300">{data.unreviewed_count}</span>
        </div>
        <div className="p-4 rounded-2xl bg-[#11201A] border border-emerald-400/30">
          <span className="text-[10px] font-bold uppercase text-emerald-300 block">Acceptés</span>
          <span className="text-2xl font-black text-emerald-300">{data.accepted_count}</span>
        </div>
        <div className="p-4 rounded-2xl bg-[#221118] border border-rose-400/30">
          <span className="text-[10px] font-bold uppercase text-rose-300 block">Suspendus</span>
          <span className="text-2xl font-black text-rose-300">{data.blocked_count}</span>
        </div>
      </div>

      {/* Filtres */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'all', label: 'Tous' },
            { id: 'unreviewed', label: `À contrôler (${data.unreviewed_count})` },
            { id: 'pending', label: 'En attente' },
            { id: 'negotiating', label: 'En négociation' },
            { id: 'accepted', label: 'Acceptés' },
            { id: 'blocked_admin', label: 'Suspendus' },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => setStatusFilter(f.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-black border transition-all ${
                statusFilter === f.id
                  ? 'bg-purple-600 text-white border-purple-400'
                  : 'bg-white/5 border-white/10 text-gray-300 hover:text-white'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => loadData(statusFilter)}
          className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/10 text-xs font-bold text-gray-200 flex items-center gap-1.5"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Actualiser</span>
        </button>
      </div>

      {/* Liste supervision */}
      {loading ? (
        <div className="py-12 text-center text-xs text-gray-400">
          Chargement du registre des prestations...
        </div>
      ) : (data.items || []).length === 0 ? (
        <div className="p-10 rounded-3xl bg-[#14141E] border border-white/10 text-center text-xs text-gray-400">
          Aucune demande de service dans ce filtre.
        </div>
      ) : (
        <div className="space-y-4">
          {data.items.map((r) => (
            <div
              key={r.id}
              className={`rounded-3xl p-5 bg-[#131320] border space-y-3 ${
                !r.admin_reviewed ? 'border-amber-400/50 shadow-lg' : 'border-white/10'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] font-black uppercase text-amber-400">
                      {r.reference} • {r.service_type}
                    </span>
                    {!r.admin_reviewed && (
                      <span className="px-2 py-0.5 rounded-full bg-amber-500 text-slate-950 text-[9px] font-black uppercase">
                        Nouveau / À vérifier
                      </span>
                    )}
                  </div>
                  <h4 className="text-base font-black text-white mt-0.5">{r.title}</h4>
                  <p className="text-xs text-gray-300">
                    Fan : <strong className="text-white">{r.fan_name}</strong> → Créateur de Contenu :{' '}
                    <strong className="text-amber-300">{r.artist_name}</strong>
                  </p>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  {(r.completed_at || r.payment_status === 'released') && (
                    <span className="px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/50 text-emerald-200 text-[10px] font-black uppercase flex items-center gap-1">
                      <Lock className="w-3 h-3" />
                      <span>Service Finalisé</span>
                    </span>
                  )}
                  {(['cancelled', 'declined', 'blocked_admin'].includes(r.status) || r.payment_status === 'refunded') && (
                    <span className="px-2.5 py-1 rounded-full bg-slate-500/20 border border-white/20 text-gray-300 text-[10px] font-black uppercase flex items-center gap-1">
                      <Lock className="w-3 h-3" />
                      <span>Clôturé / Verrouillé</span>
                    </span>
                  )}
                  {r.payment_status && r.payment_status !== 'unpaid' && (
                    <span className={`px-2.5 py-1 rounded-full border text-[10px] font-black uppercase ${
                      r.payment_status === 'disputed'
                        ? 'bg-rose-500/20 border-rose-400/50 text-rose-200 animate-pulse'
                        : r.payment_status === 'escrowed'
                          ? 'bg-amber-500/20 border-amber-400/40 text-amber-200'
                          : r.payment_status === 'released'
                            ? 'bg-emerald-500/20 border-emerald-400/40 text-emerald-200'
                            : 'bg-sky-500/20 border-sky-400/40 text-sky-200'
                    }`}>
                      Séquestre : {r.payment_status}
                    </span>
                  )}
                  <span className="px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[10px] font-black uppercase text-gray-200">
                    Statut : {r.status}
                  </span>
                </div>
              </div>

              <p className="text-xs text-gray-200 bg-black/25 p-3 rounded-2xl border border-white/5">
                {r.description}
              </p>

              <div className="flex flex-wrap gap-2 text-[11px]">
                <span className="px-2.5 py-1 rounded-xl bg-emerald-500/15 border border-emerald-400/30 text-emerald-300 font-bold flex items-center gap-1">
                  <DollarSign className="w-3 h-3" />
                  <span>{(r.proposed_budget_cfa || 0).toLocaleString('fr-FR')} F CFA</span>
                </span>
                {r.event_date && (
                  <span className="px-2.5 py-1 rounded-xl bg-white/5 border border-white/10 text-gray-300 flex items-center gap-1">
                    <Calendar className="w-3 h-3" />
                    <span>{r.event_date}</span>
                  </span>
                )}
                {r.event_location && (
                  <span className="px-2.5 py-1 rounded-xl bg-white/5 border border-white/10 text-gray-300 flex items-center gap-1">
                    <MapPin className="w-3 h-3" />
                    <span>{r.event_location}</span>
                  </span>
                )}
                <span className="px-2.5 py-1 rounded-xl bg-white/5 border border-white/10 text-gray-300 flex items-center gap-1">
                  <MessageCircle className="w-3 h-3" />
                  <span>{(r.messages || []).length} échange(s)</span>
                </span>
              </div>

              {r.terms_conditions && (
                <p className="text-[11px] text-gray-300">
                  <strong>Modalités :</strong> {r.terms_conditions}
                </p>
              )}

              {r.dispute_reason && (
                <p className="text-[11px] text-rose-200 bg-rose-500/15 border border-rose-400/35 rounded-xl px-3 py-2">
                  <strong>⚠️ Litige signalé :</strong> {r.dispute_reason}
                </p>
              )}

              {r.admin_note && (
                <p className="text-[11px] text-purple-300 bg-purple-500/10 border border-purple-400/25 rounded-xl px-3 py-1.5">
                  <strong>Dernière note Admin :</strong> {r.admin_note}
                </p>
              )}

              {(r.completed_at ||
                r.payment_status === 'released' ||
                r.payment_status === 'refunded' ||
                ['cancelled', 'declined', 'blocked_admin'].includes(r.status)) ? (
                <div className="pt-2 border-t border-white/10">
                  <div className="p-2.5 rounded-xl bg-white/[0.04] border border-white/10 text-[11px] font-bold text-gray-300 flex items-center gap-2">
                    <Lock className="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" />
                    <span>
                      {(r.completed_at || r.payment_status === 'released')
                        ? 'Service finalisé — Dossier clôturé et verrouillé en lecture seule.'
                        : 'Service non valide ou clôturé — Dossier verrouillé en lecture seule.'}
                    </span>
                  </div>
                </div>
              ) : (
                <div className="pt-2 border-t border-white/10 flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={notes[r.id] || ''}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [r.id]: e.target.value }))}
                    placeholder="Observation / motif d'arbitrage Admin (optionnel)..."
                    className="flex-1 min-w-[200px] bg-[#0B0B14] border border-white/15 rounded-xl px-3 py-2 text-xs text-white"
                  />
                  {['escrowed', 'disputed'].includes(r.payment_status) && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleRegulate(r.id, 'force_release')}
                        className="px-3 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white font-black text-xs flex items-center justify-center gap-1"
                      >
                        <span>⚖️ Libérer Créateur de Contenu</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRegulate(r.id, 'force_refund')}
                        className="px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-black text-xs flex items-center justify-center gap-1"
                      >
                        <span>↩️ Rembourser Fan</span>
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    onClick={() => handleRegulate(r.id, 'approve_compliance')}
                    className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-black text-xs flex items-center justify-center gap-1"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Valider conformité</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRegulate(r.id, 'warn')}
                    className="px-3 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-black text-xs flex items-center justify-center gap-1"
                  >
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Avertir</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleRegulate(r.id, 'block')}
                    className="px-3 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-black text-xs flex items-center justify-center gap-1"
                  >
                    <Ban className="w-3.5 h-3.5" />
                    <span>Suspendre</span>
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
