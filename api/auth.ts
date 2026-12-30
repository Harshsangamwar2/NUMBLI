import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getSql, isDbConfigured } from '../lib/server/db.js';
import {
  clearSessionCookie,
  getSessionFromReq,
  handlePreflight,
  setSessionCookie,
  verifyGoogleIdToken,
} from '../lib/server/auth.js';
import type { UserSummary } from '../shared/types.js';

async function loadUserSummary(userId: string): Promise<UserSummary | null> {
  const sql = getSql();
  const rows = await sql`
    SELECT
      u.id, u.email, u.username, u.display_name, u.avatar_url, u.country_code, u.timezone,
      p.theme, p.daily_goal_xp, p.total_xp, p.weekly_xp, p.league,
      COALESCE(s.current_streak, 0)::int AS current_streak,
      COALESCE(s.longest_streak, 0)::int AS longest_streak
    FROM users u
    JOIN user_profiles p ON p.user_id = u.id
    LEFT JOIN streaks s ON s.user_id = u.id
    WHERE u.id = ${userId}
    LIMIT 1
  `;
  if (rows.length === 0) return null;
  const r = rows[0];
  return {
    id: String(r.id),
    email: String(r.email),
    username: String(r.username),
    displayName: String(r.display_name),
    avatarUrl: r.avatar_url ? String(r.avatar_url) : null,
    countryCode: String(r.country_code || 'IN').trim(),
    timezone: String(r.timezone || 'Asia/Kolkata'),
    theme: r.theme === 'light' ? 'light' : 'dark',
    dailyGoalXp: Number(r.daily_goal_xp ?? 50),
    totalXp: Number(r.total_xp ?? 0),
    weeklyXp: Number(r.weekly_xp ?? 0),
    league: r.league as UserSummary['league'],
    currentStreak: Number(r.current_streak ?? 0),
    longestStreak: Number(r.longest_streak ?? 0),
  };
}

function slugUsername(name: string, email: string): string {
  const base = (name || email.split('@')[0])
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .slice(0, 14) || 'learner';
  const suffix = Math.floor(1000 + Math.random() * 9000);
  return `${base}${suffix}`;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (handlePreflight(req, res)) return;
  const action = String(req.query.action || (req.method === 'GET' ? 'me' : ''));

  if (action === 'config') {
    return res.status(200).json({
      googleClientId: process.env.GOOGLE_CLIENT_ID || process.env.VITE_GOOGLE_CLIENT_ID || null,
      dbConfigured: isDbConfigured(),
    });
  }

  if (action === 'logout' && req.method === 'POST') {
    clearSessionCookie(res);
    return res.status(200).json({ ok: true });
  }

  if (action === 'me' && req.method === 'GET') {
    if (!isDbConfigured()) {
      return res.status(200).json({ user: null, dbConfigured: false });
    }
    const session = getSessionFromReq(req);
    if (!session) {
      return res.status(200).json({ user: null, dbConfigured: true });
    }
    try {
      const user = await loadUserSummary(session.userId);
      return res.status(200).json({ user, dbConfigured: true });
    } catch {
      return res.status(500).json({ error: 'AUTH_LOOKUP_FAILED' });
    }
  }

  if (action === 'google' && req.method === 'POST') {
    if (!isDbConfigured()) {
      return res.status(503).json({ error: 'DATABASE_NOT_CONFIGURED', message: 'Neon DATABASE_URL is not configured yet.' });
    }
    const credential = req.body?.credential;
    const timezone = typeof req.body?.timezone === 'string' ? req.body.timezone.slice(0, 64) : 'Asia/Kolkata';
    const countryCode = typeof req.body?.countryCode === 'string' ? req.body.countryCode.slice(0, 2).toUpperCase() : 'IN';

    if (!credential || typeof credential !== 'string') {
      return res.status(400).json({ error: 'MISSING_CREDENTIAL' });
    }

    try {
      const profile = await verifyGoogleIdToken(credential);
      const sql = getSql();

      const existing = await sql`SELECT id FROM users WHERE google_sub = ${profile.sub} OR email = ${profile.email} LIMIT 1`;
      let userId: string;

      if (existing.length > 0) {
        userId = String(existing[0].id);
        await sql`
          UPDATE users
          SET google_sub = ${profile.sub}, display_name = ${profile.name}, avatar_url = COALESCE(${profile.picture}, avatar_url), last_active_at = NOW(), updated_at = NOW()
          WHERE id = ${userId}
        `;
      } else {
        const username = slugUsername(profile.name, profile.email);
        const inserted = await sql`
          INSERT INTO users (google_sub, email, username, display_name, avatar_url, country_code, timezone)
          VALUES (${profile.sub}, ${profile.email}, ${username}, ${profile.name}, ${profile.picture}, ${countryCode}, ${timezone})
          RETURNING id
        `;
        userId = String(inserted[0].id);
        await sql`INSERT INTO user_profiles (user_id) VALUES (${userId}) ON CONFLICT DO NOTHING`;
        await sql`INSERT INTO streaks (user_id) VALUES (${userId}) ON CONFLICT DO NOTHING`;
        await sql`INSERT INTO notification_preferences (user_id, timezone) VALUES (${userId}, ${timezone}) ON CONFLICT DO NOTHING`;
        await sql`
          INSERT INTO activity_feed (user_id, event_type, title, xp_delta)
          VALUES (${userId}, 'joined', 'Joined NUMBLI and started training', 0)
        `;
      }

      const token = setSessionCookie(res, userId, profile.email);
      const user = await loadUserSummary(userId);
      return res.status(200).json({ user, token });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'GOOGLE_AUTH_FAILED';
      const status = msg === 'GOOGLE_CLIENT_ID_MISSING' || msg === 'SESSION_SECRET_MISSING' ? 503 : 401;
      return res.status(status).json({ error: msg, message: 'Google sign-in could not be verified.' });
    }
  }

  return res.status(400).json({ error: 'INVALID_ACTION' });
}
