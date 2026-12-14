export const LIVE_RTC_CONFIG = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

export function getLiveWebSocketUrl(liveId) {
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  const token = localStorage.getItem('cdar_token') || '';
  return `${protocol}//${window.location.host}/api/v1/lives/${liveId}/ws?token=${encodeURIComponent(token)}`;
}
