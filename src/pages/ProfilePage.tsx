import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Bell, CheckCircle2, LogOut, Moon, Sun, Users, Smartphone } from 'lucide-react';
import type { DashboardData, NotificationPrefs, UserSummary } from '@shared/types';
import { DEFAULT_IST_SLOTS } from '@shared/constants';
import { apiFetch, setStoredToken } from '@/lib/api';
import { registerDeviceForPush } from '@/lib/fcm';
import { setLocalGoal } from '@/lib/localProgress';
import { GoogleSignInButton } from '@/components/GoogleSignInButton';
import { UserAvatar, XpDiamond } from '@/components/BrandPrimitives';

export function ProfilePage({
  data,
  isCloudSynced,
  googleClientId,
  theme,
  onToggleTheme,
  onSignedIn,
  onSignedOut,
  onProgressUpdated,
  onOpenFriends,
}: {
  data: DashboardData;
  isCloudSynced: boolean;
  googleClientId: string | null;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onSignedIn: (user: UserSummary) => void;
  onSignedOut: () => void;
  onProgressUpdated: () => void;
  onOpenFriends: () => void;
}) {
  const [goalXp, setGoalXp] = useState(data.user.dailyGoalXp);
  const [prefs, setPrefs] = useState<NotificationPrefs>({
    enabled: true,
    timezone: 'Asia/Kolkata',
    quietHoursStart: '22:30',
    quietHoursEnd: '07:00',
    slots: DEFAULT_IST_SLOTS,
    categories: {
      learningReminders: true,
      dailyChallenges: true,
      streakReminders: true,
      friendActivity: true,
      leaderboardChanges: true,
      achievements: true,
      competitions: true,
      progressSummaries: true,
    },
  });
  const [activeDevices, setActiveDevices] = useState(0);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [fcmConfigured, setFcmConfigured] = useState(false);

  useEffect(() => {
    setGoalXp(data.user.dailyGoalXp);
  }, [data.user.dailyGoalXp]);

  useEffect(() => {
    if (!isCloudSynced) return;
    apiFetch<{ prefs: NotificationPrefs; activeDevices: number; fcmConfigured: boolean }>('/api/notifications?action=prefs')
      .then((res) => {
        if (res.prefs) setPrefs(res.prefs);
        setActiveDevices(res.activeDevices || 0);
        setFcmConfigured(res.fcmConfigured);
      })
      .catch(() => {});
  }, [isCloudSynced]);

  async function saveGoal() {
    if (isCloudSynced) {
      await apiFetch('/api/profile', { method: 'PATCH', body: JSON.stringify({ dailyGoalXp: goalXp }) });
    } else {
      setLocalGoal(goalXp);
    }
    onProgressUpdated();
    setStatusMsg('Daily goal updated.');
  }

  async function saveNotifPrefs(next: NotificationPrefs) {
    setPrefs(next);
    if (!isCloudSynced) {
      setStatusMsg('Sign in with Google to persist push schedule across devices.');
      return;
    }
    await apiFetch('/api/notifications?action=prefs', { method: 'PUT', body: JSON.stringify(next) });
    setStatusMsg('Notification schedule saved to Neon.');
  }

  async function enablePush() {
    if (!isCloudSynced) {
      setStatusMsg('Sign in with Google first to bind your device FCM token to your account.');
      return;
    }
    const r = await registerDeviceForPush();
    setStatusMsg(r.message);
    if (r.ok) setActiveDevices((c) => c + 1);
  }

  async function sendTestPush() {
    try {
      const r = await apiFetch<{ delivered: number }>('/api/notifications?action=test', { method: 'POST' });
      setStatusMsg(`Sent test push to ${r.delivered} device(s).`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Test push failed.');
    }
  }

  async function logout() {
    try {
      await apiFetch('/api/auth?action=logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setStoredToken(null);
    onSignedOut();
  }

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      {/* User header card */}
      <div className="n-card p-6 flex flex-col sm:flex-row sm:items-center gap-5 justify-between">
        <div className="flex items-center gap-4">
          <UserAvatar name={data.user.displayName} avatarUrl={data.user.avatarUrl} size={64} ringClass="ring-2 ring-purple-400/50 shadow-glow-sm" />
          <div>
            <h1 className="font-display text-2xl font-bold">{data.user.displayName}</h1>
            <p className="text-xs n-muted mt-0.5">
              {isCloudSynced ? `@${data.user.username} · ${data.user.email}` : 'Local Practice Account'}
            </p>
            <div className="flex items-center gap-3 mt-2 text-xs">
              <span className="px-2.5 py-0.5 rounded-full bg-purple-600/25 border border-purple-400/35 text-purple-200 font-semibold">
                {data.user.league}
              </span>
              <span className="flex items-center gap-1 text-amber-300 font-mono">
                <XpDiamond className="w-3.5 h-3.5" /> {data.user.totalXp.toLocaleString()} XP
              </span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button onClick={onToggleTheme} className="n-btn-secondary px-3.5 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2">
            {theme === 'dark' ? <Sun className="w-4 h-4 text-amber-300" /> : <Moon className="w-4 h-4 text-purple-500" />}
            <span>{theme === 'dark' ? 'Light' : 'Dark'}</span>
          </button>
          <button onClick={onOpenFriends} className="n-btn-secondary px-3.5 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2">
            <Users className="w-4 h-4 text-purple-300" /> Friends
          </button>
          {isCloudSynced && (
            <button onClick={logout} className="n-btn-secondary px-3.5 py-2.5 rounded-xl text-xs font-semibold flex items-center gap-2 text-rose-300">
              <LogOut className="w-4 h-4" /> Sign out
            </button>
          )}
        </div>
      </div>

      {/* Sign in section for cross-device sync */}
      {!isCloudSynced && (
        <div className="n-card p-5 space-y-3 border-purple-500/30">
          <div className="font-display font-semibold text-base">Sign in with Google</div>
          <p className="text-xs sm:text-sm n-muted">
            Sync XP, streaks, flashcards, friendships, leaderboard rankings, and 5× daily push notifications across laptop and Android via Neon PostgreSQL.
          </p>
          <GoogleSignInButton
            clientId={googleClientId}
            onSuccess={onSignedIn}
            onError={(m) => setStatusMsg(m)}
          />
        </div>
      )}

      {statusMsg && (
        <div className="px-4 py-3 rounded-2xl bg-purple-600/15 border border-purple-400/35 text-xs sm:text-sm text-purple-100 flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-purple-300 shrink-0" />
          <span>{statusMsg}</span>
        </div>
      )}

      {/* Daily goal preference */}
      <div className="n-card p-5 space-y-3">
        <h2 className="font-display font-semibold text-base">Daily XP Goal</h2>
        <div className="flex flex-wrap items-center gap-2.5">
          {[30, 50, 100, 150, 200].map((val) => (
            <button
              key={val}
              onClick={() => setGoalXp(val)}
              className={`px-3.5 py-2 rounded-xl text-xs font-mono font-semibold border ${
                goalXp === val ? 'bg-purple-600/30 border-purple-400 text-white' : 'bg-white/[0.03] border-purple-500/15 n-muted'
              }`}
            >
              {val} XP
            </button>
          ))}
          <button onClick={saveGoal} className="n-btn-primary px-4 py-2 rounded-xl text-xs font-semibold ml-auto">
            Save Goal
          </button>
        </div>
      </div>

      {/* 5 Daily IST Notifications (FCM) */}
      <div className="n-card p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="font-display font-semibold text-base flex items-center gap-2">
              <Bell className="w-4 h-4 text-purple-400" /> 5 Daily Push Notifications (IST)
            </h2>
            <p className="text-xs n-muted mt-0.5">
              Delivered via Firebase Cloud Messaging HTTP v1 · Timezone: {prefs.timezone} · {activeDevices} active device(s)
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button onClick={enablePush} className="n-btn-primary px-3.5 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5">
              <Smartphone className="w-3.5 h-3.5" /> Enable Push
            </button>
            {fcmConfigured && activeDevices > 0 && (
              <button onClick={sendTestPush} className="n-btn-secondary px-3 py-2 rounded-xl text-xs font-semibold">
                Test
              </button>
            )}
          </div>
        </div>

        {/* 5 IST time slots */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {prefs.slots.map((slot, idx) => (
            <button
              key={slot.id}
              onClick={() => {
                const slots = prefs.slots.map((s, i) => (i === idx ? { ...s, enabled: !s.enabled } : s));
                saveNotifPrefs({ ...prefs, slots });
              }}
              className={`p-3.5 rounded-2xl border text-left transition-all flex items-center justify-between gap-3 ${
                slot.enabled ? 'bg-purple-600/15 border-purple-400/35' : 'bg-white/[0.02] border-white/[0.06] opacity-60'
              }`}
            >
              <div>
                <div className="font-mono text-sm font-bold text-purple-200">{slot.time}</div>
                <div className="text-xs n-muted mt-0.5">{slot.label}</div>
              </div>
              <span className={`w-9 h-5 rounded-full p-0.5 transition-colors flex ${slot.enabled ? 'bg-purple-500 justify-end' : 'bg-white/15 justify-start'}`}>
                <span className="w-4 h-4 rounded-full bg-white shadow" />
              </span>
            </button>
          ))}
        </div>

        {/* Quiet hours */}
        <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-purple-500/10 text-xs">
          <span className="n-muted">Quiet Hours:</span>
          <input
            type="time"
            value={prefs.quietHoursStart}
            onChange={(e) => saveNotifPrefs({ ...prefs, quietHoursStart: e.target.value })}
            className="bg-black/40 border border-purple-500/25 rounded-lg px-2 py-1 font-mono"
          />
          <span className="n-muted">to</span>
          <input
            type="time"
            value={prefs.quietHoursEnd}
            onChange={(e) => saveNotifPrefs({ ...prefs, quietHoursEnd: e.target.value })}
            className="bg-black/40 border border-purple-500/25 rounded-lg px-2 py-1 font-mono"
          />
        </div>
      </div>
    </motion.div>
  );
}
