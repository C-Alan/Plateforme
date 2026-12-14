const API_BASE = '/api/v1';

export async function apiRequest(endpoint, options = {}) {
  const token = localStorage.getItem('cdar_token');
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
    ...options.headers,
  };

  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers,
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({ detail: 'Erreur réseau' }));
    if (response.status === 401 && token && !endpoint.startsWith('/auth/login')) {
      localStorage.removeItem('cdar_token');
      window.dispatchEvent(new CustomEvent('cdar:session-expired'));
    }
    const err = new Error(errorData.detail || 'Une erreur est survenue');
    err.status = response.status;
    throw err;
  }

  return response.json();
}

// Authentification
export const apiLogin = (login, password, replaceOldest = false) =>
  apiRequest('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ login, password, replace_oldest: replaceOldest })
  });

export const apiLogout = () =>
  apiRequest('/auth/logout', { method: 'POST' });

export const apiGetMySessions = () =>
  apiRequest('/auth/sessions');

export const apiRevokeSession = (sessionId) =>
  apiRequest(`/auth/sessions/${sessionId}`, { method: 'DELETE' });

export const apiBecomeArtist = (data) =>
  apiRequest('/auth/become-artist', { method: 'POST', body: JSON.stringify(data) });

export const apiRegisterFan = (data) =>
  apiRequest('/auth/register/fan', { method: 'POST', body: JSON.stringify(data) });

export const apiRegisterArtist = (data) =>
  apiRequest('/auth/register/artist', { method: 'POST', body: JSON.stringify(data) });

export const apiGetMe = () =>
  apiRequest('/auth/me');

export const apiUpdateProfile = (data) =>
  apiRequest('/auth/me', { method: 'PUT', body: JSON.stringify(data) });

// Publications & Feed
export const apiGetFeed = (params = {}) => {
  const queryParams = new URLSearchParams();
  if (params.query) queryParams.append('query', params.query);
  if (params.content_type) queryParams.append('content_type', params.content_type);
  if (params.artist_id) queryParams.append('artist_id', params.artist_id);
  if (params.visibility) queryParams.append('visibility', params.visibility);
  if (params.styles) queryParams.append('styles', Array.isArray(params.styles) ? params.styles.join(',') : params.styles);
  if (params.personalized) queryParams.append('personalized', 'true');
  const qs = queryParams.toString();
  return apiRequest(`/posts/feed${qs ? `?${qs}` : ''}`);
};

export const apiGetArtists = (params = {}) => {
  const queryParams = new URLSearchParams();
  if (params.query) queryParams.append('query', params.query);
  if (params.category) queryParams.append('category', params.category);
  if (params.styles) queryParams.append('styles', Array.isArray(params.styles) ? params.styles.join(',') : params.styles);
  const qs = queryParams.toString();
  return apiRequest(`/posts/artists${qs ? `?${qs}` : ''}`);
};

export const apiToggleFollowArtist = (artistId) =>
  apiRequest(`/posts/artists/${artistId}/follow`, { method: 'POST' });

export const apiCreatePost = (postData) =>
  apiRequest('/posts/', { method: 'POST', body: JSON.stringify(postData) });

// Commentaires sur Publications
export const apiGetPostComments = (postId) =>
  apiRequest(`/posts/${postId}/comments`);

export const apiAddPostComment = (postId, content) =>
  apiRequest(`/posts/${postId}/comments`, {
    method: 'POST',
    body: JSON.stringify({ content })
  });

export const apiDeletePostComment = (postId, commentId) =>
  apiRequest(`/posts/${postId}/comments/${commentId}`, { method: 'DELETE' });

export const apiTogglePostLike = (postId) =>
  apiRequest(`/posts/${postId}/like`, { method: 'POST' });

export const apiRecordPostView = (postId, interactionType = 'view') =>
  apiRequest(`/posts/${postId}/engage`, {
    method: 'POST',
    body: JSON.stringify({ interaction_type: interactionType })
  });

export const apiGetFansRanking = (params = {}) => {
  const qs = new URLSearchParams();
  if (params.artist_id && params.artist_id !== 'all') qs.append('artist_id', params.artist_id);
  if (params.sort_by) qs.append('sort_by', params.sort_by);
  const queryStr = qs.toString();
  return apiRequest(`/posts/fans/ranking${queryStr ? `?${queryStr}` : ''}`);
};

// Notifications Créateur de Contenu (Likes & Commentaires)
export const apiGetArtistNotifications = (notifType) =>
  apiRequest(`/notifications/${notifType && notifType !== 'all' ? `?notif_type=${notifType}` : ''}`);

export const apiMarkNotificationRead = (notifId) =>
  apiRequest(`/notifications/${notifId}/read`, { method: 'POST' });

