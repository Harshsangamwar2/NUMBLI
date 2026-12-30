import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getSql, isDbConfigured } from '../lib/server/db.js';
import { handlePreflight, requireUser } from '../lib/server/auth.js';
import { isFcmServerConfigured, sendFcmPush } from '../lib/server/fcm.js';
import { dispatchDueNotifications } from '../lib/server/scheduler.js';
import { DEFAULT_IST_SLOTS } from '../shared/constants.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (handlePreflight(req, res)) return;
  const action = String(req.query.action || 'prefs');

  // External scheduler endpoint (GitHub Actions every 15 min / cron-job.org)
  if (action === 'dispatch' && req.method === 'POST') {
    const secret = process.env.CRON_SECRET;
    const auth = req.headers.authorization || '';
    if (!secret || auth !== `Bearer ${secret}`) {
      return res.status(401).json({ error: 'INVALID_CRON_SECRET' });
    }
    if (!isDbConfigured()) {
      return res.status(503).json({ error: 'DATABASE_NOT_CONFIGURED' });
    }
    try {
      const result = await dispatchDueNotifications();
      return res.status(200).json({ ok: true, ...result });
    } catch (err) {
      console.error('dispatch error', err);
      return res.status(500).json({ error: 'DISPATCH_FAILED' });
    }
  }

  const session = await requireUser(req, res);
  if (!session) return;
  const sql = getSql();

  if (action === 'prefs' && req.method === 'GET') {
    const [prefsRows, histRows, tokRows] = await Promise.all([
      sql`SELECT enabled, timezone, quiet_hours_start, quiet_hours_end, slots, categories FROM notification_preferences WHERE user_id = ${session.userId} LIMIT 1`,
      sql`SELECT id, slot_id, category, title, body, delivery_status, created_at FROM notification_history WHERE user_id = ${session.userId} ORDER BY created_at DESC LIMIT 20`,
      sql`SELECT COUNT(*)::int AS cnt FROM device_tokens WHERE user_id = ${session.userId} AND is_active = TRUE`,
    ]);
    const p = prefsRows[0];
    return res.status(200).json({
      prefs: p
        ? {
            enabled: Boolean(p.enabled),
            timezone: String(p.timezone || 'Asia/Kolkata'),
            quietHoursStart: String(p.quiet_hours_start || '22:30'),
            quietHoursEnd: String(p.quiet_hours_end || '07:00'),
            slots: Array.isArray(p.slots) ? p.slots : DEFAULT_IST_SLOTS,
            categories: p.categories,
          }
        : {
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
          },
      history: histRows,
      activeDevices: Number(tokRows[0]?.cnt ?? 0),
      fcmConfigured: isFcmServerConfigured(),
    });
  }

  if (action === 'prefs' && (req.method === 'PUT' || req.method === 'POST')) {
    const b = req.body || {};
    await sql`
      INSERT INTO notification_preferences (user_id, enabled, timezone, quiet_hours_start, quiet_hours_end, slots, categories, updated_at)
      VALUES (
        ${session.userId},
        ${Boolean(b.enabled ?? true)},
        ${String(b.timezone || 'Asia/Kolkata').slice(0, 64)},
        ${String(b.quietHoursStart || '22:30').slice(0, 5)},
        ${String(b.quietHoursEnd || '07:00').slice(0, 5)},
        ${JSON.stringify(Array.isArray(b.slots) ? b.slots.slice(0, 8) : DEFAULT_IST_SLOTS)}::jsonb,
        ${JSON.stringify(b.categories || {})}::jsonb,
        NOW()
      )
      ON CONFLICT (user_id) DO UPDATE SET
        enabled = EXCLUDED.enabled,
        timezone = EXCLUDED.timezone,
        quiet_hours_start = EXCLUDED.quiet_hours_start,
        quiet_hours_end = EXCLUDED.quiet_hours_end,
        slots = EXCLUDED.slots,
        categories = EXCLUDED.categories,
        updated_at = NOW()
    `;
    return res.status(200).json({ ok: true });
  }

  if (action === 'token' && req.method === 'POST') {
    const token = String(req.body?.token || '').trim();
    const platform = ['web', 'android', 'ios'].includes(String(req.body?.platform)) ? String(req.body.platform) : 'web';
    const label = String(req.body?.deviceLabel || '').slice(0, 80);
    if (token.length < 16) return res.status(400).json({ error: 'INVALID_TOKEN' });

    await sql`
      INSERT INTO device_tokens (user_id, token, platform, device_label, is_active, last_seen_at)
      VALUES (${session.userId}, ${token}, ${platform}, ${label || null}, TRUE, NOW())
      ON CONFLICT (token) DO UPDATE SET
        user_id = ${session.userId}, platform = ${platform}, is_active = TRUE, last_seen_at = NOW()
    `;
    return res.status(200).json({ ok: true });
  }

  if (action === 'test' && req.method === 'POST') {
    if (!isFcmServerConfigured()) {
      return res.status(503).json({ error: 'FCM_NOT_CONFIGURED', message: 'Add Firebase Admin credentials to Vercel env vars to send push alerts.' });
    }
    const tokens = await sql`SELECT token, platform FROM device_tokens WHERE user_id = ${session.userId} AND is_active = TRUE`;
    if (tokens.length === 0) return res.status(400).json({ error: 'NO_DEVICE_TOKENS', message: 'Enable push notifications on this device first.' });

    let delivered = 0;
    for (const t of tokens) {
      const r = await sendFcmPush({
        token: String(t.token),
        title: 'NUMBLI push verified',
        body: 'Your 5-daily reminder schedule is connected and active.',
        url: '/profile',
        tag: 'numbli-test',
      });
      if (r.ok) delivered++;
    }
    return res.status(200).json({ ok: delivered > 0, delivered });
  }

  return res.status(400).json({ error: 'INVALID_ACTION' });
}
