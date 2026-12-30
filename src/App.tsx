import React, { useCallback, useEffect, useState } from 'react';
import type { AppView, DashboardData, SubjectSlug, UserSummary } from '@shared/types';
import { apiFetch } from '@/lib/api';
import { buildLocalDashboard } from '@/lib/localProgress';
import { Shell } from '@/components/Shell';
import { HomePage } from '@/pages/HomePage';
import { LearnPage } from '@/pages/LearnPage';
import { CompetePage } from '@/pages/CompetePage';
import { ProgressPage } from '@/pages/ProgressPage';
import { FlashcardsPage } from '@/pages/FlashcardsPage';
import { FriendsPage } from '@/pages/FriendsPage';
import { ProfilePage } from '@/pages/ProfilePage';

function pathToView(pathname: string): AppView {
  const clean = pathname.replace(/^\//, '').split('/')[0];
  if (['learn', 'compete', 'progress', 'flashcards', 'friends', 'profile'].includes(clean)) {
    return clean as AppView;
  }
  return 'home';
}

export function App() {
  const [view, setView] = useState<AppView>(() => pathToView(window.location.pathname));
  const [learnSubject, setLearnSubject] = useState<SubjectSlug>('math');
  const [theme, setTheme] = useState<'dark' | 'light'>(() =>
    localStorage.getItem('numbli_theme') === 'light' ? 'light' : 'dark'
  );

  const [isCloudSynced, setIsCloudSynced] = useState(false);
  const [googleClientId, setGoogleClientId] = useState<string | null>(
    import.meta.env.VITE_GOOGLE_CLIENT_ID || null
  );
  const [dashboard, setDashboard] = useState<DashboardData>(() => buildLocalDashboard());

  useEffect(() => {
    document.documentElement.classList.toggle('light', theme === 'light');
    document.documentElement.classList.toggle('dark', theme === 'dark');
    localStorage.setItem('numbli_theme', theme);
  }, [theme]);

  useEffect(() => {
    const onPop = () => setView(pathToView(window.location.pathname));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  const navigate = useCallback((v: AppView) => {
    setView(v);
    const nextPath = v === 'home' ? '/' : `/${v}`;
    if (window.location.pathname !== nextPath) {
      window.history.pushState({}, '', nextPath);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const refreshData = useCallback(async () => {
    if (isCloudSynced) {
      try {
        const res = await apiFetch<DashboardData>('/api/profile');
        setDashboard(res);
        return;
      } catch {
        setIsCloudSynced(false);
      }
    }
    setDashboard(buildLocalDashboard());
  }, [isCloudSynced]);

  // Initial auth + config probe
  useEffect(() => {
    apiFetch<{ googleClientId: string | null }>('/api/auth?action=config')
      .then((cfg) => {
        if (cfg.googleClientId) setGoogleClientId(cfg.googleClientId);
      })
      .catch(() => {});

    apiFetch<{ user: UserSummary | null; dbConfigured: boolean }>('/api/auth?action=me')
      .then(async (res) => {
        if (res.user && res.dbConfigured) {
          setIsCloudSynced(true);
          const dash = await apiFetch<DashboardData>('/api/profile');
          setDashboard(dash);
          if (dash.user.theme === 'light' || dash.user.theme === 'dark') {
            setTheme(dash.user.theme);
          }
        }
      })
      .catch(() => {
        setIsCloudSynced(false);
      });
  }, []);

  const handleStartSubject = (slug: SubjectSlug) => {
    setLearnSubject(slug);
    navigate('learn');
  };

  const handleSignedIn = async (_user: UserSummary) => {
    setIsCloudSynced(true);
    try {
      const dash = await apiFetch<DashboardData>('/api/profile');
      setDashboard(dash);
    } catch {
      // ignore
    }
  };

  const handleSignedOut = () => {
    setIsCloudSynced(false);
    setDashboard(buildLocalDashboard());
  };

  const handleToggleTheme = () => {
    const next = theme === 'dark' ? 'light' : 'dark';
    setTheme(next);
    if (isCloudSynced) {
      apiFetch('/api/profile', { method: 'PATCH', body: JSON.stringify({ theme: next }) }).catch(() => {});
    }
  };

  return (
    <Shell
      view={view}
      onNavigate={navigate}
      xp={dashboard.user.totalXp}
      streak={dashboard.user.currentStreak}
      isCloudSynced={isCloudSynced}
    >
      {view === 'home' && (
        <HomePage
          data={dashboard}
          isCloudSynced={isCloudSynced}
          onNavigate={navigate}
          onStartSubject={handleStartSubject}
        />
      )}
      {view === 'learn' && (
        <LearnPage
          initialSubject={learnSubject}
          isCloudSynced={isCloudSynced}
          onProgressUpdated={refreshData}
          onOpenFlashcards={() => navigate('flashcards')}
        />
      )}
      {view === 'compete' && (
        <CompetePage
          isCloudSynced={isCloudSynced}
          userXp={dashboard.user.totalXp}
          onProgressUpdated={refreshData}
        />
      )}
      {view === 'progress' && (
        <ProgressPage data={dashboard} onPracticeSubject={handleStartSubject} />
      )}
      {view === 'flashcards' && (
        <FlashcardsPage isCloudSynced={isCloudSynced} onProgressUpdated={refreshData} />
      )}
      {view === 'friends' && (
        <FriendsPage
          isCloudSynced={isCloudSynced}
          userXp={dashboard.user.totalXp}
          onGoToProfile={() => navigate('profile')}
        />
      )}
      {view === 'profile' && (
        <ProfilePage
          data={dashboard}
          isCloudSynced={isCloudSynced}
          googleClientId={googleClientId}
          theme={theme}
          onToggleTheme={handleToggleTheme}
          onSignedIn={handleSignedIn}
          onSignedOut={handleSignedOut}
          onProgressUpdated={refreshData}
          onOpenFriends={() => navigate('friends')}
        />
      )}
    </Shell>
  );
}

export default App;