export const apiMarkAllNotificationsRead = () =>
  apiRequest('/notifications/read-all', { method: 'POST' });

// Services Personnalisés Fan-Créateur de Contenu & Régulation Admin
export const apiGetMyServiceRequests = () =>
  apiRequest('/services/my-requests');

export const apiCreateServiceRequest = (data) =>
  apiRequest('/services/', { method: 'POST', body: JSON.stringify(data) });

export const apiRespondServiceRequest = (requestId, data) =>
  apiRequest(`/services/${requestId}/respond`, { method: 'POST', body: JSON.stringify(data) });

export const apiSendServiceMessage = (requestId, data) =>
  apiRequest(`/services/${requestId}/messages`, { method: 'POST', body: JSON.stringify(data) });

export const apiGetAdminServiceRequests = (status) =>
  apiRequest(`/services/admin/all${status && status !== 'all' ? `?status=${status}` : ''}`);

export const apiRegulateServiceRequest = (requestId, data) =>
  apiRequest(`/services/admin/${requestId}/regulate`, { method: 'POST', body: JSON.stringify(data) });

// Collaborations entre Créateurs de Contenu
export const apiGetCollaborations = () =>
  apiRequest('/collaborations/');

export const apiCreateCollaboration = (data) =>
  apiRequest('/collaborations/', { method: 'POST', body: JSON.stringify(data) });

export const apiRespondCollaboration = (collabId, data) =>
  apiRequest(`/collaborations/${collabId}/respond`, { method: 'POST', body: JSON.stringify(data) });

export const apiSendCollaborationMessage = (collabId, content) =>
  apiRequest(`/collaborations/${collabId}/messages`, {
    method: 'POST',
    body: JSON.stringify({ content })
  });

// Abonnements & Paliers
export const apiGetArtistTiers = (artistId) =>
  apiRequest(`/subscriptions/artist/${artistId}/tiers`);

export const apiUpdateMyTiers = (tiers) =>
  apiRequest('/subscriptions/my-tiers', { method: 'PUT', body: JSON.stringify(tiers) });

export const apiGetMySubscriptions = () =>
  apiRequest('/subscriptions/my-subscriptions');

export const apiToggleAutoRenew = (subId, autoRenew) =>
  apiRequest(`/subscriptions/${subId}/auto-renew`, {
    method: 'PATCH',
    body: JSON.stringify({ auto_renew: autoRenew }),
  });

export const apiCancelSubscription = (subId) =>
  apiRequest(`/subscriptions/${subId}/cancel`, { method: 'POST' });

// Passerelle de Paiement Mobile Money & Cartes
export const apiCheckout = (payload) =>
  apiRequest('/payments/checkout', { method: 'POST', body: JSON.stringify(payload) });

export const apiMockCheckout = apiCheckout;

export const apiSendTip = (payload) =>
  apiRequest('/payments/tip', { method: 'POST', body: JSON.stringify(payload) });

export const apiGetMyTransactions = () =>
  apiRequest('/payments/my-transactions');

// Portefeuille & Retraits
export const apiGetWalletBalance = () =>
  apiRequest('/wallet/balance');

export const apiGetTransactions = () =>
  apiRequest('/wallet/transactions');

export const apiRequestPayout = (payoutData) =>
  apiRequest('/wallet/payout-request', { method: 'POST', body: JSON.stringify(payoutData) });

export const apiGetPayoutHistory = () =>
  apiRequest('/wallet/payouts');

export const apiGetArtistAnalytics = () =>
  apiRequest('/wallet/analytics');

// Administration & Modération
export const apiGetPendingArtists = () =>
  apiRequest('/admin/pending-artists');

export const apiApproveArtist = (artistId) =>
  apiRequest(`/admin/approve-artist/${artistId}`, { method: 'POST' });

export const apiRejectArtist = (artistId, reason = null) =>
  apiRequest(`/admin/reject-artist/${artistId}`, {
    method: 'POST',
    ...(reason ? { body: JSON.stringify({ reason }) } : {}),
  });

export const apiGetAdminPayouts = (status = '') =>
  apiRequest(`/admin/payouts${status ? `?status=${encodeURIComponent(status)}` : ''}`);

export const apiReviewAdminPayout = (payoutId, action, adminNote = '') =>
  apiRequest(`/admin/payouts/${payoutId}/review`, {
    method: 'POST',
    body: JSON.stringify({ action, admin_note: adminNote || null }),
  });

export const apiGetAdminUsers = (params = {}) => {
  const q = new URLSearchParams();
  if (params.role) q.append('role', params.role);
  if (params.search) q.append('search', params.search);
  const qs = q.toString();
  return apiRequest(`/admin/users${qs ? `?${qs}` : ''}`);
};

export const apiSuspendUser = (userId, reason) =>
  apiRequest(`/admin/users/${userId}/suspend`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });

