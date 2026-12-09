import React, { useCallback, useEffect, useState } from 'react';
import {
  Clock,
  FileVideo,
  MessageSquare,
  Play,
  Sparkles,
  TrendingUp,
  User,
  Volume2,
} from 'lucide-react';
import { AnimatePresence, motion } from 'motion/react';
import { AuthScreen } from './components/AuthScreen';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';
import { AiChatScreen } from './components/screens/AiChatScreen';
import { AudioGenerationScreen } from './components/screens/AudioGenerationScreen';
import { CreatorStudioScreen } from './components/screens/CreatorStudioScreen';
import { HistoryScreen } from './components/screens/HistoryScreen';
import { MediaSeoScreen } from './components/screens/MediaSeoScreen';
import { ProfileScreen } from './components/screens/ProfileScreen';
import { SeoGeneratorScreen } from './components/screens/SeoGeneratorScreen';
import { logoutUser, subscribeToAuthChanges } from './services/authService';
import {
  clearUserHistory,
  deleteHistoryItem,
  getUserHistory,
} from './services/historyService';
import type { HistoryItem, TabId, UserAccount } from './types';

interface NavItem {
  id: TabId;
  label: string;
  shortLabel: string;
  Icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'seo', label: 'SEO Generator', shortLabel: 'SEO', Icon: Sparkles },
  { id: 'media', label: 'Photo / Video SEO', shortLabel: 'Media', Icon: FileVideo },
  { id: 'studio', label: 'Trends & Script', shortLabel: 'Trends', Icon: TrendingUp },
  { id: 'chat', label: 'Gemini AI Assistant', shortLabel: 'AI Voice', Icon: MessageSquare },
  { id: 'audio', label: 'Audio & Translate', shortLabel: 'Audio', Icon: Volume2 },
  { id: 'history', label: 'History', shortLabel: 'History', Icon: Clock },
  { id: 'profile', label: 'Profile & Settings', shortLabel: 'Profile', Icon: User },
];

const MOBILE_BOTTOM_TABS = NAV_ITEMS.slice(0, 5);

