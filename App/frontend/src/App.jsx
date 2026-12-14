import React, { useState, useEffect } from 'react';
import { MainLayout, SidebarLayout, FanMobileNavbar } from './Layout';
import AuthModal from './spaces/shared/AuthModal';
import GuestPortal from './spaces/shared/GuestPortal';

import FeedView from './spaces/fan/FeedView';
import MySubscriptionsView from './spaces/fan/MySubscriptionsView';
import LiveViewer from './spaces/fan/LiveViewer';
import FanVipChat from './spaces/fan/FanVipChat';
import DiscoveryView from './spaces/fan/DiscoveryView';
import FanProfileView from './spaces/fan/FanProfileView';
import ArtistProfileFanView from './spaces/fan/ArtistProfileFanView';
import FanWelcomeView from './spaces/fan/FanWelcomeView';
import FanStyleView from './spaces/fan/FanStyleView';
import FanArtistView from './spaces/fan/FanArtistView';
import FanServicesView from './spaces/fan/FanServicesView';
import ArtistLeaderboard from './spaces/shared/ArtistLeaderboard';
import { AudioPlayerProvider } from './spaces/fan/AudioPlayerContext';
import GlobalMiniAudioPlayer from './spaces/fan/GlobalMiniAudioPlayer';

import ArtistStudio from './spaces/artist/ArtistStudio';
import ArtistPendingValidationView from './spaces/artist/ArtistPendingValidationView';
import AdminKycView from './spaces/admin/AdminKycView';

import PaymentModal from './spaces/payment/PaymentModal';
import PayoutModal from './spaces/payment/PayoutModal';
import ScreenCaptureGuard from './spaces/shared/ScreenCaptureGuard';
import InstallPWAPrompt from './spaces/shared/InstallPWAPrompt';

import { apiGetFeed, apiGetMe, apiGetWalletBalance, apiGetMySubscriptions, apiUpdateProfile, apiToggleFollowArtist, apiLogout } from './api';
import { AlertCircle } from 'lucide-react';

