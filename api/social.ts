import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getSql } from '../lib/server/db.js';
import { handlePreflight, requireUser } from '../lib/server/auth.js';
import { unlockAchievementDirect } from '../lib/server/gamification.js';
import type { FriendItem } from '../shared/types.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (handlePreflight(req, res)) return;
  const session = await requireUser(req, res);
  if (!session) return;
  const sql = getSql();
  const action = String(req.query.action || 'friends');

  if (action === 'search' && req.method === 'GET') {
    const q = String(req.query.q || '').trim().toLowerCase();
    if (q.length < 2) return res.status(200).json({ users: [] });
    const pattern = `%${q}%`;
    const rows = await sql`
      SELECT u.id, u.username, u.display_name, u.avatar_url, u.country_code,
             p.total_xp, p.weekly_xp, p.league, p.best_compete_score,
             COALESCE(s.current_streak, 0)::int AS current_streak,
             (SELECT COUNT(*)::int FROM user_achievements ua WHERE ua.user_id = u.id) AS achievements_count,
             (SELECT status || ':' || CASE WHEN requester_id = ${session.userId} THEN 'sent' ELSE 'received' END
              FROM friendships f
              WHERE (f.requester_id = ${session.userId} AND f.addressee_id = u.id)
                 OR (f.addressee_id = ${session.userId} AND f.requester_id = u.id)
              LIMIT 1) AS rel
      FROM users u
      JOIN user_profiles p ON p.user_id = u.id
      LEFT JOIN streaks s ON s.user_id = u.id
      WHERE u.id <> ${session.userId} AND (LOWER(u.username) LIKE ${pattern} OR LOWER(u.display_name) LIKE ${pattern})
      LIMIT 20
    `;
    const users: FriendItem[] = rows.map((r) => {
      const rel = String(r.rel || '');
      const status: FriendItem['status'] = rel.startsWith('accepted')
        ? 'accepted'
        : rel === 'pending:sent'
          ? 'pending_sent'
          : rel === 'pending:received'
            ? 'pending_received'
            : 'none';
      return {
        id: String(r.id),
        username: String(r.username),
        displayName: String(r.display_name),
        avatarUrl: r.avatar_url ? String(r.avatar_url) : null,
        countryCode: String(r.country_code || 'IN').trim(),
        totalXp: Number(r.total_xp ?? 0),
        weeklyXp: Number(r.weekly_xp ?? 0),
        league: r.league as FriendItem['league'],
        currentStreak: Number(r.current_streak ?? 0),
        bestCompeteScore: Number(r.best_compete_score ?? 0),
        status,
        achievementsCount: Number(r.achievements_count ?? 0),
      };
    });
    return res.status(200).json({ users });
  }

  if (action === 'friends' && req.method === 'GET') {
    const rows = await sql`
      SELECT u.id, u.username, u.display_name, u.avatar_url, u.country_code,
             p.total_xp, p.weekly_xp, p.league, p.best_compete_score,
             COALESCE(s.current_streak, 0)::int AS current_streak,
             (SELECT COUNT(*)::int FROM user_achievements ua WHERE ua.user_id = u.id) AS achievements_count,
             f.status,
             CASE WHEN f.requester_id = ${session.userId} THEN 'sent' ELSE 'received' END AS dir
      FROM friendships f
      JOIN users u ON u.id = CASE WHEN f.requester_id = ${session.userId} THEN f.addressee_id ELSE f.requester_id END
      JOIN user_profiles p ON p.user_id = u.id
      LEFT JOIN streaks s ON s.user_id = u.id
      WHERE f.requester_id = ${session.userId} OR f.addressee_id = ${session.userId}
      ORDER BY p.total_xp DESC
    `;

    const feedRows = await sql`
      SELECT af.id, u.display_name, u.username, u.avatar_url, af.event_type, af.title, af.xp_delta, af.created_at
      FROM activity_feed af
      JOIN users u ON u.id = af.user_id
      WHERE af.user_id = ${session.userId} OR af.user_id IN (
        SELECT CASE WHEN requester_id = ${session.userId} THEN addressee_id ELSE requester_id END
        FROM friendships WHERE status = 'accepted' AND (requester_id = ${session.userId} OR addressee_id = ${session.userId})
      )
      ORDER BY af.created_at DESC
      LIMIT 25
    `;

    const friends: FriendItem[] = rows.map((r) => ({
      id: String(r.id),
      username: String(r.username),
      displayName: String(r.display_name),
      avatarUrl: r.avatar_url ? String(r.avatar_url) : null,
      countryCode: String(r.country_code || 'IN').trim(),
      totalXp: Number(r.total_xp ?? 0),
      weeklyXp: Number(r.weekly_xp ?? 0),
      league: r.league as FriendItem['league'],
      currentStreak: Number(r.current_streak ?? 0),
      bestCompeteScore: Number(r.best_compete_score ?? 0),
      status: r.status === 'accepted' ? 'accepted' : r.dir === 'sent' ? 'pending_sent' : 'pending_received',
      achievementsCount: Number(r.achievements_count ?? 0),
    }));

    return res.status(200).json({
      friends,
      feed: feedRows.map((a) => ({
        id: String(a.id),
        displayName: String(a.display_name),
        username: String(a.username),
        avatarUrl: a.avatar_url ? String(a.avatar_url) : null,
        type: String(a.event_type),
        title: String(a.title),
        xpDelta: Number(a.xp_delta ?? 0),
        createdAt: String(a.created_at),
      })),
    });
  }

  if (action === 'add' && req.method === 'POST') {
    const targetId = String(req.body?.userId || '');
    if (!targetId || targetId === session.userId) return res.status(400).json({ error: 'INVALID_USER' });
    await sql`
      INSERT INTO friendships (requester_id, addressee_id, status)
      VALUES (${session.userId}, ${targetId}, 'pending')
      ON CONFLICT (requester_id, addressee_id) DO NOTHING
    `;
    return res.status(200).json({ ok: true });
  }

  if (action === 'accept' && req.method === 'POST') {
    const targetId = String(req.body?.userId || '');
    const updated = await sql`
      UPDATE friendships SET status = 'accepted', updated_at = NOW()
      WHERE requester_id = ${targetId} AND addressee_id = ${session.userId} AND status = 'pending'
      RETURNING id
    `;
    if (updated.length > 0) {
      await unlockAchievementDirect(session.userId, 'first_friend');
      await unlockAchievementDirect(targetId, 'first_friend');
    }
    return res.status(200).json({ ok: true });
  }

  if (action === 'remove' && req.method === 'POST') {
    const targetId = String(req.body?.userId || '');
    await sql`
      DELETE FROM friendships
      WHERE (requester_id = ${session.userId} AND addressee_id = ${targetId})
         OR (requester_id = ${targetId} AND addressee_id = ${session.userId})
    `;
    return res.status(200).json({ ok: true });
  }

  return res.status(400).json({ error: 'INVALID_ACTION' });
}
