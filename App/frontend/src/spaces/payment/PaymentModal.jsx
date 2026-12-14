import React, { useState, useEffect } from 'react';
import { X, CheckCircle2, AlertTriangle, CreditCard, ShieldCheck, Sparkles, Smartphone, Lock, ArrowRight, Calendar, Tag } from 'lucide-react';
import { apiCheckout, apiGetArtistTiers } from '../../api';

const buildFallbackPeriodOptions = (tierObj) => {
  const monthly = Number(tierObj?.price_cfa) || 5000;
  const daily = Number(tierObj?.daily_price_cfa) || Math.max(200, Math.round((monthly * 0.05) / 50) * 50);
  const qDisc = tierObj?.quarterly_discount_percent ?? 10;
  const qPrice = Number(tierObj?.quarterly_price_cfa) || Math.max(1000, Math.round((monthly * 3 * (1 - qDisc / 100)) / 50) * 50);
  const yDisc = tierObj?.yearly_discount_percent ?? 20;
  const yPrice = Number(tierObj?.yearly_price_cfa) || Math.max(1000, Math.round((monthly * 12 * (1 - yDisc / 100)) / 50) * 50);

  return [
    {
      period: 'daily',
      label: 'Journalier',
      duration_days: 1,
      enabled: tierObj?.daily_enabled !== false,
      price_cfa: daily,
      base_price_cfa: daily,
      discount_percent: 0,
      savings_cfa: 0,
    },
    {
      period: 'monthly',
      label: 'Par mois',
      duration_days: 30,
      enabled: true,
      price_cfa: monthly,
      base_price_cfa: monthly,
      discount_percent: 0,
      savings_cfa: 0,
    },
    {
      period: 'quarterly',
      label: 'Par trimestre',
      duration_days: 90,
      enabled: tierObj?.quarterly_enabled !== false,
      price_cfa: qPrice,
      base_price_cfa: monthly * 3,
      discount_percent: qDisc,
      savings_cfa: Math.max(0, monthly * 3 - qPrice),
    },
    {
      period: 'yearly',
      label: 'Par an',
      duration_days: 365,
      enabled: tierObj?.yearly_enabled !== false,
      price_cfa: yPrice,
      base_price_cfa: monthly * 12,
      discount_percent: yDisc,
      savings_cfa: Math.max(0, monthly * 12 - yPrice),
    },
  ];
};

