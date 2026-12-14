import React, { useState, useEffect } from 'react';
import { ShieldCheck, User, ArrowDownRight, Bell } from 'lucide-react';
import DashboardOverview from './DashboardOverview';
import PostPublisher from './PostPublisher';
import TiersManager from './TiersManager';
import HistoryView from './HistoryView';
import LiveBroadcaster from './LiveBroadcaster';
import ArtistVipInbox from './ArtistVipInbox';
import ArtistProfileSettingsView from './ArtistProfileSettingsView';
import ArtistLeaderboard from '../shared/ArtistLeaderboard';
import CommunityManager from './CommunityManager';
import ArtistAnalyticsView from './ArtistAnalyticsView';
import ArtistFeedView from './ArtistFeedView';
import ArtistNotificationsView from './ArtistNotificationsView';
import ArtistServicesView from './ArtistServicesView';
import { apiGetTransactions, apiGetPayoutHistory, apiGetCollaborations, apiGetArtistNotifications, apiGetMyServiceRequests } from '../../api';
import VerifiedBadge from '../shared/VerifiedBadge';
import { SidebarLayout, ArtistMobileNavbar } from '../../Layout';

export default function ArtistStudio({
  wallet,
  onOpenPayout,
  onPostCreated,
  onWalletRefresh,
  currentUser,
  onUpdateCurrentUser,
  postsCount = 0,
  requestedTab = null,
  onLogout,
  theme = 'dark',
  setTheme,
}) {
  const [activeTab, setActiveTab] = useState('publish');
  const [transactions, setTransactions] = useState([]);
  const [payouts, setPayouts] = useState([]);
  const [pendingCollabsCount, setPendingCollabsCount] = useState(0);
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState(0);
  const [pendingServicesCount, setPendingServicesCount] = useState(0);
  const [studioSearchQuery, setStudioSearchQuery] = useState('');
  const [focusFeedPost, setFocusFeedPost] = useState(null);

  useEffect(() => {
    if (requestedTab?.tab) {
      setActiveTab(requestedTab.tab);
    }
    if (requestedTab?.focusPostId) {
      setFocusFeedPost({
        id: requestedTab.focusPostId,
        openComments: Boolean(requestedTab.openComments),
        ts: requestedTab.ts || Date.now(),
      });
    }
  }, [requestedTab]);

  const handleNavigateFromNotification = (n) => {
    const nt = (n?.notif_type || '').toLowerCase();
    if (nt === 'like' || nt === 'comment') {
      if (n.post_id) {
        setFocusFeedPost({
          id: n.post_id,
          openComments: nt === 'comment',
          ts: Date.now(),
        });
        setActiveTab('feed');
      } else {
        setActiveTab('analytics');
      }
    } else if (nt === 'service_request' || nt === 'service' || nt === 'service_update') {
      setActiveTab('services');
    } else if (nt === 'payout') {
      setActiveTab('history');
    } else if (nt === 'kyc_status') {
      setActiveTab('profile');
    } else {
      setActiveTab('analytics');
    }
  };

  useEffect(() => {
    apiGetCollaborations()
      .then((list) => {
        if (Array.isArray(list)) {
          const pending = list.filter(
            (c) => c.recipient_artist_id === currentUser?.id && c.status === 'pending'
          ).length;
          setPendingCollabsCount(pending);
        }
      })
      .catch(() => {});

    apiGetArtistNotifications()
      .then((res) => {
        if (res && typeof res.unread_count === 'number') {
          setUnreadNotificationsCount(res.unread_count);
        }
      })
      .catch(() => {});

    apiGetMyServiceRequests()
      .then((list) => {
        if (Array.isArray(list)) {
          const pendingSrv = list.filter((s) => ['pending', 'negotiating'].includes(s.status)).length;
          setPendingServicesCount(pendingSrv);
        }
      })
      .catch(() => {});
  }, [currentUser?.id]);

  useEffect(() => {
    if (activeTab === 'history') {
      apiGetTransactions().then(setTransactions).catch(console.error);
      apiGetPayoutHistory().then(setPayouts).catch(console.error);
    }
  }, [activeTab]);

  const artistName = currentUser?.stage_name || currentUser?.display_name || 'Créateur de Contenu';
  const artistCategory = currentUser?.category || 'Musique & Rap Ivoire';
  const artistAvatar = currentUser?.avatar_url || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=200';
  const isKycVerified = currentUser?.kyc_status === 'verified';

  return (
    <SidebarLayout
      mobileTitle="Studio Créateur de Contenu"
      bottomPaddingClass="pb-24"
      contentClassName="space-y-6"
      searchQuery={studioSearchQuery}
      onSearchChange={setStudioSearchQuery}
      onSearchSubmit={() => setActiveTab('feed')}
      searchPlaceholder="Rechercher une publication ou un créateur..."
      sidebarProps={{
        currentUser,
        roleMode: 'artist',
        artistActiveTab: activeTab,
        onSelectArtistTab: setActiveTab,
        walletBalance: wallet?.available_balance_cfa || 0,
        postsCount,
        artistStats: {
          postsCount,
          unreadNotifications: unreadNotificationsCount,
          pendingCollabs: pendingCollabsCount,
          pendingServices: pendingServicesCount,
        },
        theme,
        setTheme,
        onLogout,
      }}
    >
      {/* 1. Header Profil Créateur Dynamique & Ergonomique */}
      <div className="relative overflow-hidden rounded-3xl p-5 sm:p-6 bg-gradient-to-r from-[#1E1712] via-[#16141D] to-[#12121A] border border-orange-500/25 shadow-2xl">
        <div className="absolute top-0 right-0 w-80 h-40 bg-gradient-to-bl from-[#FF7A00]/20 via-pink-500/10 to-transparent blur-3xl pointer-events-none"></div>

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center space-x-3.5 sm:space-x-4">
            <div className="relative flex-shrink-0">
              <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl p-0.5 bg-gradient-to-tr from-[#FF7A00] via-yellow-400 to-[#FF4500] shadow-xl shadow-orange-500/20">
                <img
                  src={artistAvatar}
                  alt={artistName}
                  className="w-full h-full object-cover rounded-[14px]"
                />
              </div>
              <div className={`absolute -bottom-1 -right-1 w-5 h-5 rounded-full border-2 border-[#12121A] flex items-center justify-center text-white text-[9px] shadow-md font-black ${isKycVerified ? 'bg-emerald-500' : 'bg-amber-500'
                }`}>
                {isKycVerified ? '✓' : '!'}
              </div>
            </div>

            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="text-lg sm:text-2xl font-black text-white tracking-tight">{artistName}</h1>
                {isKycVerified ? (
                  <>
                    <VerifiedBadge verified size="md" />
                    <VerifiedBadge verified variant="pill" size="xs" />
                  </>
                ) : (
                  <span className="flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold border shadow-sm bg-amber-500/15 text-amber-400 border-amber-500/30">
                    <ShieldCheck className="w-3 h-3" />
                    KYC EN COURS
                  </span>
                )}
              </div>
              <p className="text-xs text-gray-300 mt-0.5">
                {artistCategory} • Rémunération Directe Mobile Money (80% net)
              </p>
            </div>
          </div>

          {/* Actions Rapides Header */}
          <div className="flex items-center gap-2 self-start sm:self-center flex-wrap">
            <button
              onClick={() => setActiveTab('notifications')}
              className="relative px-3 py-1.5 rounded-xl bg-pink-500/15 hover:bg-pink-500/25 border border-pink-500/30 text-pink-300 text-xs font-black flex items-center gap-1.5 transition-all"
              title="Notifications de likes et commentaires"
            >
              <Bell className="w-3.5 h-3.5" />
              <span>Alertes</span>
              {unreadNotificationsCount > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-rose-500 text-white text-[10px] font-black">
                  {unreadNotificationsCount}
                </span>
              )}
            </button>

            <button
              onClick={onOpenPayout}
              className="px-3 py-1.5 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 border border-emerald-500/30 text-emerald-400 text-xs font-black flex items-center gap-1.5 transition-all shadow-sm active:scale-95"
              title="Demander un virement Mobile Money"
            >
              <ArrowDownRight className="w-3.5 h-3.5" />
              <span>Retirer MoMo</span>
            </button>

            <button
              onClick={() => setActiveTab('profile')}
              className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-gray-200 text-xs font-bold flex items-center gap-1.5 transition-all"
              title="Paramètres de profil et coordonnées Mobile Money"
            >
              <User className="w-3.5 h-3.5 text-[#FF7A00]" />
              <span>Coordonnées</span>
            </button>
          </div>
        </div>
      </div>

      {/* 2. Contenu de l'onglet sélectionné */}
      <div className="transition-all animate-in fade-in duration-200">
        {activeTab === 'publish' && <PostPublisher onPostCreated={onPostCreated} />}
        {activeTab === 'feed' && (
          <ArtistFeedView
            currentUser={currentUser}
            externalSearchQuery={studioSearchQuery}
            onSearchQueryChange={setStudioSearchQuery}
            focusPost={focusFeedPost}
            onClearFocusPost={() => setFocusFeedPost(null)}
            onCollaborationsChanged={(list) => {
              const pending = (list || []).filter(
                (c) => c.recipient_artist_id === currentUser?.id && c.status === 'pending'
              ).length;
              setPendingCollabsCount(pending);
            }}
          />
        )}
        {activeTab === 'services' && (
          <ArtistServicesView
            currentUser={currentUser}
            onPendingCountChange={setPendingServicesCount}
          />
        )}
        {activeTab === 'notifications' && (
          <ArtistNotificationsView
            onUnreadChange={setUnreadNotificationsCount}
            onGoToAnalytics={() => setActiveTab('analytics')}
            onNavigateFromNotification={handleNavigateFromNotification}
          />
        )}
        {activeTab === 'analytics' && (
          <div className="space-y-6">
            <DashboardOverview
              wallet={wallet}
              onOpenPayout={onOpenPayout}
              onGoToRanking={() => setActiveTab('ranking')}
              onGoToAnalytics={() => setActiveTab('analytics')}
            />
            <ArtistAnalyticsView currentUser={currentUser} />
          </div>
        )}
        {activeTab === 'community' && <CommunityManager currentUser={currentUser} />}
        {activeTab === 'live' && <LiveBroadcaster onWalletRefresh={onWalletRefresh} />}
        {activeTab === 'ranking' && (
          <ArtistLeaderboard
            context="artist"
            currentUserId={currentUser?.id}
            currentUser={currentUser}
          />
        )}
        {activeTab === 'messages' && <ArtistVipInbox />}
        {activeTab === 'tiers' && <TiersManager currentUser={currentUser} />}
        {activeTab === 'history' && <HistoryView transactions={transactions} payouts={payouts} />}
        {activeTab === 'profile' && (
          <ArtistProfileSettingsView
            currentUser={currentUser}
            onUpdateCurrentUser={onUpdateCurrentUser}
          />
        )}
      </div>

      {/* Barre de navigation basse Mobile / Tablette Créateur de Contenu */}
      <ArtistMobileNavbar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        pendingCollabs={pendingCollabsCount}
      />
    </SidebarLayout>
  );
}