export const apiReactivateUser = (userId) =>
  apiRequest(`/admin/users/${userId}/reactivate`, { method: 'POST' });

export const apiGetAdminAuditLogs = (limit = 100) =>
  apiRequest(`/admin/audit-logs?limit=${limit}`);

export const apiGetPlatformStats = () =>
  apiRequest('/admin/stats');

export const apiGetAdminPosts = (params = {}) => {
  const q = new URLSearchParams();
  if (params.status) q.append('status', params.status);
  if (params.search) q.append('search', params.search);
  if (params.artist_id) q.append('artist_id', params.artist_id);
  const qs = q.toString();
  return apiRequest(`/admin/posts${qs ? `?${qs}` : ''}`);
};

export const apiModeratePost = (postId, payload) =>
  apiRequest(`/admin/posts/${postId}/moderate`, { method: 'POST', body: JSON.stringify(payload) });

export const apiDeletePostAdmin = (postId) =>
  apiRequest(`/admin/posts/${postId}`, { method: 'DELETE' });

export const apiGetAdminLives = () =>
  apiRequest('/admin/lives');

export const apiInterveneLive = (liveId, payload) =>
  apiRequest(`/admin/lives/${liveId}/intervene`, { method: 'POST', body: JSON.stringify(payload) });

export const apiGetArtistsRevenues = () =>
  apiRequest('/admin/artists/revenues');

export const apiGetArtistsRanking = (params = {}) => {
  const q = new URLSearchParams();
  if (params.sort_by) q.append('sort_by', params.sort_by);
  if (params.category) q.append('category', params.category);
  if (params.country) q.append('country', params.country);
  if (params.kyc_status) q.append('kyc_status', params.kyc_status);
  const qs = q.toString();
  return apiRequest(`/posts/artists/ranking${qs ? `?${qs}` : ''}`);
};

// Lives & Directs
export const apiGetActiveLives = () =>
  apiRequest('/lives/active');

export const apiGetLiveDetail = (liveId) =>
  apiRequest(`/lives/${liveId}`);

export const apiJoinLive = (liveId) =>
  apiRequest(`/lives/${liveId}/join`, { method: 'POST' });

export const apiLeaveLive = (liveId) =>
  apiRequest(`/lives/${liveId}/leave`, { method: 'POST' });

export const apiCreateLive = (data) =>
  apiRequest('/lives', { method: 'POST', body: JSON.stringify(data) });

export const apiStartLive = (liveId) =>
  apiRequest(`/lives/${liveId}/start`, { method: 'POST' });

export const apiStopLive = (liveId, payload = null) =>
  apiRequest(`/lives/${liveId}/stop`, {
    method: 'POST',
    ...(payload ? { body: JSON.stringify(payload) } : {}),
  });

export const apiPurchaseLiveTicket = (liveId, data) =>
  apiRequest(`/lives/${liveId}/ticket`, { method: 'POST', body: JSON.stringify(data) });

export const apiGetLiveMessages = (liveId) =>
  apiRequest(`/lives/${liveId}/messages`);

export const apiSendLiveMessage = (liveId, content) =>
  apiRequest(`/lives/${liveId}/messages`, { method: 'POST', body: JSON.stringify({ message: content }) });

export const apiSendLiveTip = (liveId, data) =>
  apiRequest(`/lives/${liveId}/tip`, { method: 'POST', body: JSON.stringify(data) });

export const apiGetLiveModerators = (liveId) =>
  apiRequest(`/lives/${liveId}/moderators`);

export const apiAddLiveModerator = (liveId, userId) =>
  apiRequest(`/lives/${liveId}/moderators`, { method: 'POST', body: JSON.stringify({ user_id: userId }) });

export const apiRemoveLiveModerator = (liveId, userId, revokeCommunityLive = false) =>
  apiRequest(`/lives/${liveId}/moderators/${userId}?revoke_community_live=${revokeCommunityLive ? 'true' : 'false'}`, { method: 'DELETE' });

export const apiDeleteLiveMessage = (liveId, messageId) =>
  apiRequest(`/lives/${liveId}/messages/${messageId}`, { method: 'DELETE' });

export const apiModerateLiveUser = (liveId, payload) =>
  apiRequest(`/lives/${liveId}/moderate-user`, { method: 'POST', body: JSON.stringify(payload) });

export const apiPinLiveMessage = (liveId, message) =>
  apiRequest(`/lives/${liveId}/pin`, { method: 'POST', body: JSON.stringify({ message }) });

export const apiSetLiveSlowMode = (liveId, seconds) =>
  apiRequest(`/lives/${liveId}/slow-mode`, { method: 'POST', body: JSON.stringify({ seconds }) });

