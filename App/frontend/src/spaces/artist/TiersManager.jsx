import React, { useState, useEffect } from 'react';
import {
  Sparkles, Save, CheckCircle2, Crown, Shield, Star, Calculator,
  Plus, Minus, Calendar, Percent, Tag
} from 'lucide-react';
import { apiUpdateMyTiers, apiGetArtistTiers } from '../../api';

const roundCfa = (amount, step = 50) => {
  if (!amount || amount <= 0) return 0;
  return Math.max(step, Math.round(amount / step) * step);
};

const defaultDaily = (monthly) => Math.max(200, roundCfa((Number(monthly) || 0) * 0.05, 50));

const buildInitialTierState = (monthly, description) => ({
  price_cfa: monthly,
  description,
  daily_enabled: true,
  daily_price_cfa: defaultDaily(monthly),
  quarterly_enabled: true,
  quarterly_discount_percent: 10,
  yearly_enabled: true,
  yearly_discount_percent: 20,
});

const TIER_DEFINITIONS = [
  {
    key: 'simple',
    title: '1. Fan Simple',
    badge: 'Standard',
    description: 'Accès au flux de base, stories et publications réservées aux membres abonnés.',
    saveDescription: 'Accès publications abonnés standard',
    icon: Shield,
    presets: [2000, 3000, 5000],
    step: 500,
    cardCls:
      'bg-slate-50 dark:bg-[#0E0E18] border border-slate-200 dark:border-white/10 hover:border-slate-300 dark:hover:border-white/20',
    titleCls: 'text-slate-800 dark:text-gray-200',
    badgeCls: 'text-slate-500 dark:text-gray-400 bg-slate-200 dark:bg-white/5',
    btnCls: 'bg-slate-200 dark:bg-white/10 hover:bg-slate-300 dark:hover:bg-white/20 text-slate-700 dark:text-white',
    inputBorderCls: 'border-slate-200 dark:border-white/10 focus:border-[#FF7A00]',
    presetActiveCls: 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 font-black',
    presetInactiveCls: 'bg-slate-200/60 dark:bg-white/5 text-slate-600 dark:text-gray-400 hover:text-slate-900 dark:hover:text-white',
    accentTextCls: 'text-emerald-600 dark:text-emerald-400',
  },
  {
    key: 'vip',
    title: '2. Fan VIP',
    badge: 'Idéal',
    popularLabel: '⭐ Plus Populaire',
    description: 'Publications exclusives + Replays des lives pendant 48h + Notes vocales privées.',
    saveDescription: 'Accès publications + replays lives 48h + vocal',
    icon: Crown,
    presets: [5000, 10000, 15000],
    step: 1000,
    cardCls:
      'bg-gradient-to-b from-amber-500/10 via-amber-500/5 to-transparent dark:from-[#261E0F] dark:to-[#161208] border-2 border-amber-500/50 shadow-amber-500/10 ring-1 ring-amber-400/30',
    titleCls: 'text-amber-600 dark:text-amber-400',
    badgeCls: 'text-amber-600 dark:text-amber-400 bg-amber-500/15 border border-amber-500/30',
    btnCls: 'bg-amber-500/20 hover:bg-amber-500/30 text-amber-700 dark:text-amber-300',
    inputBorderCls: 'border-amber-500/40 focus:border-amber-400',
    presetActiveCls: 'bg-amber-500 text-black font-black shadow-sm',
    presetInactiveCls: 'bg-amber-500/10 text-amber-700 dark:text-amber-300 hover:bg-amber-500/20',
    accentTextCls: 'text-amber-700 dark:text-amber-300',
  },
  {
    key: 'super_fan',
    title: '3. Super Fan',
    badge: 'Privilège',
    description: 'Accès total + Badge doré exclusif en live + Messagerie vidéo & dédicace annuelle.',
    saveDescription: 'Accès total + badge exclusif + messagerie vidéo',
    icon: Star,
    presets: [15000, 25000, 50000],
    step: 2500,
    cardCls:
      'bg-gradient-to-b from-purple-500/10 via-purple-500/5 to-transparent dark:from-[#24122C] dark:to-[#140A1A] border-2 border-purple-500/40 shadow-purple-500/10',
    titleCls: 'text-purple-600 dark:text-purple-300',
    badgeCls: 'text-purple-600 dark:text-purple-300 bg-purple-500/15 border border-purple-500/30',
    btnCls: 'bg-purple-500/20 hover:bg-purple-500/30 text-purple-700 dark:text-purple-300',
    inputBorderCls: 'border-purple-500/40 focus:border-purple-400',
    presetActiveCls: 'bg-purple-600 text-white font-black shadow-sm',
    presetInactiveCls: 'bg-purple-500/10 text-purple-700 dark:text-purple-300 hover:bg-purple-500/20',
    accentTextCls: 'text-purple-700 dark:text-purple-300',
  },
];