function TubeBoostApp() {
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<UserAccount | null>(null);
  const [activeTab, setActiveTab] = useState<TabId>('seo');
  const [historyItems, setHistoryItems] = useState<HistoryItem[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);

  useEffect(() => {
    const unsubscribe = subscribeToAuthChanges(({ authReady: ready, user: nextUser }) => {
      setAuthReady(ready);
      setUser(nextUser);
    });
    return unsubscribe;
  }, []);

  const refreshHistory = useCallback(async (userId: string) => {
    setHistoryLoading(true);
    try {
      const items = await getUserHistory(userId);
      setHistoryItems(items.filter((i) => i.type !== 'image'));
    } catch (err) {
      console.error('Failed to fetch history:', err);
    } finally {
      setHistoryLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authReady && user) {
      void refreshHistory(user.id);
    } else if (authReady && !user) {
      setHistoryItems([]);
    }
  }, [authReady, user, refreshHistory]);

  const handleLogout = async () => {
    await logoutUser();
    setUser(null);
    setActiveTab('seo');
  };

  if (!authReady) {
    return (
      <div className="min-h-screen tubeboost-canvas flex flex-col items-center justify-center p-6 gap-4">
        <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-rose-500 via-violet-600 to-sky-400 flex items-center justify-center shadow-lg shadow-violet-900/50 animate-pulse">
          <Play className="w-5 h-5 text-white fill-white ml-0.5" />
        </div>
        <p className="text-sm text-slate-300 font-medium">Loading TubeBoost...</p>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen onAuthenticated={(u) => setUser(u)} />;
  }

  const activeNav = NAV_ITEMS.find((n) => n.id === activeTab) ?? NAV_ITEMS[0];

  const handleDeleteHistoryItem = async (id: string) => {
    await deleteHistoryItem(id);
    setHistoryItems((prev) => prev.filter((item) => item.id !== id));
  };

  const handleClearAllHistory = async () => {
    await clearUserHistory(user.id);
    setHistoryItems([]);
  };

  const initials =
    user.fullName
      .split(/\s+/)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase() ?? '')
      .join('') || 'TB';

  return (
    <div className="min-h-screen tubeboost-canvas text-slate-100 flex flex-col lg:flex-row">
      {/* Desktop Frosted Glass Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 lg:left-0 z-30 glass-panel border-y-0 border-l-0 rounded-none p-5 justify-between">
        <div className="space-y-7">
          <div className="flex items-center gap-3 px-2">
            <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-rose-500 via-violet-600 to-sky-400 flex items-center justify-center shadow-lg shadow-violet-950/60 shrink-0">
              <Play className="w-4 h-4 text-white fill-white ml-0.5" />
            </div>
            <span className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap">
              TubeBoost
            </span>
          </div>

          <nav aria-label="Primary navigation" className="space-y-1.5">
            {NAV_ITEMS.map(({ id, label, Icon }) => {
              const active = activeTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setActiveTab(id)}
                  className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-xl text-sm font-medium flex items-center justify-between gap-2 transition-all whitespace-nowrap ${
                    active
                      ? 'bg-gradient-to-r from-violet-600/85 to-rose-500/75 text-white shadow-lg shadow-violet-950/50'
                      : 'text-slate-300 hover:text-white hover:bg-white/[0.06]'
                  }`}
                >
                  <span className="flex items-center gap-3 min-w-0">
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{label}</span>
                  </span>
                  {id === 'history' && historyItems.length > 0 && (
                    <span className="font-mono text-[11px] text-slate-300">
                      {historyItems.length}
                    </span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        <div className="space-y-3 pt-4 border-t border-white/10">
          <PWAInstallButton variant="sidebar" />

          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            className="w-full p-2.5 rounded-2xl bg-white/[0.04] hover:bg-white/[0.08] border border-white/10 flex items-center gap-3 text-left transition-colors"
          >
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.fullName}
                referrerPolicy="no-referrer"
                className="w-9 h-9 rounded-xl object-cover shrink-0"
              />
            ) : (
              <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-violet-600 to-rose-500 flex items-center justify-center font-display text-xs font-bold text-white shrink-0">
                {initials}
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs font-semibold text-white truncate">{user.fullName}</p>
              <p className="text-[11px] text-slate-400 truncate">@{user.username}</p>
            </div>
          </button>
        </div>
      </aside>

      {/* Mobile Sticky Header (compact 52px) */}
      <header className="lg:hidden sticky top-0 z-30 h-[52px] px-4 glass-panel border-x-0 border-t-0 rounded-none flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-rose-500 via-violet-600 to-sky-400 flex items-center justify-center shrink-0">
            <Play className="w-3.5 h-3.5 text-white fill-white ml-0.5" />
          </div>
          <span className="font-display text-sm font-bold text-white truncate">
            {activeNav.label}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <PWAInstallButton variant="compact" />
          <button
            type="button"
            onClick={() => setActiveTab('history')}
            aria-label="Open History"
            className={`min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center transition-colors ${
              activeTab === 'history'
                ? 'bg-violet-600 text-white'
                : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            <Clock className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            aria-label="Open Profile & Settings"
            className={`min-h-[40px] min-w-[40px] rounded-xl flex items-center justify-center transition-colors ${
              activeTab === 'profile'
                ? 'bg-violet-600 text-white'
                : 'text-slate-300 hover:bg-white/10'
            }`}
          >
            {user.photoURL ? (
              <img
                src={user.photoURL}
                alt={user.fullName}
                referrerPolicy="no-referrer"
                className="w-7 h-7 rounded-lg object-cover"
              />
            ) : (
              <span className="w-7 h-7 rounded-lg bg-gradient-to-br from-violet-600 to-rose-500 flex items-center justify-center text-[11px] font-bold text-white">
                {initials}
              </span>
            )}
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <main className="flex-1 lg:pl-64 pb-24 lg:pb-10">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-6 lg:py-8">
          <AnimatePresence mode="wait">
            <motion.div
              key={activeTab}
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -4 }}
              transition={{ duration: 0.12, ease: [0.16, 1, 0.3, 1] }}
            >
              {activeTab === 'seo' && (
                <SeoGeneratorScreen
                  user={user}
                  onHistorySaved={() => void refreshHistory(user.id)}
                />
              )}
              {activeTab === 'media' && (
                <MediaSeoScreen
                  user={user}
                  onHistorySaved={() => void refreshHistory(user.id)}
                />
              )}
              {activeTab === 'studio' && (
                <CreatorStudioScreen
                  user={user}
                  onHistorySaved={() => void refreshHistory(user.id)}
                />
              )}
              {activeTab === 'chat' && (
                <AiChatScreen
                  user={user}
                  onHistorySaved={() => void refreshHistory(user.id)}
                />
              )}
              {activeTab === 'audio' && (
                <AudioGenerationScreen
                  user={user}
                  onHistorySaved={() => void refreshHistory(user.id)}
                />
              )}
              {activeTab === 'history' && (
                <HistoryScreen
                  items={historyItems}
                  loading={historyLoading}
                  onDeleteOne={handleDeleteHistoryItem}
                  onClearAll={handleClearAllHistory}
                />
              )}
              {activeTab === 'profile' && (
                <ProfileScreen
                  user={user}
                  onUserUpdated={(updated) => setUser(updated)}
                  onLogout={handleLogout}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </div>
      </main>

      {/* Mobile Fixed Bottom Tab Bar (64px) */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 glass-panel border-x-0 border-b-0 rounded-none pb-safe"
      >
        <div className="grid grid-cols-5 h-16 items-center">
          {MOBILE_BOTTOM_TABS.map(({ id, shortLabel, Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`h-full flex flex-col items-center justify-center gap-1 transition-colors ${
                  active ? 'text-white' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <div
                  className={`px-3 py-1 rounded-xl transition-colors ${
                    active ? 'bg-violet-600/35 text-violet-200' : ''
                  }`}
                >
                  <Icon className="w-5 h-5" />
                </div>
                <span className="text-[10px] font-medium tracking-tight whitespace-nowrap">
                  {shortLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <OfflineIndicator />
      <TubeBoostApp />
    </ErrorBoundary>
  );
}