export const apiGetLivePolls = (liveId) =>
  apiRequest(`/lives/${liveId}/polls`);

export const apiCreateLivePoll = (liveId, question, options) =>
  apiRequest(`/lives/${liveId}/polls`, { method: 'POST', body: JSON.stringify({ question, options }) });

export const apiVoteLivePoll = (liveId, pollId, optionId) =>
  apiRequest(`/lives/${liveId}/polls/${pollId}/vote`, { method: 'POST', body: JSON.stringify({ option_id: optionId }) });

// Messagerie Directe VIP
export const apiGetConversations = () =>
  apiRequest('/messaging/conversations');

export const apiCheckMessagingEligibility = (artistId) =>
  apiRequest(`/messaging/eligibility/${artistId}`);

export const apiGetConversationMessages = (conversationId) =>
  apiRequest(`/messaging/conversations/${conversationId}/messages`);

export const apiSendDirectMessage = (targetId, data) =>
  apiRequest(`/messaging/${targetId}/send`, { method: 'POST', body: JSON.stringify(data) });

// Communauté & Fan Club Officiel Créateur de Contenu
export const apiGetCommunities = (artistId) =>
  apiRequest(`/community/list${artistId ? `?artist_id=${artistId}` : ''}`);

export const apiGetMyCommunity = () =>
  apiRequest('/community/my-community');

export const apiCreateCommunity = (data) =>
  apiRequest('/community/create', { method: 'POST', body: JSON.stringify(data) });

export const apiUpdateCommunitySettings = (data) =>
  apiRequest('/community/settings', { method: 'PUT', body: JSON.stringify(data) });

export const apiCreateCommunityAnnouncement = (data) =>
  apiRequest('/community/announcements', { method: 'POST', body: JSON.stringify(data) });

export const apiDeleteCommunityAnnouncement = (announcementId) =>
  apiRequest(`/community/announcements/${announcementId}`, { method: 'DELETE' });

export const apiCreateCommunityPoll = (data) =>
  apiRequest('/community/polls', { method: 'POST', body: JSON.stringify(data) });

export const apiVoteCommunityPoll = (pollId, optionId) =>
  apiRequest(`/community/polls/${pollId}/vote`, { method: 'POST', body: JSON.stringify({ option_id: optionId }) });

export const apiManageCommunityMember = (memberId, data) =>
  apiRequest(`/community/members/${memberId}/manage`, { method: 'PUT', body: JSON.stringify(data) });

export const apiJoinCommunity = (communityId) =>
  apiRequest(`/community/${communityId}/join`, { method: 'POST' });

export const apiGetCommunityMessages = (communityId) =>
  apiRequest(`/community/${communityId}/messages`);

export const apiSendCommunityMessage = (communityId, content) =>
  apiRequest(`/community/${communityId}/messages`, { method: 'POST', body: JSON.stringify({ content }) });

export const apiDeleteCommunityMessage = (communityId, messageId) =>
  apiRequest(`/community/${communityId}/messages/${messageId}`, { method: 'DELETE' });

export const apiModerateCommunityMember = (communityId, memberId, data) =>
  apiRequest(`/community/${communityId}/members/${memberId}/moderate`, { method: 'PUT', body: JSON.stringify(data) });

export const apiCreateCommunityAnnouncementAsModerator = (communityId, data) =>
  apiRequest(`/community/${communityId}/announcements`, { method: 'POST', body: JSON.stringify(data) });

// Signalement Post
export const apiReportPost = (postId, reason) =>
  apiRequest(`/posts/${postId}/report`, { method: 'POST', body: JSON.stringify({ reason }) });

// Notifications Fan
export const apiGetFanNotifications = () =>
  apiRequest('/notifications/fan');

export const apiMarkFanNotificationRead = (notifId) =>
  apiRequest(`/notifications/fan/${notifId}/read`, { method: 'POST' });

export const apiMarkAllFanNotificationsRead = () =>
  apiRequest('/notifications/fan/read-all', { method: 'POST' });

// Séquestre & Livraison Services Personnalisés
export const apiPayServiceEscrow = (requestId, paymentMethod = 'orange_money') =>
  apiRequest(`/services/${requestId}/pay-escrow`, { method: 'POST', body: JSON.stringify({ payment_method: paymentMethod }) });

export const apiDeliverService = (requestId, payload) =>
  apiRequest(`/services/${requestId}/deliver`, { method: 'POST', body: JSON.stringify(payload) });

export const apiConfirmServiceDelivery = (requestId) =>
  apiRequest(`/services/${requestId}/confirm-delivery`, { method: 'POST' });

export const apiDisputeServiceRequest = (requestId, reason) =>
  apiRequest(`/services/${requestId}/dispute`, {
    method: 'POST',
    body: JSON.stringify({ reason }),
  });