export default function PaymentModal({ isOpen, onClose, targetPost, targetTier, artistId, onSuccess }) {
  const [operator, setOperator] = useState('orange_money');
  const [phoneNumber, setPhoneNumber] = useState('');
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvv, setCardCvv] = useState('');
  const [loading, setLoading] = useState(false);
  const [processingStep, setProcessingStep] = useState('');
  const [error, setError] = useState(null);
  const [artistTiers, setArtistTiers] = useState([]);
  const [selectedTier, setSelectedTier] = useState(targetTier);
  const [selectedPeriod, setSelectedPeriod] = useState('monthly');

  const isSubscription = Boolean(targetTier);

  useEffect(() => {
    setSelectedTier(targetTier);
    setSelectedPeriod('monthly');
    if (isOpen && isSubscription && artistId) {
      apiGetArtistTiers(artistId)
        .then((tiers) => {
          if (Array.isArray(tiers) && tiers.length > 0) {
            setArtistTiers(tiers);
            const matched = tiers.find(t => t.tier === targetTier?.tier) || tiers[0];
            setSelectedTier(matched);
          } else {
            setArtistTiers([]);
          }
        })
        .catch(() => setArtistTiers([]));
    } else {
      setArtistTiers([]);
    }
  }, [isOpen, isSubscription, artistId, targetTier]);

  const activeTier = selectedTier || targetTier;
  const rawPeriodOptions =
    isSubscription && Array.isArray(activeTier?.period_options) && activeTier.period_options.length > 0
      ? activeTier.period_options
      : buildFallbackPeriodOptions(activeTier);
  const enabledPeriodOptions = rawPeriodOptions.filter((p) => p.enabled !== false);
  const activePeriodOption =
    enabledPeriodOptions.find((p) => p.period === selectedPeriod) ||
    enabledPeriodOptions.find((p) => p.period === 'monthly') ||
    enabledPeriodOptions[0];

  useEffect(() => {
    if (isSubscription && activePeriodOption && activePeriodOption.period !== selectedPeriod) {
      setSelectedPeriod(activePeriodOption.period);
    }
  }, [isSubscription, activeTier?.tier]);

  if (!isOpen) return null;

  const amountCfa = isSubscription
    ? (activePeriodOption?.price_cfa || activeTier?.price_cfa || 5000)
    : (targetPost?.price_cfa || 5000);

  const handlePay = async (e) => {
    if (e) e.preventDefault();
    setLoading(true);
    setError(null);
    setProcessingStep('Connexion sécurisée aux serveurs opérateurs...');

    try {
      // Délai de traitement sécurisé passerelle opérateur (800ms)
      await new Promise(r => setTimeout(r, 600));
      setProcessingStep('Envoi de la demande de prélèvement sur votre téléphone...');
      await new Promise(r => setTimeout(r, 600));

      const payload = {
        artist_id: artistId,
        transaction_type: isSubscription ? 'subscription' : 'ppv_purchase',
        payment_method: operator,
        amount_cfa: amountCfa,
        meta_id: isSubscription ? activeTier.tier : targetPost.id,
        billing_period: isSubscription ? (activePeriodOption?.period || 'monthly') : undefined,
        phone_number: phoneNumber
      };

      const result = await apiCheckout(payload);

      if (result.status === 'successful') {
        setProcessingStep('Transaction approuvée ! Déverrouillage en cours...');
        await new Promise(r => setTimeout(r, 400));
        onSuccess(result);
        onClose();
      } else {
        setError("La transaction a été refusée par l'opérateur. Veuillez réessayer avec un solde suffisant.");
      }
    } catch (err) {
      setError(err.message || "Erreur de communication avec la passerelle Mobile Money");
    } finally {
      setLoading(false);
      setProcessingStep('');
    }
  };

  const operators = [
    {
      id: 'orange_money',
      name: 'Orange Money',
      subtitle: "Côte d'Ivoire, SN, ML",
      accent: 'border-[#FF5500] bg-[#FF5500]/10 text-white shadow-lg shadow-orange-500/10',
      dotColor: 'bg-[#FF5500]'
    },
    {
      id: 'wave',
      name: 'Wave',
      subtitle: 'Paiement sans frais 1%',
      accent: 'border-[#00B4D8] bg-[#00B4D8]/10 text-white shadow-lg shadow-cyan-500/10',
      dotColor: 'bg-[#00B4D8]'
    },
    {
      id: 'mtn_momo',
      name: 'MTN MoMo',
      subtitle: 'CI, Bénin, CM, GH',
      accent: 'border-[#FFCC00] bg-[#FFCC00]/10 text-white shadow-lg shadow-yellow-500/10',
      dotColor: 'bg-[#FFCC00]'
    },
    {
      id: 'card',
      name: 'Carte Visa / MC',
      subtitle: 'International & Diaspora',
      accent: 'border-indigo-500 bg-indigo-500/10 text-white shadow-lg shadow-indigo-500/10',
      dotColor: 'bg-indigo-400'
    }
  ];

  const selectedOpName = operators.find(o => o.id === operator)?.name || 'Mobile Money';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85 backdrop-blur-md animate-in fade-in duration-200">
      <div className="relative bg-[#161622] border border-white/15 rounded-3xl w-full max-w-lg overflow-hidden shadow-2xl">
        {/* Glow ambient background aura */}
        <div className="absolute top-0 right-0 w-72 h-40 bg-gradient-to-bl from-orange-500/20 via-yellow-500/10 to-transparent blur-3xl pointer-events-none"></div>

        {/* Header Modal */}
        <div className="relative z-10 px-6 py-5 border-b border-white/10 flex items-center justify-between bg-white/[0.02]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-[#FF7A00] to-yellow-500 flex items-center justify-center text-white shadow-md shadow-orange-500/20">
              <Lock className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-black text-white">Passerelle Sécurisée CDAR Pay</h3>
                <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
                  <ShieldCheck className="w-3 h-3" />
                  SSL 256-BIT
                </span>
              </div>
              <p className="text-[11px] text-gray-400 mt-0.5">
                {isSubscription
                  ? `Abonnement '${activeTier?.tier?.toUpperCase()}' • ${activePeriodOption?.label || 'Par mois'} (${activePeriodOption?.duration_days || 30} j)`
                  : `Déverrouillage PPV : ${targetPost?.title?.slice(0, 30)}...`}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/5 hover:bg-white/10 flex items-center justify-center text-gray-400 hover:text-white transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Corps du Modal */}
        <form onSubmit={handlePay} className="relative z-10 p-6 space-y-6 max-h-[80vh] overflow-y-auto">
          {/* Montant & Répartition 80/20 */}
          <div className="bg-gradient-to-br from-[#1F1710] to-[#120E0A] p-5 rounded-2xl border border-orange-500/30 text-center shadow-lg">
            <p className="text-[11px] text-orange-300 font-bold uppercase tracking-wider">Montant Net à Régler</p>
            <p className="text-3xl sm:text-4xl font-black text-white mt-1">
              {amountCfa.toLocaleString('fr-FR')} <span className="text-base font-black text-[#FF9E00]">F CFA</span>
            </p>

            {/* Garantie de paiement sécurisé */}
            <div className="mt-3 pt-3 border-t border-orange-500/20 flex items-center justify-center gap-2 text-xs text-gray-300">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>Accès instantané après validation • Règlement 100% sécurisé</span>
            </div>
          </div>

          {/* Sélection du palier d'abonnement configuré par le créateur de contenu */}
          {isSubscription && artistTiers.length > 0 && (
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-gray-300 mb-2">
                  Choisissez votre palier d'abonnement
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {artistTiers.map((t) => {
                    const isPicked = activeTier?.tier === t.tier;
                    const maxDiscount = Math.max(
                      Number(t.quarterly_discount_percent || 0),
                      Number(t.yearly_discount_percent || 0)
                    );
                    return (
                      <button
                        key={t.tier}
                        type="button"
                        onClick={() => setSelectedTier(t)}
                        className={`p-2.5 rounded-2xl border text-left transition-all relative ${
                          isPicked
                            ? 'border-[#FF7A00] bg-[#FF7A00]/15 text-white'
                            : 'border-white/10 bg-[#0E0E16] text-gray-400 hover:border-white/20'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <p className="text-[11px] font-black uppercase text-amber-300 truncate">{t.tier.replace('_', ' ')}</p>
                          {maxDiscount > 0 && (
                            <span className="text-[8px] font-black px-1.5 py-0.2 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                              -{maxDiscount}%
                            </span>
                          )}
                        </div>
                        <p className="text-xs font-black text-white mt-0.5">{t.price_cfa.toLocaleString('fr-FR')} F/mois</p>
                        {t.description && (
                          <p className="text-[9px] text-gray-400 line-clamp-2 mt-0.5">{t.description}</p>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Sélection de la période d'abonnement avec réductions */}
              <div>
                <label className="flex items-center justify-between text-xs font-bold uppercase tracking-wider text-gray-300 mb-2">
                  <span className="flex items-center gap-1.5">
                    <Calendar className="w-3.5 h-3.5 text-amber-400" />
                    <span>Choisissez la période d'abonnement</span>
                  </span>
                  {activePeriodOption?.savings_cfa > 0 && (
                    <span className="text-[10px] font-black text-emerald-400 normal-case flex items-center gap-1">
                      <Tag className="w-3 h-3" />
                      Économisez {activePeriodOption.savings_cfa.toLocaleString('fr-FR')} F CFA !
                    </span>
                  )}
                </label>

                <div className="grid grid-cols-2 gap-2">
                  {enabledPeriodOptions.map((opt) => {
                    const isPeriodPicked = activePeriodOption?.period === opt.period;
                    const hasDiscount = opt.discount_percent > 0 && opt.savings_cfa > 0;
                    return (
                      <button
                        key={opt.period}
                        type="button"
                        onClick={() => setSelectedPeriod(opt.period)}
                        className={`p-3 rounded-2xl border text-left transition-all relative ${
                          isPeriodPicked
                            ? 'border-amber-400 bg-gradient-to-br from-amber-500/20 to-orange-500/10 text-white ring-1 ring-amber-400/40'
                            : 'border-white/10 bg-[#0E0E16] text-gray-400 hover:border-white/25'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-xs font-black text-white">{opt.label}</span>
                          {hasDiscount ? (
                            <span className="text-[9px] font-black px-2 py-0.5 rounded-full bg-emerald-500 text-slate-950">
                              -{opt.discount_percent}%
                            </span>
                          ) : (
                            <span className="text-[9px] font-bold text-gray-400">
                              {opt.duration_days} jour{opt.duration_days > 1 ? 's' : ''}
                            </span>
                          )}
                        </div>

                        <div className="mt-1 flex items-baseline gap-1.5 flex-wrap">
                          <span className="text-sm font-black text-amber-300">
                            {opt.price_cfa.toLocaleString('fr-FR')} F
                          </span>
                          {hasDiscount && (
                            <span className="text-[10px] text-gray-500 line-through">
                              {opt.base_price_cfa.toLocaleString('fr-FR')} F
                            </span>
                          )}
                        </div>

                        <p className="text-[9px] text-gray-400 mt-0.5">
                          {hasDiscount
                            ? `Économie de ${opt.savings_cfa.toLocaleString('fr-FR')} F CFA (${opt.duration_days}j)`
                            : `Accès valide ${opt.duration_days} jour${opt.duration_days > 1 ? 's' : ''}`}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {/* Sélection du moyen de paiement */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-gray-300 mb-2.5">
              1. Choisissez votre moyen de paiement
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              {operators.map((op) => {
                const isSelected = operator === op.id;
                return (
                  <button
                    key={op.id}
                    type="button"
                    onClick={() => setOperator(op.id)}
                    className={`flex items-center gap-3 p-3.5 rounded-2xl border text-left transition-all ${
                      isSelected
                        ? `${op.accent} ring-1 ring-white/20`
                        : 'border-white/5 bg-[#0E0E16] text-gray-400 hover:border-white/15'
                    }`}
                  >
                    <div className={`w-3.5 h-3.5 rounded-full ${op.dotColor} flex-shrink-0 shadow-sm`} />
                    <div className="min-w-0">
                      <p className={`text-xs font-black truncate ${isSelected ? 'text-white' : 'text-gray-300'}`}>
                        {op.name}
                      </p>
                      <p className="text-[10px] text-gray-500 truncate">{op.subtitle}</p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Coordonnées de paiement */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-gray-300 mb-2">
              2. Informations de règlement
            </label>
            
            {operator !== 'card' ? (
              <div className="space-y-2">
                <div className="relative">
                  <Smartphone className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="tel"
                    value={phoneNumber}
                    onChange={(e) => setPhoneNumber(e.target.value)}
                    placeholder="+225 07 00 00 00 00"
                    className="w-full bg-[#0E0E16] border border-white/10 rounded-2xl pl-10 pr-4 py-3 text-white text-xs sm:text-sm font-semibold focus:outline-none focus:border-[#FF7A00] transition-all font-mono"
                    required
                  />
                </div>
                <p className="text-[11px] text-gray-400">
                  Une validation USSD ou une notification vous sera demandée sur votre mobile pour approuver le débit.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                <div className="relative">
                  <CreditCard className="w-4 h-4 text-gray-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={cardNumber}
                    onChange={(e) => setCardNumber(e.target.value)}
                    placeholder="Numéro de carte bancaire (16 chiffres)"
                    className="w-full bg-[#0E0E16] border border-white/10 rounded-2xl pl-10 pr-4 py-2.5 text-white text-xs font-mono focus:outline-none focus:border-indigo-500"
                    required
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    type="text"
                    value={cardExpiry}
                    onChange={(e) => setCardExpiry(e.target.value)}
                    placeholder="MM / AA"
                    className="bg-[#0E0E16] border border-white/10 rounded-xl px-3 py-2 text-white text-xs font-mono focus:outline-none focus:border-indigo-500 text-center"
                    required
                  />
                  <input
                    type="password"
                    value={cardCvv}
                    onChange={(e) => setCardCvv(e.target.value)}
                    placeholder="CVV / CVC"
                    maxLength={4}
                    className="bg-[#0E0E16] border border-white/10 rounded-xl px-3 py-2 text-white text-xs font-mono focus:outline-none focus:border-indigo-500 text-center"
                    required
                  />
                </div>
              </div>
            )}
          </div>

          {error && (
            <div className="p-3.5 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-semibold flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 flex-shrink-0 text-rose-400" />
              <span>{error}</span>
            </div>
          )}

          {/* CTA Validation */}
          <button
            type="submit"
            disabled={loading}
            className="w-full py-4 bg-gradient-to-r from-[#FF7A00] via-[#FF9E00] to-yellow-500 hover:brightness-110 active:scale-[0.99] text-white font-black rounded-2xl text-sm transition-all shadow-xl shadow-orange-500/25 flex items-center justify-center gap-2 disabled:opacity-50"
          >
            <Sparkles className="w-4 h-4" />
            <span>
              {loading
                ? (processingStep || "Traitement sécurisé en cours...")
                : `Régler ${amountCfa.toLocaleString('fr-FR')} F CFA via ${selectedOpName}`}
            </span>
          </button>
        </form>
      </div>
    </div>
  );
}
