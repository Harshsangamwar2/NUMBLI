import React from 'react';
import {
  BarChart3,
  BookOpen,
  Flame,
  Home,
  Layers,
  Trophy,
  User,
  Users,
} from 'lucide-react';
import type { AppView, NavTab } from '@shared/types';
import { XpDiamond } from './BrandPrimitives';

const MOBILE_TABS: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'learn', label: 'Learn', icon: BookOpen },
  { id: 'compete', label: 'Compete', icon: Trophy },
  { id: 'progress', label: 'Progress', icon: BarChart3 },
  { id: 'profile', label: 'Profile', icon: User },
];

const DESKTOP_NAV: { id: AppView; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'learn', label: 'Learn', icon: BookOpen },
  { id: 'compete', label: 'Compete', icon: Trophy },
  { id: 'progress', label: 'Progress', icon: BarChart3 },
  { id: 'flashcards', label: 'Flashcards', icon: Layers },
  { id: 'friends', label: 'Friends', icon: Users },
  { id: 'profile', label: 'Profile', icon: User },
];

export function Shell({
  view,
  onNavigate,
  xp,
  streak,
  isCloudSynced,
  children,
}: {
  view: AppView;
  onNavigate: (v: AppView) => void;
  xp: number;
  streak: number;
  isCloudSynced: boolean;
  children: React.ReactNode;
}) {
  const activeMobile: NavTab = view === 'flashcards' ? 'learn' : view === 'friends' ? 'profile' : view;

  return (
    <div className="min-h-screen numbli-backdrop relative">
      <div className="fixed inset-0 numbli-stars z-0" />

      <div className="relative z-10 flex min-h-screen">
        {/* Desktop Vertical Sidebar */}
        <aside className="hidden lg:flex flex-col w-64 shrink-0 border-r border-purple-500/15 px-5 py-6 sticky top-0 h-screen bg-[#07050c]/60 backdrop-blur-xl">
          <button
            onClick={() => onNavigate('home')}
            className="flex items-center gap-3 mb-8 text-left group"
          >
            <img src="/favicon.svg" alt="NUMBLI" className="w-10 h-10 rounded-xl shadow-glow-sm" />
            <div>
              <div className="font-display font-bold text-lg tracking-wide leading-tight">NUMBLI</div>
              <div className="text-[11px] n-muted">Daily brain training</div>
            </div>
          </button>

          <nav className="flex flex-col gap-1.5 flex-1">
            {DESKTOP_NAV.map((item) => {
              const Icon = item.icon;
              const active = view === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => onNavigate(item.id)}
                  className={`flex items-center gap-3 px-4 py-3 rounded-2xl text-sm font-medium transition-all ${
                    active
                      ? 'bg-purple-600/20 text-white border border-purple-500/35 shadow-glow-sm'
                      : 'text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:bg-purple-500/10 border border-transparent'
                  }`}
                >
                  <Icon className={`w-4.5 h-4.5 ${active ? 'text-purple-300' : ''}`} />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          {/* Compact stats pill */}
          <div className="n-card p-4 space-y-2.5">
            <div className="flex items-center justify-between text-sm">
              <span className="flex items-center gap-1.5 n-muted">
                <Flame className="w-4 h-4 text-purple-400" /> Streak
              </span>
              <span className="font-display font-bold">{streak}d</span>
            </div>
            <div className="flex items-center justify-between text-sm">
              <span className="flex items-center gap-1.5 n-muted">
                <XpDiamond className="w-4 h-4" /> Total XP
              </span>
              <span className="font-display font-bold">{xp.toLocaleString()}</span>
            </div>
            <div className="pt-2 border-t border-purple-500/15 flex items-center gap-2 text-[11px] n-muted">
              <span className={`w-2 h-2 rounded-full ${isCloudSynced ? 'bg-emerald-400' : 'bg-purple-400'}`} />
              <span>{isCloudSynced ? 'Synced to Neon' : 'Local practice mode'}</span>
            </div>
          </div>
        </aside>

        {/* Main Content */}
        <main className="flex-1 min-w-0 pb-28 lg:pb-12">
          {/* Mobile Top Header */}
          <header className="lg:hidden flex items-center justify-between px-4 pt-4 pb-2 sticky top-0 z-30 bg-[#050408]/75 backdrop-blur-md">
            <button onClick={() => onNavigate('home')} className="flex items-center gap-2.5">
              <img src="/favicon.svg" alt="NUMBLI" className="w-8 h-8 rounded-lg" />
              <span className="font-display font-bold text-base tracking-wide">NUMBLI</span>
            </button>
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-purple-500/12 border border-purple-500/20 text-xs font-semibold">
                <Flame className="w-3.5 h-3.5 text-purple-400" />
                <span>{streak}</span>
              </div>
              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-amber-500/10 border border-amber-400/20 text-xs font-semibold">
                <XpDiamond className="w-3.5 h-3.5" />
                <span>{xp}</span>
              </div>
            </div>
          </header>

          <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-10 py-4 lg:py-8">
            {children}
          </div>
        </main>
      </div>

      {/* Floating Bottom Pill Navigation on Mobile (matches reference image) */}
      <nav
        aria-label="Primary navigation"
        className="lg:hidden fixed bottom-3 left-1/2 -translate-x-1/2 z-40 w-[calc(100%-24px)] max-w-[380px] safe-bottom"
      >
        <div className="n-pill-nav rounded-full p-1.5 flex items-center justify-between">
          {MOBILE_TABS.map((tab) => {
            const Icon = tab.icon;
            const active = activeMobile === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => onNavigate(tab.id)}
                aria-label={tab.label}
                className={`relative flex items-center justify-center w-12 h-12 rounded-full transition-all duration-200 ${
                  active
                    ? 'bg-gradient-to-br from-purple-400 via-purple-500 to-purple-700 text-white shadow-glow'
                    : 'text-[var(--text-secondary)] hover:text-white'
                }`}
              >
                <Icon className="w-5 h-5" />
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