export default function TiersManager({ currentUser }) {
  const [tiersMap, setTiersMap] = useState({
    simple: buildInitialTierState(5000, 'Accès publications abonnés standard'),
    vip: buildInitialTierState(10000, 'Accès publications + replays lives 48h + vocal'),
    super_fan: buildInitialTierState(25000, 'Accès total + badge exclusif + messagerie vidéo'),
  });
  const [isSaving, setIsSaving] = useState(false);
  const [savedSuccess, setSavedSuccess] = useState(false);

  useEffect(() => {
    if (currentUser?.id) {
      apiGetArtistTiers(currentUser.id)
        .then((tiers) => {
          if (Array.isArray(tiers) && tiers.length > 0) {
            setTiersMap((prev) => {
              const next = { ...prev };
              tiers.forEach((t) => {
                if (!next[t.tier]) return;
                const monthly = Number(t.price_cfa) || next[t.tier].price_cfa;
                next[t.tier] = {
                  ...next[t.tier],
                  price_cfa: monthly,
                  description: t.description || next[t.tier].description,
                  daily_enabled: t.daily_enabled !== undefined ? Boolean(t.daily_enabled) : true,
                  daily_price_cfa:
                    t.daily_price_cfa !== undefined && t.daily_price_cfa !== null
                      ? Number(t.daily_price_cfa)
                      : defaultDaily(monthly),
                  quarterly_enabled:
                    t.quarterly_enabled !== undefined ? Boolean(t.quarterly_enabled) : true,
                  quarterly_discount_percent:
                    t.quarterly_discount_percent !== undefined && t.quarterly_discount_percent !== null
                      ? Number(t.quarterly_discount_percent)
                      : 10,
                  yearly_enabled:
                    t.yearly_enabled !== undefined ? Boolean(t.yearly_enabled) : true,
                  yearly_discount_percent:
                    t.yearly_discount_percent !== undefined && t.yearly_discount_percent !== null
                      ? Number(t.yearly_discount_percent)
                      : 20,
                };
              });
              return next;
            });
          }
        })
        .catch(() => {});
    }
  }, [currentUser?.id]);

  const updateTierField = (tierKey, patch) => {
    setTiersMap((prev) => ({
      ...prev,
      [tierKey]: { ...prev[tierKey], ...patch },
    }));
  };

  const adjustMonthly = (tierKey, delta) => {
    const current = Number(tiersMap[tierKey]?.price_cfa) || 1000;
    const nextMonthly = Math.max(1000, Math.min(100000, current + delta));
    updateTierField(tierKey, {
      price_cfa: nextMonthly,
      daily_price_cfa: Math.min(nextMonthly, Number(tiersMap[tierKey]?.daily_price_cfa) || defaultDaily(nextMonthly)),
    });
  };

  const applyGlobalStrategy = (preset) => {
    setTiersMap((prev) => {
      const next = { ...prev };
      Object.keys(next).forEach((k) => {
        const monthly = Number(next[k].price_cfa) || 5000;
        if (preset === 'classic') {
          next[k] = {
            ...next[k],
            daily_enabled: true,
            daily_price_cfa: defaultDaily(monthly),
            quarterly_enabled: true,
            quarterly_discount_percent: 10,
            yearly_enabled: true,
            yearly_discount_percent: 20,
          };
        } else if (preset === 'aggressive') {
          next[k] = {
            ...next[k],
            daily_enabled: true,
            daily_price_cfa: defaultDaily(monthly),
            quarterly_enabled: true,
            quarterly_discount_percent: 15,
            yearly_enabled: true,
            yearly_discount_percent: 30,
          };
        } else if (preset === 'monthly_only') {
          next[k] = {
            ...next[k],
            daily_enabled: false,
            quarterly_enabled: false,
            yearly_enabled: false,
          };
        }
      });
      return next;
    });
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setIsSaving(true);
    setSavedSuccess(false);
    try {
      const payload = TIER_DEFINITIONS.map((def) => {
        const state = tiersMap[def.key];
        const monthly = Number(state.price_cfa) || 5000;
        const qDisc = Math.max(0, Math.min(75, Number(state.quarterly_discount_percent) || 0));
        const yDisc = Math.max(0, Math.min(80, Number(state.yearly_discount_percent) || 0));
        return {
          tier: def.key,
          price_cfa: monthly,
          description: def.saveDescription,
          daily_enabled: Boolean(state.daily_enabled),
          daily_price_cfa: Number(state.daily_price_cfa) || defaultDaily(monthly),
          quarterly_enabled: Boolean(state.quarterly_enabled),
          quarterly_discount_percent: qDisc,
          quarterly_price_cfa: roundCfa(monthly * 3 * (1 - qDisc / 100), 50),
          yearly_enabled: Boolean(state.yearly_enabled),
          yearly_discount_percent: yDisc,
          yearly_price_cfa: roundCfa(monthly * 12 * (1 - yDisc / 100), 50),
        };
      });
      await apiUpdateMyTiers(payload);
      setSavedSuccess(true);
      setTimeout(() => setSavedSuccess(false), 3500);
    } catch (err) {
      alert(err.message);
    } finally {
      setIsSaving(false);
    }
  };

  const estimatedRevenue =
    (tiersMap.vip.price_cfa * 50 * 0.8) +
    (tiersMap.simple.price_cfa * 100 * 0.8) +
    (tiersMap.super_fan.price_cfa * 10 * 0.8);

  return (
    <form
      onSubmit={handleSave}
      className="glass-panel border border-slate-200 dark:border-white/10 rounded-3xl p-5 sm:p-7 space-y-6 shadow-2xl transition-colors bg-white/80 dark:bg-[#151522]/90"
    >
      {/* Header Grille */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 dark:border-white/10 pb-4">
        <div>
          <h3 className="text-base sm:text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-amber-500" />
            <span>Tarifs & Réductions Multi-Périodes</span>
          </h3>
          <p className="text-xs text-slate-500 dark:text-gray-400 mt-0.5">
            Définissez vos offres <strong>Journalier, Mensuel, Trimestriel et Annuel</strong> avec des réductions incitatives. Rétribution directe 80% net Mobile Money.
          </p>
        </div>
        <span className="self-start text-xs font-black text-[#FF9E00] bg-orange-500/15 px-3 py-1.5 rounded-full border border-orange-500/30 shadow-sm flex items-center gap-1.5 flex-shrink-0">
          <CheckCircle2 className="w-3.5 h-3.5" />
          <span>80% Net Créateur de Contenu</span>
        </span>
      </div>

      {/* Presets rapides de réduction pour convertir plus d'abonnés */}
      <div className="p-3.5 rounded-2xl bg-gradient-to-r from-amber-500/10 via-orange-500/10 to-purple-500/10 border border-amber-500/25 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-bold text-slate-800 dark:text-gray-200">
          <Tag className="w-4 h-4 text-amber-500 flex-shrink-0" />
          <span>Modèles de réduction rapides (appliqués aux 3 paliers) :</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => applyGlobalStrategy('classic')}
            className="px-3 py-1.5 rounded-xl bg-white dark:bg-white/10 hover:bg-amber-500/20 border border-slate-200 dark:border-white/15 text-[11px] font-black text-slate-800 dark:text-white transition-all"
          >
            Classique (-10% Trim. / -20% An)
          </button>
          <button
            type="button"
            onClick={() => applyGlobalStrategy('aggressive')}
            className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-slate-950 text-[11px] font-black shadow-sm hover:brightness-110 transition-all"
          >
            🔥 Promo Max (-15% / -30%)
          </button>
          <button
            type="button"
            onClick={() => applyGlobalStrategy('monthly_only')}
            className="px-3 py-1.5 rounded-xl bg-slate-200/70 dark:bg-white/5 hover:bg-slate-300 dark:hover:bg-white/10 text-[11px] font-bold text-slate-600 dark:text-gray-300 transition-all"
          >
            Mensuel uniquement
          </button>
        </div>
      </div>

      {savedSuccess && (
        <div className="p-4 bg-emerald-500/15 border border-emerald-500/40 text-emerald-700 dark:text-emerald-300 rounded-2xl text-xs font-bold flex items-center gap-3 shadow-lg shadow-emerald-500/10 animate-in fade-in">
          <CheckCircle2 className="w-5 h-5 text-emerald-500 dark:text-emerald-400 flex-shrink-0" />
          <span>Vos tarifs multi-périodes et réductions sont en ligne et visibles par vos fans !</span>
        </div>
      )}

      {/* 3 Cartes de Paliers */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 sm:gap-5">
        {TIER_DEFINITIONS.map((def) => {
          const IconComp = def.icon;
          const st = tiersMap[def.key];
          const monthly = Number(st.price_cfa) || 1000;
          const qDisc = Math.max(0, Math.min(75, Number(st.quarterly_discount_percent) || 0));
          const yDisc = Math.max(0, Math.min(80, Number(st.yearly_discount_percent) || 0));
          const qBase = monthly * 3;
          const yBase = monthly * 12;
          const qPrice = roundCfa(qBase * (1 - qDisc / 100), 50);
          const yPrice = roundCfa(yBase * (1 - yDisc / 100), 50);

          return (
            <div
              key={def.key}
              className={`relative rounded-2xl p-5 shadow-lg flex flex-col justify-between space-y-4 transition-all ${def.cardCls}`}
            >
              {def.popularLabel && (
                <div className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-0.5 rounded-full bg-gradient-to-r from-amber-500 to-yellow-400 text-black text-[10px] font-black uppercase tracking-wider shadow-md whitespace-nowrap">
                  {def.popularLabel}
                </div>
              )}

              <div>
                <div className={`flex items-center justify-between mb-2 ${def.popularLabel ? 'mt-1' : ''}`}>
                  <span className={`flex items-center gap-1.5 text-xs font-black uppercase tracking-wider ${def.titleCls}`}>
                    <IconComp className="w-4 h-4" />
                    {def.title}
                  </span>
                  <span className={`text-[10px] font-bold px-2 py-0.5 rounded-md ${def.badgeCls}`}>
                    {def.badge}
                  </span>
                </div>
                <p className="text-xs text-slate-500 dark:text-gray-400 leading-relaxed min-h-[36px]">
                  {def.description}
                </p>
              </div>

              {/* Tarif Mensuel de Référence */}
              <div className="pt-3 border-t border-slate-200 dark:border-white/10 space-y-2">
                <label className={`text-[10px] font-bold uppercase tracking-wider block ${def.titleCls}`}>
                  Tarif Mensuel — 30 jours (F CFA)
                </label>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => adjustMonthly(def.key, -def.step)}
                    className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold ${def.btnCls}`}
                    title={`-${def.step} F`}
                  >
                    <Minus className="w-3.5 h-3.5" />
                  </button>
                  <input
                    type="number"
                    step="500"
                    min="1000"
                    max="100000"
                    value={st.price_cfa}
                    onChange={(e) =>
                      updateTierField(def.key, { price_cfa: parseFloat(e.target.value) || 0 })
                    }
                    className={`flex-1 bg-white dark:bg-[#0A0A10] border rounded-xl px-3 py-2 text-slate-900 dark:text-white font-black text-sm text-center focus:outline-none ${def.inputBorderCls}`}
                  />
                  <button
                    type="button"
                    onClick={() => adjustMonthly(def.key, def.step)}
                    className={`w-8 h-8 rounded-lg flex items-center justify-center font-bold ${def.btnCls}`}
                    title={`+${def.step} F`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex items-center justify-between gap-1 pt-0.5">
                  {def.presets.map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() =>
                        updateTierField(def.key, {
                          price_cfa: val,
                          daily_price_cfa: defaultDaily(val),
                        })
                      }
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-md transition-all ${
                        st.price_cfa === val ? def.presetActiveCls : def.presetInactiveCls
                      }`}
                    >
                      {val.toLocaleString('fr-FR')} F
                    </button>
                  ))}
                </div>

                <p className={`text-[10px] font-bold pt-0.5 ${def.accentTextCls}`}>
                  Net créateur de contenu : <strong>{(monthly * 0.8).toLocaleString('fr-FR')} F CFA</strong> / mois
                </p>
              </div>

              {/* Configuration des autres périodes (Journalier, Trimestre, Annuel) */}
              <div className="pt-3 border-t border-slate-200 dark:border-white/10 space-y-2.5">
                <p className="text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-gray-400 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-amber-500" />
                  <span>Périodes & Réductions</span>
                </p>

                {/* 1. Pass Journalier */}
                <div className="p-2.5 rounded-xl bg-white/70 dark:bg-black/25 border border-slate-200/80 dark:border-white/10 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-2 text-[11px] font-bold text-slate-800 dark:text-gray-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(st.daily_enabled)}
                        onChange={(e) =>
                          updateTierField(def.key, { daily_enabled: e.target.checked })
                        }
                        className="rounded accent-amber-500"
                      />
                      <span>Journalier (1 jour)</span>
                    </label>
                    {st.daily_enabled && (
                      <div className="flex items-center gap-1">
                        <input
                          type="number"
                          min="100"
                          max={monthly}
                          step="50"
                          value={st.daily_price_cfa}
                          onChange={(e) =>
                            updateTierField(def.key, {
                              daily_price_cfa: parseFloat(e.target.value) || 100,
                            })
                          }
                          className="w-20 bg-white dark:bg-[#0A0A10] border border-slate-200 dark:border-white/15 rounded-lg px-2 py-1 text-xs font-black text-right text-slate-900 dark:text-white"
                        />
                        <span className="text-[10px] font-bold text-gray-400">F</span>
                      </div>
                    )}
                  </div>
                </div>

                {/* 2. Trimestriel (3 mois) */}
                <div className="p-2.5 rounded-xl bg-white/70 dark:bg-black/25 border border-slate-200/80 dark:border-white/10 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-2 text-[11px] font-bold text-slate-800 dark:text-gray-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(st.quarterly_enabled)}
                        onChange={(e) =>
                          updateTierField(def.key, { quarterly_enabled: e.target.checked })
                        }
                        className="rounded accent-amber-500"
                      />
                      <span>Trimestre (3 mois)</span>
                    </label>
                    {st.quarterly_enabled && (
                      <div className="flex items-center gap-1">
                        <span className="text-[10px] font-bold text-emerald-500">-</span>
                        <input
                          type="number"
                          min="0"
                          max="75"
                          step="5"
                          value={st.quarterly_discount_percent}
                          onChange={(e) =>
                            updateTierField(def.key, {
                              quarterly_discount_percent: Math.max(
                                0,
                                Math.min(75, parseFloat(e.target.value) || 0)
                              ),
                            })
                          }
                          className="w-14 bg-white dark:bg-[#0A0A10] border border-emerald-500/40 rounded-lg px-2 py-1 text-xs font-black text-center text-emerald-600 dark:text-emerald-300"
                        />
                        <Percent className="w-3 h-3 text-emerald-500" />
                      </div>
                    )}
                  </div>

                  {st.quarterly_enabled && (
                    <div className="flex items-center justify-between text-[10px] pt-0.5">
                      <span className="text-slate-400 line-through">
                        {qBase.toLocaleString('fr-FR')} F
                      </span>
                      <span className="font-black text-slate-900 dark:text-white">
                        {qPrice.toLocaleString('fr-FR')} F{' '}
                        <span className="text-emerald-500 font-bold">
                          (Net {(qPrice * 0.8).toLocaleString('fr-FR')} F)
                        </span>
                      </span>
                    </div>
                  )}
                </div>

                {/* 3. Annuel (12 mois) */}
                <div className="p-2.5 rounded-xl bg-white/70 dark:bg-black/25 border border-slate-200/80 dark:border-white/10 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="flex items-center gap-2 text-[11px] font-bold text-slate-800 dark:text-gray-200 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={Boolean(st.yearly_enabled)}
                        onChange={(e) =>
                          updateTierField(def.key, { yearly_enabled: e.target.checked })
                        }
                        className="rounded accent-amber-500"
                      />
                      <span>Annuel (12 mois)</span>
                    </label>
                    {st.yearly_enabled && (
                      <div className="flex items-center gap-1">
                        <span className="text-[10px] font-bold text-emerald-500">-</span>
                        <input
                          type="number"
                          min="0"
                          max="80"
                          step="5"
                          value={st.yearly_discount_percent}
                          onChange={(e) =>
                            updateTierField(def.key, {
                              yearly_discount_percent: Math.max(
                                0,
                                Math.min(80, parseFloat(e.target.value) || 0)
                              ),
                            })
                          }
                          className="w-14 bg-white dark:bg-[#0A0A10] border border-emerald-500/40 rounded-lg px-2 py-1 text-xs font-black text-center text-emerald-600 dark:text-emerald-300"
                        />
                        <Percent className="w-3 h-3 text-emerald-500" />
                      </div>
                    )}
                  </div>

                  {st.yearly_enabled && (
                    <div className="flex items-center justify-between text-[10px] pt-0.5">
                      <span className="text-slate-400 line-through">
                        {yBase.toLocaleString('fr-FR')} F
                      </span>
                      <span className="font-black text-slate-900 dark:text-white">
                        {yPrice.toLocaleString('fr-FR')} F{' '}
                        <span className="text-emerald-500 font-bold">
                          (Net {(yPrice * 0.8).toLocaleString('fr-FR')} F)
                        </span>
                      </span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Estimation des revenus mensuels */}
      <div className="p-4 rounded-2xl bg-slate-100 dark:bg-white/[0.04] border border-slate-200 dark:border-white/10 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 text-slate-600 dark:text-gray-300 font-medium">
          <Calculator className="w-4 h-4 text-[#FF7A00]" />
          <span>Exemple mensuel : 100 Abonnés Simple + 50 VIP + 10 Super Fan :</span>
        </div>
        <span className="font-black text-slate-900 dark:text-white text-sm sm:text-base">
          ~{estimatedRevenue.toLocaleString('fr-FR')} <span className="text-emerald-500 text-xs">F CFA Net/mois</span>
        </span>
      </div>

      <button
        type="submit"
        disabled={isSaving}
        className="w-full py-3.5 bg-gradient-to-r from-[#FF5500] to-[#FF8C00] hover:brightness-110 active:scale-[0.99] text-white font-black rounded-2xl text-xs sm:text-sm transition-all shadow-xl shadow-orange-500/25 flex items-center justify-center gap-2"
      >
        <Save className="w-4 h-4" />
        <span>{isSaving ? "Enregistrement en cours..." : "Sauvegarder la Grille Tarifaire Multi-Périodes"}</span>
      </button>
    </form>
  );
}