function MainApp() {
  const [currentUser, setCurrentUser] = useState(null);
  const [fanSubTab, setFanSubTab] = useState('feed'); // 'feed' | 'subscriptions'
  const [viewingArtist, setViewingArtist] = useState(null);
  const [fanOnboardingStage, setFanOnboardingStage] = useState('welcome'); // 'welcome' | 'styles' | 'artists'
  const [pendingOnboardingTab, setPendingOnboardingTab] = useState('feed');
  const [isEditingFanStyles, setIsEditingFanStyles] = useState(false);
  const [isEditingFanArtists, setIsEditingFanArtists] = useState(false);
  const [serviceTargetArtist, setServiceTargetArtist] = useState(null);

  const handleSetFanSubTab = (tab) => {
    setViewingArtist(null);
    setFanSubTab(tab);
    if (tab === 'feed' || tab === 'discovery') {
      apiGetFeed().then(setPosts).catch(() => { });
    }
  };

  const [posts, setPosts] = useState([]);
  const [wallet, setWallet] = useState(null);
  const [mySubscriptionsCount, setMySubscriptionsCount] = useState(0);
  const [artistQuickTabRequest, setArtistQuickTabRequest] = useState(null);
  const [loading, setLoading] = useState(true);

  // Modales
  const [paymentModalOpen, setPaymentModalOpen] = useState(false);
  const [targetPost, setTargetPost] = useState(null);
  const [targetTier, setTargetTier] = useState(null);
  const [selectedArtistId, setSelectedArtistId] = useState('');
  const [selectedLiveId, setSelectedLiveId] = useState(null);
  const [focusPostId, setFocusPostId] = useState(null);
  const [selectedCommunityId, setSelectedCommunityId] = useState(null);
  const [chatDefaultMode, setChatDefaultMode] = useState('artists');
  const [selectedServiceRequestId, setSelectedServiceRequestId] = useState(null);
  const [feedContentTypeFilter, setFeedContentTypeFilter] = useState('ALL');
  const [fanSearchQuery, setFanSearchQuery] = useState('');
  const [payoutModalOpen, setPayoutModalOpen] = useState(false);
  const [authModalOpen, setAuthModalOpen] = useState(false);

  // Thème Clair / Sombre
  const [theme, setTheme] = useState(() => {
    return localStorage.getItem('cdar_theme') || 'dark';
  });

  useEffect(() => {
    localStorage.setItem('cdar_theme', theme);
    if (theme === 'light') {
      document.documentElement.classList.add('light-theme');
      document.body.classList.add('light-theme');
      document.documentElement.classList.remove('dark');
    } else {
      document.documentElement.classList.remove('light-theme');
      document.body.classList.remove('light-theme');
      document.documentElement.classList.add('dark');
    }
  }, [theme]);

  // Recharger profil et données
  const loadData = async () => {
    setLoading(true);
    try {
      const token = localStorage.getItem('cdar_token');
      if (token) {
        try {
          const user = await apiGetMe();
          setCurrentUser(user);
          if (user.role === 'artist' && user.kyc_status === 'verified') {
            const w = await apiGetWalletBalance().catch(() => null);
            setWallet(w);
            setMySubscriptionsCount(0);
          } else if (user.role === 'fan') {
            setWallet(null);
            const subs = await apiGetMySubscriptions().catch(() => []);
            const activeSubs = Array.isArray(subs)
              ? subs.filter((s) => s.status === 'active' && new Date(s.end_date) >= new Date())
              : [];
            setMySubscriptionsCount(activeSubs.length);
          } else {
            setWallet(null);
            setMySubscriptionsCount(0);
          }
        } catch {
          localStorage.removeItem('cdar_token');
          setCurrentUser(null);
        }
      } else {
        setCurrentUser(null);
      }

      // Feed de publications
      const feed = await apiGetFeed().catch(() => []);
      setPosts(feed);
    } catch (err) {
      console.error("Erreur de chargement:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
    const onSessionExpired = () => {
      localStorage.removeItem('cdar_token');
      setCurrentUser(null);
      setWallet(null);
      setViewingArtist(null);
    };
    window.addEventListener('cdar:session-expired', onSessionExpired);
    return () => window.removeEventListener('cdar:session-expired', onSessionExpired);
  }, []);

  const handleLogout = async () => {
    await apiLogout().catch(() => { });
    localStorage.removeItem('cdar_token');
    setCurrentUser(null);
    setWallet(null);
    setViewingArtist(null);
    setFanOnboardingStage('welcome');
    setIsEditingFanStyles(false);
    setIsEditingFanArtists(false);
    setServiceTargetArtist(null);
    loadData();
  };

  const shouldShowFanWelcome = Boolean(
    currentUser &&
    currentUser.role === 'fan' &&
    !currentUser.has_completed_onboarding &&
    !localStorage.getItem(`cdar_fan_onboarded_${currentUser.id}`)
  );

  const fanPreferredStyles = React.useMemo(() => {
    if (!currentUser || currentUser.role !== 'fan') return [];
    if (Array.isArray(currentUser.preferred_styles) && currentUser.preferred_styles.length > 0) {
      return currentUser.preferred_styles;
    }
    try {
      const saved = localStorage.getItem(`cdar_fan_styles_${currentUser.id}`);
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }, [currentUser]);

  const fanFollowedArtistIds = React.useMemo(() => {
    if (!currentUser || currentUser.role !== 'fan') return [];
    if (Array.isArray(currentUser.followed_artist_ids) && currentUser.followed_artist_ids.length > 0) {
      return currentUser.followed_artist_ids;
    }
    try {
      const saved = localStorage.getItem(`cdar_fan_followed_${currentUser.id}`);
      const parsed = saved ? JSON.parse(saved) : [];
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }, [currentUser]);

  const handleAdvanceWelcomeToStyles = (targetTab = 'feed') => {
    setPendingOnboardingTab(targetTab || 'feed');
    setFanOnboardingStage('styles');
  };

  const handleSaveFanStyles = async (selectedStyles, options = {}) => {
    if (!currentUser) return;
    const isOnboarding = !options.editMode;
    const stylesToSave = Array.isArray(selectedStyles) ? selectedStyles : fanPreferredStyles;

    if (Array.isArray(selectedStyles)) {
      localStorage.setItem(`cdar_fan_styles_${currentUser.id}`, JSON.stringify(stylesToSave));
    }

    setCurrentUser((prev) =>
      prev
        ? {
          ...prev,
          ...(Array.isArray(selectedStyles) ? { preferred_styles: stylesToSave } : {}),
        }
        : prev
    );

    if (isOnboarding) {
      // Passe à l'étape 2/2 : choix des créateurs de contenu recommandés selon les styles
      setFanOnboardingStage('artists');
    } else {
      setIsEditingFanStyles(false);
      setFanSubTab('feed');
    }

    if (Array.isArray(selectedStyles)) {
      try {
        const updated = await apiUpdateProfile({ preferred_styles: stylesToSave });
        setCurrentUser(updated);
      } catch {
        // Conservation locale même en cas d'erreur réseau transitoire
      }
    }

    if (!isOnboarding) {
      apiGetFeed().then(setPosts).catch(() => { });
    }
  };

  const handleSaveFollowedArtists = async (selectedArtistIds, options = {}) => {
    if (!currentUser) return;
    const isOnboarding = !options.editMode;
    const idsToSave = Array.isArray(selectedArtistIds) ? selectedArtistIds : fanFollowedArtistIds;

    if (Array.isArray(selectedArtistIds)) {
      localStorage.setItem(`cdar_fan_followed_${currentUser.id}`, JSON.stringify(idsToSave));
    }
    if (isOnboarding) {
      localStorage.setItem(`cdar_fan_onboarded_${currentUser.id}`, 'true');
    }

    setCurrentUser((prev) =>
      prev
        ? {
          ...prev,
          has_completed_onboarding: isOnboarding ? true : prev.has_completed_onboarding,
          ...(Array.isArray(selectedArtistIds) ? { followed_artist_ids: idsToSave } : {}),
        }
        : prev
    );

    if (isOnboarding) {
      setFanOnboardingStage('welcome');
      setFanSubTab(pendingOnboardingTab || 'feed');
    } else {
      setIsEditingFanArtists(false);
      setFanSubTab('feed');
    }

    try {
      const payload = {};
      if (isOnboarding) payload.has_completed_onboarding = true;
      if (Array.isArray(selectedArtistIds)) payload.followed_artist_ids = idsToSave;
      const updated = await apiUpdateProfile(payload);
      setCurrentUser(updated);
    } catch {
      // Conservation locale même en cas d'erreur réseau transitoire
    }

    apiGetFeed().then(setPosts).catch(() => { });
  };

  const handleToggleFollowArtist = async (artistId) => {
    if (!currentUser || !artistId) return;
    const exists = fanFollowedArtistIds.includes(artistId);
    const optimistic = exists
      ? fanFollowedArtistIds.filter((id) => id !== artistId)
      : [...fanFollowedArtistIds, artistId];
    localStorage.setItem(`cdar_fan_followed_${currentUser.id}`, JSON.stringify(optimistic));
    setCurrentUser((prev) => (prev ? { ...prev, followed_artist_ids: optimistic } : prev));
    try {
      const res = await apiToggleFollowArtist(artistId);
      if (Array.isArray(res?.followed_artist_ids)) {
        localStorage.setItem(`cdar_fan_followed_${currentUser.id}`, JSON.stringify(res.followed_artist_ids));
        setCurrentUser((prev) => (prev ? { ...prev, followed_artist_ids: res.followed_artist_ids } : prev));
      }
      apiGetFeed().then(setPosts).catch(() => { });
    } catch {
      // Rollback silencieux en cas d'échec
    }
  };

  const handleUnlockPost = (post) => {
    setTargetPost(post);
    setSelectedArtistId(post.artist_id);
    if (post.visibility === 'ppv') {
      setTargetTier(null);
    } else {
      setTargetTier({ tier: 'vip', price_cfa: 10000 });
    }
    setPaymentModalOpen(true);
  };

  const handleSubscribeArtist = (artist) => {
    setTargetPost(null);
    setSelectedArtistId(artist.id);
    setTargetTier({ tier: 'vip', price_cfa: artist.min_tier_price_cfa || 10000 });
    setPaymentModalOpen(true);
  };

  // Interfaces pleines pages autonomes (hors dashboard Fan / Navbar)
  if (!loading && currentUser?.role === 'fan') {
    if (shouldShowFanWelcome) {
      if (fanOnboardingStage === 'styles') {
        return (
          <>
            <ScreenCaptureGuard currentUser={currentUser} />
            <FanStyleView
              currentUser={currentUser}
              initialStyles={fanPreferredStyles}
              stepLabel="Étape 1/2 • Personnalise ton expérience"
              skipLabel="Ignorer pour l'instant"
              onContinue={(styles) => handleSaveFanStyles(styles)}
              onSkip={() => handleSaveFanStyles(null)}
            />
          </>
        );
      }
      if (fanOnboardingStage === 'artists') {
        return (
          <>
            <ScreenCaptureGuard currentUser={currentUser} />
            <FanArtistView
              currentUser={currentUser}
              selectedStyles={fanPreferredStyles}
              initialFollowedIds={fanFollowedArtistIds}
              stepLabel="Étape 2/2 • Personnalise ton expérience"
              finishLabel="Terminer et explorer"
              skipLabel="Passer cette étape"
              onBackToStyles={() => setFanOnboardingStage('styles')}
              onFinish={(artistIds) => handleSaveFollowedArtists(artistIds)}
              onSkip={() => handleSaveFollowedArtists(null)}
            />
          </>
        );
      }
      return (
        <>
          <ScreenCaptureGuard currentUser={currentUser} />
          <FanWelcomeView
            currentUser={currentUser}
            onComplete={handleAdvanceWelcomeToStyles}
            onSkipToVisitor={() => handleAdvanceWelcomeToStyles('discovery')}
          />
        </>
      );
    }

    if (isEditingFanStyles) {
      return (
        <>
          <ScreenCaptureGuard currentUser={currentUser} />
          <FanStyleView
            currentUser={currentUser}
            initialStyles={fanPreferredStyles}
            stepLabel="Personnalisation • Choisis ton univers CDAR"
            skipLabel="Retour au fil"
            onContinue={(styles) => handleSaveFanStyles(styles, { editMode: true })}
            onSkip={() => setIsEditingFanStyles(false)}
          />
        </>
      );
    }

    if (isEditingFanArtists) {
      return (
        <>
          <ScreenCaptureGuard currentUser={currentUser} />
          <FanArtistView
            currentUser={currentUser}
            selectedStyles={fanPreferredStyles}
            initialFollowedIds={fanFollowedArtistIds}
            stepLabel="Personnalisation • Suis tes créateurs de contenu favoris"
            finishLabel="Enregistrer mes suivis"
            skipLabel="Retour au fil"
            onBackToStyles={() => {
              setIsEditingFanArtists(false);
              setIsEditingFanStyles(true);
            }}
            onFinish={(artistIds) => handleSaveFollowedArtists(artistIds, { editMode: true })}
            onSkip={() => setIsEditingFanArtists(false)}
          />
        </>
      );
    }
  }

  return (
    <MainLayout
      currentUser={currentUser}
      theme={theme}
      navbarProps={{
        onOpenAuth: () => setAuthModalOpen(true),
        onLogout: handleLogout,
        fanSubTab,
        setFanSubTab: handleSetFanSubTab,
        onNavigateFromNotification: (n) => {
          if (currentUser?.role === 'artist') {
            const nt = (n.notif_type || '').toLowerCase();
            if (nt === 'like' || nt === 'comment') {
              setArtistQuickTabRequest({
                tab: n.post_id ? 'feed' : 'analytics',
                focusPostId: n.post_id || null,
                openComments: nt === 'comment',
                ts: Date.now(),
              });
            } else if (nt === 'service_request' || nt === 'service' || nt === 'service_update') {
              setArtistQuickTabRequest({ tab: 'services', ts: Date.now() });
            } else if (nt === 'payout') {
              setArtistQuickTabRequest({ tab: 'history', ts: Date.now() });
            } else if (nt === 'kyc_status') {
              setArtistQuickTabRequest({ tab: 'profile', ts: Date.now() });
            } else {
              setArtistQuickTabRequest({ tab: 'notifications', ts: Date.now() });
            }
            return;
          }

          const nt = (n.notif_type || '').toLowerCase();
          if (nt === 'live') {
            setSelectedLiveId(n.target_id || null);
            handleSetFanSubTab('lives');
          } else if (nt === 'service' || nt === 'service_update' || nt === 'service_request') {
            setSelectedServiceRequestId(n.target_id || null);
            handleSetFanSubTab('services');
          } else if (nt === 'community') {
            setSelectedCommunityId(n.target_id || null);
            setChatDefaultMode('communities');
            handleSetFanSubTab('chat');
          } else if (nt === 'post') {
            setFeedContentTypeFilter('ALL');
            setSelectedArtistId('');
            setFocusPostId(n.target_id || null);
            handleSetFanSubTab('feed');
          } else {
            handleSetFanSubTab('feed');
          }
        },
        onArtistQuickTab: (tab) => setArtistQuickTabRequest({ tab, ts: Date.now() }),
      }}
      overlays={(
        <>
          <PaymentModal
            isOpen={paymentModalOpen}
            onClose={() => setPaymentModalOpen(false)}
            targetPost={targetPost}
            targetTier={targetTier}
            artistId={selectedArtistId || targetPost?.artist_id || (posts[0]?.artist_id || '')}
            onSuccess={() => loadData()}
          />

          <PayoutModal
            isOpen={payoutModalOpen}
            onClose={() => setPayoutModalOpen(false)}
            availableBalance={wallet?.available_balance_cfa || 0}
            onSuccess={() => loadData()}
          />

          <AuthModal
            isOpen={authModalOpen}
            onClose={() => setAuthModalOpen(false)}
            onLoginSuccess={() => loadData()}
          />

          {currentUser && currentUser.role === 'fan' && (
            <GlobalMiniAudioPlayer
              onOpenFullPlayer={() => {
                setViewingArtist(null);
                setFeedContentTypeFilter('music');
                setFanSubTab('feed');
              }}
            />
          )}

          {currentUser && currentUser.role === 'fan' && (
            <FanMobileNavbar
              activeTab={viewingArtist ? '' : fanSubTab}
              onSelectTab={(tab) => handleSetFanSubTab(tab)}
            />
          )}

          <InstallPWAPrompt
            hasBottomNav={Boolean(
              currentUser &&
                (currentUser.role === 'fan' ||
                  (currentUser.role === 'artist' && currentUser.kyc_status === 'verified'))
            )}
          />
        </>
      )}
    >
      {loading ? (
        <div className="flex flex-col items-center justify-center py-24 text-gray-400 space-y-3">
          <div className="w-8 h-8 border-2 border-[#FF7A00] border-t-transparent rounded-full animate-spin" />
          <p className="text-xs">Chargement de votre espace sécurisé...</p>
        </div>
      ) : !currentUser ? (
        /* PORTAIL VISITEUR (NON AUTHENTIFIÉ) */
        <GuestPortal
          onLoginSuccess={() => loadData()}
          posts={posts}
        />
      ) : currentUser.role === 'fan' ? (
        /* ESPACE FAN STRICTEMENT RÉSERVÉ (Page Layout dédiée Sidebar + Canvas Principal) */
        <SidebarLayout
          mobileTitle="Espace Fan CDAR"
          bottomPaddingClass="pb-20 lg:pb-6"
          contentClassName="space-y-4"
          searchQuery={fanSearchQuery}
          onSearchChange={setFanSearchQuery}
          onSearchSubmit={() => {
            setViewingArtist(null);
            if (!['feed', 'discovery'].includes(fanSubTab)) {
              handleSetFanSubTab('feed');
            }
          }}
          searchPlaceholder="Rechercher créateurs de contenu, titres, actualités..."
          sidebarProps={{
            currentUser,
            roleMode: 'fan',
            fanSubTab,
            onSelectFanTab: (tab) => handleSetFanSubTab(tab),
            postsCount: posts.length,
            followedCount: fanFollowedArtistIds.length,
            subscriptionsCount: mySubscriptionsCount,
            preferredStyles: fanPreferredStyles,
            theme,
            setTheme,
            onQuickHighlight: (hlId) => {
              setViewingArtist(null);
              if (hlId === 'lives') {
                handleSetFanSubTab('lives');
              } else if (hlId === 'music' || hlId === 'video') {
                setFeedContentTypeFilter(hlId);
                setSelectedArtistId(null);
                handleSetFanSubTab('feed');
              } else if (hlId === 'vip') {
                handleSetFanSubTab('subscriptions');
              }
            },
            onLogout: handleLogout,
          }}
        >
          {viewingArtist ? (
            <ArtistProfileFanView
              artist={viewingArtist}
              posts={posts}
              onBack={() => setViewingArtist(null)}
              onUnlockPost={handleUnlockPost}
              onSubscribeArtist={handleSubscribeArtist}
              onRequestService={(art) => {
                setServiceTargetArtist(art);
                setViewingArtist(null);
                setFanSubTab('services');
              }}
              onGoToLives={() => {
                setViewingArtist(null);
                setFanSubTab('lives');
              }}
              onGoToVipChat={() => {
                setViewingArtist(null);
                setFanSubTab('messages');
              }}
              currentFan={currentUser}
            />
          ) : (
            <>
              {fanSubTab === 'feed' && (
                <FeedView
                  posts={posts}
                  onUnlockPost={handleUnlockPost}
                  onSubscribeArtist={handleSubscribeArtist}
                  currentFan={currentUser}
                  preferredStyles={fanPreferredStyles}
                  followedArtistIds={fanFollowedArtistIds}
                  onEditPreferredStyles={() => setIsEditingFanStyles(true)}
                  onEditFollowedArtists={() => setIsEditingFanArtists(true)}
                  onToggleFollowArtist={handleToggleFollowArtist}
                  onGoToLives={(liveId) => {
                    setSelectedLiveId(liveId || null);
                    setFanSubTab('lives');
                  }}
                  onGoToVipChat={() => setFanSubTab('messages')}
                  initialContentType={feedContentTypeFilter}
                  initialArtistId={selectedArtistId || null}
                  focusPostId={focusPostId}
                  onClearFocusPost={() => setFocusPostId(null)}
                  onViewArtistProfile={(artist) => setViewingArtist(artist)}
                  externalSearchQuery={fanSearchQuery}
                  onSearchQueryChange={setFanSearchQuery}
                />
              )}

              {fanSubTab === 'discovery' && (
                <DiscoveryView
                  posts={posts}
                  onUnlockPost={handleUnlockPost}
                  onSubscribeArtist={handleSubscribeArtist}
                  onGoToLives={(liveId) => {
                    setSelectedLiveId(liveId || null);
                    setFanSubTab('lives');
                  }}
                  onGoToFeedWithArtist={(artistId) => {
                    setSelectedArtistId(artistId);
                    setFeedContentTypeFilter('ALL');
                    setFanSubTab('feed');
                  }}
                  onGoToFeedWithCategory={(catType) => {
                    setFeedContentTypeFilter(catType);
                    setSelectedArtistId(null);
                    setFanSubTab('feed');
                  }}
                  onGoToRanking={() => setFanSubTab('ranking')}
                  onViewArtistProfile={(artist) => setViewingArtist(artist)}
                  currentFan={currentUser}
                  externalSearchQuery={fanSearchQuery}
                  onSearchQueryChange={setFanSearchQuery}
                />
              )}

              {fanSubTab === 'ranking' && (
                <ArtistLeaderboard
                  context="fan"
                  currentUserId={currentUser?.id}
                  currentUser={currentUser}
                  onViewArtistProfile={(artist) => setViewingArtist(artist)}
                  onSubscribeArtist={handleSubscribeArtist}
                />
              )}

              {fanSubTab === 'subscriptions' && (
                <MySubscriptionsView />
              )}

              {fanSubTab === 'services' && (
                <FanServicesView
                  currentFan={currentUser}
                  initialArtist={serviceTargetArtist}
                  initialRequestId={selectedServiceRequestId}
                  onClearInitialArtist={() => setServiceTargetArtist(null)}
                />
              )}

              {fanSubTab === 'profile' && (
                <FanProfileView
                  currentUser={currentUser}
                  onUpdateCurrentUser={setCurrentUser}
                  onBecameArtist={() => loadData()}
                  onLogout={handleLogout}
                  theme={theme}
                  setTheme={setTheme}
                  onGoToSubscriptions={() => setFanSubTab('subscriptions')}
                  onGoToLives={(liveId) => {
                    setSelectedLiveId(liveId || null);
                    setFanSubTab('lives');
                  }}
                />
              )}

              {fanSubTab === 'lives' && (
                <LiveViewer
                  currentFan={currentUser}
                  initialLiveId={selectedLiveId}
                  onClearInitialLive={() => setSelectedLiveId(null)}
                  onOpenSubscriptionModal={(artistId) => {
                    if (artistId) setSelectedArtistId(artistId);
                    setTargetPost(null);
                    setTargetTier({ tier: 'vip', price_cfa: 10000 });
                    setPaymentModalOpen(true);
                  }}
                />
              )}

              {(fanSubTab === 'chat' || fanSubTab === 'messages') && (
                <FanVipChat
                  currentFan={currentUser}
                  initialChatMode={chatDefaultMode}
                  initialCommunityId={selectedCommunityId}
                  onOpenSubscriptionModal={(artistId) => {
                    if (artistId) setSelectedArtistId(artistId);
                    setTargetPost(null);
                    setTargetTier({ tier: 'vip', price_cfa: 10000 });
                    setPaymentModalOpen(true);
                  }}
                />
              )}
            </>
          )}
        </SidebarLayout>
      ) : currentUser.role === 'artist' ? (
        /* ESPACE CRÉATEUR DE CONTENU STRICTEMENT RÉSERVÉ */
        <div className="space-y-4">
          {/* Si le créateur de contenu n'est pas encore validé par l'admin, il n'a aucune vue du studio :
                uniquement le message d'attente et le récapitulatif de ses informations d'inscription */}
          {currentUser.kyc_status !== 'verified' ? (
            <ArtistPendingValidationView
              currentUser={currentUser}
              onRefresh={() => loadData()}
              onUpdateCurrentUser={setCurrentUser}
              onLogout={handleLogout}
            />
          ) : (
            <ArtistStudio
              wallet={wallet}
              onOpenPayout={() => setPayoutModalOpen(true)}
              onPostCreated={loadData}
              onWalletRefresh={loadData}
              currentUser={currentUser}
              onUpdateCurrentUser={setCurrentUser}
              postsCount={posts.filter((p) => p.artist_id === currentUser.id).length}
              requestedTab={artistQuickTabRequest}
              onLogout={handleLogout}
              theme={theme}
              setTheme={setTheme}
            />
          )}
        </div>
      ) : currentUser.role === 'super_admin' || currentUser.role === 'moderator' ? (
        /* ESPACE ADMINISTRATION & MODÉRATION STRICTEMENT RÉSERVÉ */
        <AdminKycView
          currentUser={currentUser}
          onUpdateCurrentUser={setCurrentUser}
          onLogout={handleLogout}
          theme={theme}
          setTheme={setTheme}
        />
      ) : (
        <div className="text-center py-12 text-rose-400 text-sm">
          Rôle non reconnu ou accès restreint.
        </div>
      )}
    </MainLayout>
  );
}

// Wrapper avec le Provider Audio Global
export default function App() {
  return (
    <AudioPlayerProvider>
      <MainApp />
    </AudioPlayerProvider>
  );
}
