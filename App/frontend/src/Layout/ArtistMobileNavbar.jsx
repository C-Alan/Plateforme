import React from 'react';
import { Flame, MessageCircle, PlusCircle, BarChart3, User } from 'lucide-react';

export default function ArtistMobileNavbar({
  activeTab,
  onSelectTab,
  pendingCollabs = 0,
}) {
  const tabs = [
    {
      id: 'feed',
      label: 'Fil & Collabs',
      icon: Flame,
      badge: pendingCollabs,
    },
    {
      id: 'messages',
      label: 'Chats',
      icon: MessageCircle,
    },
    {
      id: 'publish',
      label: 'Publier',
      icon: PlusCircle,
    },
    {
      id: 'analytics',
      label: 'Statistique',
      icon: BarChart3,
    },
    {
      id: 'profile',
      label: 'Profil',
      icon: User,
    },
  ];

  return (
    <nav className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 dark:bg-[#0E0E18]/95 backdrop-blur-xl border-t border-slate-200 dark:border-white/10 lg:hidden px-1.5 py-1.5 shadow-[0_-4px_25px_rgba(0,0,0,0.06)] dark:shadow-[0_-10px_25px_rgba(0,0,0,0.5)] transition-colors">
      <div className="max-w-lg mx-auto grid grid-cols-5 gap-1">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;

          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectTab(tab.id)}
              className={`flex flex-col items-center justify-center py-1.5 px-1 rounded-xl transition-all duration-200 relative ${
                isActive
                  ? 'text-slate-900 dark:text-white'
                  : 'text-slate-500 dark:text-gray-400 hover:text-slate-800 dark:hover:text-gray-200'
              }`}
            >
              {isActive && (
                <div className="absolute inset-0 bg-gradient-to-r from-orange-500/15 via-amber-500/15 to-orange-500/15 rounded-xl border border-orange-500/30 shadow-glow-orange -z-10"></div>
              )}

              <div className="relative">
                <Icon
                  className={`w-5 h-5 transition-transform duration-200 ${
                    isActive
                      ? 'text-[#FF7A00] scale-110'
                      : 'text-slate-500 dark:text-gray-400'
                  }`}
                />
                {tab.badge > 0 ? (
                  <span className="absolute -top-1.5 -right-2 min-w-[15px] h-[15px] px-1 rounded-full bg-rose-600 text-white text-[9px] font-black flex items-center justify-center shadow">
                    {tab.badge > 9 ? '9+' : tab.badge}
                  </span>
                ) : isActive ? (
                  <span className="absolute -top-1 -right-1 w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping"></span>
                ) : null}
              </div>

              <span
                className={`text-[10px] tracking-tight mt-0.5 transition-all truncate max-w-full ${
                  isActive
                    ? 'font-black text-orange-600 dark:text-amber-300'
                    : 'font-semibold text-slate-500 dark:text-gray-400'
                }`}
              >
                {tab.label}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
