import React, { useState, useEffect } from 'react';
import {
  ShieldCheck, Ban, CheckCircle2, RefreshCw, History, Users,
  Wallet, Search, AlertTriangle
} from 'lucide-react';
import {
  apiGetAdminPayouts,
  apiReviewAdminPayout,
  apiGetAdminUsers,
  apiSuspendUser,
  apiReactivateUser,
  apiGetAdminAuditLogs,
} from '../../api';

export default function AdminGovernanceTab() {
  const [payouts, setPayouts] = useState([]);
  const [users, setUsers] = useState([]);
  const [auditLogs, setAuditLogs] = useState([]);
  const [userSearch, setUserSearch] = useState('');
  const [suspendTargetId, setSuspendTargetId] = useState(null);
  const [suspendReason, setSuspendReason] = useState('');
  const [payoutNotes, setPayoutNotes] = useState({});
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState(null);

  const notify = (msg) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const loadAll = async (searchVal = userSearch) => {
    setLoading(true);
    try {
      const [pRes, uRes, lRes] = await Promise.all([
        apiGetAdminPayouts().catch(() => []),
        apiGetAdminUsers({ search: searchVal }).catch(() => []),
        apiGetAdminAuditLogs(60).catch(() => []),
      ]);
      setPayouts(Array.isArray(pRes) ? pRes : []);
      setUsers(Array.isArray(uRes) ? uRes : []);
      setAuditLogs(Array.isArray(lRes) ? lRes : []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll('');
  }, []);

  const handleReviewPayout = async (payoutId, action) => {
    try {
      await apiReviewAdminPayout(payoutId, action, (payoutNotes[payoutId] || '').trim());
      notify(
        action === 'approve'
          ? '💸 Retrait approuvé et exécuté avec succès.'
          : '↩️ Retrait refusé et montant recrédité au créateur de contenu.'
      );
      loadAll();
    } catch (err) {
      alert(err.message || 'Erreur lors du traitement du retrait');
    }
  };

  const handleSuspend = async (userId) => {
    const clean = suspendReason.trim();
    if (clean.length < 5) {
      alert('Veuillez préciser un motif (5 caractères minimum).');
      return;
    }
    try {
      await apiSuspendUser(userId, clean);
      setSuspendTargetId(null);
      setSuspendReason('');
      notify('🚫 Compte suspendu et sessions actives révoquées.');
      loadAll();
    } catch (err) {
      alert(err.message || 'Erreur lors de la suspension');
    }
  };

  const handleReactivate = async (userId) => {
    try {
      await apiReactivateUser(userId);
      notify('✅ Compte réactivé.');
      loadAll();
    } catch (err) {
      alert(err.message || 'Erreur lors de la réactivation');
    }
  };

  const pendingPayouts = payouts.filter((p) => p.status === 'pending');

  return (
    <div className="space-y-7 animate-in fade-in duration-300">
      {toast && (
        <div className="p-3.5 rounded-2xl bg-emerald-500/15 border border-emerald-400/40 text-emerald-300 text-xs font-bold">
          {toast}
        </div>
      )}

      {/* 1. Contrôle des Retraits en attente (>= 50 000 F CFA) */}
      <div className="bg-[#131320] border border-emerald-500/25 rounded-3xl p-6 space-y-4 shadow-xl">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h3 className="text-base font-black text-white flex items-center gap-2">
            <Wallet className="w-5 h-5 text-emerald-400" />
            <span>Approbation des Retraits Créateurs de Contenu (≥ 50 000 F CFA)</span>
          </h3>
          <button
            type="button"
            onClick={() => loadAll()}
            className="px-3 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-gray-200 flex items-center gap-1.5"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Actualiser</span>
          </button>
        </div>

        {pendingPayouts.length === 0 ? (
          <p className="text-xs text-gray-400 py-4 text-center bg-black/20 rounded-2xl border border-white/5">
            Aucun retrait en attente de validation financière.
          </p>
        ) : (
          <div className="space-y-3">
            {pendingPayouts.map((p) => (
              <div
                key={p.id}
                className="p-4 rounded-2xl bg-[#0D0D16] border border-amber-500/35 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-[10px] font-mono text-amber-300">{p.reference}</span>
                    <span className="px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 text-[10px] font-black uppercase">
                      EN ATTENTE VALIDATION ADMIN
                    </span>
                  </div>
                  <p className="text-sm font-black text-white">
                    {p.artist_name} — <span className="text-emerald-400">{Number(p.amount_cfa).toLocaleString('fr-FR')} F CFA</span>
                  </p>
                  <p className="text-xs text-gray-400 font-mono">
                    {p.operator?.toUpperCase()} • {p.destination_number}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={payoutNotes[p.id] || ''}
                    onChange={(e) => setPayoutNotes((prev) => ({ ...prev, [p.id]: e.target.value }))}
                    placeholder="Note de conformité (optionnel)..."
                    className="bg-black/40 border border-white/15 rounded-xl px-3 py-2 text-xs text-white"
                  />
                  <button
                    type="button"
                    onClick={() => handleReviewPayout(p.id, 'approve')}
                    className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-black flex items-center gap-1"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Approuver virement</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleReviewPayout(p.id, 'reject')}
                    className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black flex items-center gap-1"
                  >
                    <Ban className="w-3.5 h-3.5" />
                    <span>Refuser &amp; Recréditer</span>
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 2. Gouvernance & Suspension des Comptes */}
      <div className="bg-[#131320] border border-white/10 rounded-3xl p-6 space-y-4 shadow-xl">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <h3 className="text-base font-black text-white flex items-center gap-2">
            <Users className="w-5 h-5 text-purple-400" />
            <span>Contrôle des Comptes Utilisateurs ({users.length})</span>
          </h3>
          <form
            onSubmit={(e) => { e.preventDefault(); loadAll(userSearch); }}
            className="flex items-center gap-2"
          >
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={userSearch}
                onChange={(e) => setUserSearch(e.target.value)}
                placeholder="Nom, scène, email..."
                className="bg-[#0B0B14] border border-white/15 rounded-xl pl-8 pr-3 py-1.5 text-xs text-white"
              />
            </div>
            <button
              type="submit"
              className="px-3 py-1.5 rounded-xl bg-purple-600 text-white text-xs font-bold"
            >
              Rechercher
            </button>
          </form>
        </div>

        <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
          {users.map((u) => (
            <div
              key={u.id}
              className="p-3.5 rounded-2xl bg-[#0D0D16] border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-sm font-black text-white">{u.stage_name || u.display_name}</span>
                  <span className="px-2 py-0.5 rounded-full bg-white/10 text-[10px] font-bold uppercase text-gray-200">
                    {u.role}
                  </span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                    u.is_active ? 'bg-emerald-500/20 text-emerald-300' : 'bg-rose-500/20 text-rose-300'
                  }`}>
                    {u.is_active ? 'ACTIF' : 'SUSPENDU'}
                  </span>
                </div>
                <p className="text-[11px] text-gray-400">{u.email || u.phone_number}</p>
                {u.suspension_reason && (
                  <p className="text-[11px] text-rose-300 mt-1 flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3" />
                    <span>Motif : {u.suspension_reason}</span>
                  </p>
                )}
              </div>

              {u.role !== 'super_admin' && (
                <div className="flex flex-col items-end gap-2">
                  {u.is_active ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSuspendTargetId(suspendTargetId === u.id ? null : u.id);
                        setSuspendReason('');
                      }}
                      className="px-3 py-1.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/35 text-rose-300 text-xs font-bold"
                    >
                      Suspendre
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleReactivate(u.id)}
                      className="px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/35 text-emerald-300 text-xs font-bold"
                    >
                      Réactiver
                    </button>
                  )}

                  {suspendTargetId === u.id && (
                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        value={suspendReason}
                        onChange={(e) => setSuspendReason(e.target.value)}
                        placeholder="Motif de suspension..."
                        className="bg-black/50 border border-rose-400/40 rounded-xl px-2.5 py-1 text-xs text-white"
                      />
                      <button
                        type="button"
                        onClick={() => handleSuspend(u.id)}
                        className="px-2.5 py-1 rounded-xl bg-rose-600 text-white text-xs font-black"
                      >
                        Valider
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* 3. Journal d'Audit Immuable */}
      <div className="bg-[#131320] border border-white/10 rounded-3xl p-6 space-y-4 shadow-xl">
        <h3 className="text-base font-black text-white flex items-center gap-2">
          <History className="w-5 h-5 text-amber-400" />
          <span>Journal d'Audit des Actions Administratives</span>
        </h3>

        {auditLogs.length === 0 ? (
          <p className="text-xs text-gray-400 text-center py-4">Aucune action enregistrée pour le moment.</p>
        ) : (
          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {auditLogs.map((log) => (
              <div
                key={log.id}
                className="p-3 rounded-2xl bg-[#0D0D16] border border-white/5 flex items-center justify-between gap-3 text-xs"
              >
                <div>
                  <span className="font-black text-purple-300 uppercase">{log.action}</span>{' '}
                  <span className="text-gray-400">sur</span>{' '}
                  <span className="font-mono text-gray-200">{log.target_type}:{log.target_id.slice(0, 8)}</span>
                  {log.reason && <p className="text-[11px] text-gray-300 mt-0.5">{log.reason}</p>}
                </div>
                <div className="text-right text-[10px] text-gray-400 flex-shrink-0">
                  <div className="font-bold text-gray-200">{log.admin_name}</div>
                  <div>{log.created_at ? new Date(log.created_at).toLocaleString('fr-FR') : ''}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
