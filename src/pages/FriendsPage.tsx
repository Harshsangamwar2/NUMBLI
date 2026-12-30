import React, { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Check, Flame, Search, UserMinus, UserPlus, Users } from 'lucide-react';
import type { FriendItem } from '@shared/types';
import { apiFetch } from '@/lib/api';
import { UserAvatar, XpDiamond } from '@/components/BrandPrimitives';

interface FeedRow {
  id: string;
  displayName: string;
  username: string;
  avatarUrl: string | null;
  type: string;
  title: string;
  xpDelta: number;
  createdAt: string;
}

export function FriendsPage({
  isCloudSynced,
  userXp,
  onGoToProfile,
}: {
  isCloudSynced: boolean;
  userXp: number;
  onGoToProfile: () => void;
}) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<FriendItem[]>([]);
  const [friends, setFriends] = useState<FriendItem[]>([]);
  const [feed, setFeed] = useState<FeedRow[]>([]);
  const [loading, setLoading] = useState(false);

  async function refresh() {
    if (!isCloudSynced) return;
    setLoading(true);
    try {
      const res = await apiFetch<{ friends: FriendItem[]; feed: FeedRow[] }>('/api/social?action=friends');
      setFriends(res.friends || []);
      setFeed(res.feed || []);
    } catch {
      setFriends([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    refresh();
  }, [isCloudSynced]);

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    if (!isCloudSynced || query.trim().length < 2) return;
    try {
      const res = await apiFetch<{ users: FriendItem[] }>(`/api/social?action=search&q=${encodeURIComponent(query.trim())}`);
      setResults(res.users || []);
    } catch {
      setResults([]);
    }
  }

  async function act(action: 'add' | 'accept' | 'remove', userId: string) {
    await apiFetch(`/api/social?action=${action}`, { method: 'POST', body: JSON.stringify({ userId }) });
    await refresh();
    if (query.trim().length >= 2) {
      const res = await apiFetch<{ users: FriendItem[] }>(`/api/social?action=search&q=${encodeURIComponent(query.trim())}`);
      setResults(res.users || []);
    }
  }

  if (!isCloudSynced) {
    return (
      <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="max-w-lg mx-auto">
        <div className="n-card p-8 text-center space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-purple-600/20 border border-purple-500/30 flex items-center justify-center mx-auto">
            <Users className="w-7 h-7 text-purple-300" />
          </div>
          <h1 className="font-display text-2xl font-bold">Friends &amp; Activity Feed</h1>
          <p className="text-sm n-muted">
            Sign in with Google to search real learners, add friends, compare XP &amp; competition scores, and follow live activity from Neon PostgreSQL.
          </p>
          <button onClick={onGoToProfile} className="n-btn-primary px-6 py-3 rounded-2xl text-sm font-semibold">
            Sign in on Profile
          </button>
        </div>
      </motion.div>
    );
  }

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-bold">Friends</h1>
        <p className="n-muted text-sm mt-1">Compare XP, streaks, achievements, and real training activity.</p>
      </div>

      {/* Search users */}
      <form onSubmit={handleSearch} className="flex gap-2">
        <div className="relative flex-1">
          <Search className="w-4 h-4 n-muted absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search by username or name…"
            className="w-full pl-10 pr-4 py-3 rounded-2xl bg-[#15121d] border border-purple-500/25 focus:border-purple-400 focus:outline-none text-sm"
          />
        </div>
        <button type="submit" className="n-btn-primary px-5 rounded-2xl text-sm font-semibold">Search</button>
      </form>

      {results.length > 0 && (
        <div className="n-card p-4 space-y-2">
          <div className="text-xs uppercase tracking-wider n-muted font-semibold px-1">Search Results</div>
          {results.map((u) => (
            <div key={u.id} className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-white/[0.025]">
              <div className="flex items-center gap-3 min-w-0">
                <UserAvatar name={u.displayName} avatarUrl={u.avatarUrl} size={36} />
                <div className="min-w-0">
                  <div className="text-sm font-semibold truncate">{u.displayName}</div>
                  <div className="text-xs n-muted truncate">@{u.username} · {u.league}</div>
                </div>
              </div>
              {u.status === 'none' && (
                <button onClick={() => act('add', u.id)} className="n-btn-primary px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1">
                  <UserPlus className="w-3.5 h-3.5" /> Add
                </button>
              )}
              {u.status === 'pending_sent' && <span className="text-xs n-muted">Pending</span>}
              {u.status === 'pending_received' && (
                <button onClick={() => act('accept', u.id)} className="n-btn-primary px-3 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1">
                  <Check className="w-3.5 h-3.5" /> Accept
                </button>
              )}
              {u.status === 'accepted' && <span className="text-xs text-emerald-300 font-medium">Friends</span>}
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Friends list */}
        <div className="n-card p-5 space-y-3">
          <h2 className="font-display font-semibold text-base">Your Circle ({friends.length})</h2>
          {loading ? (
            <p className="text-sm n-muted">Loading…</p>
          ) : friends.length === 0 ? (
            <p className="text-sm n-muted py-6 text-center">No friends added yet. Search above to connect.</p>
          ) : (
            <div className="space-y-2.5">
              {friends.map((f) => {
                const diff = f.totalXp - userXp;
                return (
                  <div key={f.id} className="p-3.5 rounded-2xl bg-white/[0.025] border border-purple-500/10 flex items-center gap-3">
                    <UserAvatar name={f.displayName} avatarUrl={f.avatarUrl} size={40} />
                    <div className="flex-1 min-w-0">
                      <div className="text-sm font-semibold truncate">{f.displayName}</div>
                      <div className="text-[11px] n-muted flex items-center gap-2 flex-wrap">
                        <span className="flex items-center gap-0.5 text-amber-300"><XpDiamond className="w-3 h-3" /> {f.totalXp}</span>
                        <span className="flex items-center gap-0.5 text-purple-300"><Flame className="w-3 h-3" /> {f.currentStreak}d</span>
                        <span>{f.achievementsCount} badges</span>
                      </div>
                      <div className="text-[10px] n-muted mt-0.5">
                        {diff === 0 ? 'Tied with you' : diff > 0 ? `${diff} XP ahead` : `${Math.abs(diff)} XP behind you`}
                      </div>
                    </div>
                    {f.status === 'pending_received' ? (
                      <button onClick={() => act('accept', f.id)} className="n-btn-primary px-3 py-1.5 rounded-xl text-xs font-semibold">Accept</button>
                    ) : (
                      <button onClick={() => act('remove', f.id)} className="p-2 rounded-xl hover:bg-rose-500/15 text-rose-300" aria-label="Remove friend">
                        <UserMinus className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Real Activity Feed */}
        <div className="n-card p-5 space-y-3">
          <h2 className="font-display font-semibold text-base">Activity Feed</h2>
          {feed.length === 0 ? (
            <p className="text-sm n-muted py-6 text-center">No recent events yet.</p>
          ) : (
            <div className="space-y-2.5 max-h-[420px] overflow-y-auto pr-1">
              {feed.map((item) => (
                <div key={item.id} className="flex items-start gap-3 pb-2.5 border-b border-purple-500/10 last:border-0">
                  <UserAvatar name={item.displayName} avatarUrl={item.avatarUrl} size={32} />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm"><strong className="font-semibold">{item.displayName}</strong> <span className="n-muted">{item.title}</span></div>
                    <div className="text-[11px] n-muted mt-0.5">{new Date(item.createdAt).toLocaleString()}</div>
                  </div>
                  {item.xpDelta > 0 && <span className="text-xs font-mono text-amber-300 shrink-0">+{item.xpDelta}</span>}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </motion.div>
  );
}
