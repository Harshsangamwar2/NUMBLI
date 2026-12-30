import { DEFAULT_IST_SLOTS } from '../../shared/constants.js';
import { getSql, localDateInTz, localTimeInTz } from './db.js';
import { isFcmServerConfigured, sendFcmPush } from './fcm.js';
import type { NotificationPrefs } from '../../shared/types.js';

function toMinutes(hhmm: string): number {
  const [h, m] = (hhmm || '00:00').split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function isQuietHours(currentHHMM: string, startHHMM: string, endHHMM: string): boolean {
  const cur = toMinutes(currentHHMM);
  const start = toMinutes(startHHMM);
  const end = toMinutes(endHHMM);
  if (start === end) return false;
  if (start < end) return cur >= start && cur < end;
  return cur >= start || cur < end;
}

/**
 * Checks all users with notifications enabled, matches any due daily slot within a 20-minute window
 * in the user's local timezone, prevents duplicate sends per (user, slot, local_date),
 * avoids fake events (only sends event-driven copy for real DB state), respects quiet hours,
 * and delivers through FCM HTTP v1 to all active device tokens.
 */
export async function dispatchDueNotifications() {
  const sql = getSql();
  const rows = await sql`
    SELECT
      u.id AS user_id,
      u.display_name,
      u.timezone,
      p.total_xp,
      p.weekly_xp,
      p.daily_goal_xp,
      p.league,
      s.current_streak,
      s.last_activity_date,
      np.enabled,
      np.quiet_hours_start,
      np.quiet_hours_end,
      np.slots,
      np.categories
    FROM users u
    JOIN user_profiles p ON p.user_id = u.id
    LEFT JOIN streaks s ON s.user_id = u.id
    JOIN notification_preferences np ON np.user_id = u.id
    WHERE np.enabled = TRUE
  `;

  let evaluated = 0;
  let sent = 0;
  let skipped = 0;
  let failed = 0;

  for (const row of rows) {
    evaluated++;
    const userId = String(row.user_id);
    const tz = String(row.timezone || 'Asia/Kolkata');
    const localDate = localDateInTz(tz);
    const localTime = localTimeInTz(tz);
    const curMin = toMinutes(localTime);

    if (isQuietHours(localTime, String(row.quiet_hours_start || '22:30'), String(row.quiet_hours_end || '07:00'))) {
      skipped++;
      continue;
    }

    const slots = (Array.isArray(row.slots) ? row.slots : DEFAULT_IST_SLOTS) as NotificationPrefs['slots'];
    const categories = (row.categories || {}) as NotificationPrefs['categories'];

    const dueSlot = slots.find((sl) => {
      if (!sl.enabled) return false;
      const diff = curMin - toMinutes(sl.time);
      return diff >= 0 && diff < 20;
    });
    if (!dueSlot) continue;

    // Dedupe strictly by (user_id, slot_id, local_date)
    const already = await sql`
      SELECT id FROM scheduled_notifications
      WHERE user_id = ${userId} AND slot_id = ${dueSlot.id} AND local_date = ${localDate}::date
      LIMIT 1
    `;
    if (already.length > 0) {
      skipped++;
      continue;
    }

    // Pull real DB state for authentic, non-fake notifications
    const todayXpRows = await sql`
      SELECT COALESCE(SUM(amount), 0)::int AS xp
      FROM xp_transactions
      WHERE user_id = ${userId} AND created_at >= (CURRENT_DATE)
    `;
    const todayXp = Number(todayXpRows[0]?.xp ?? 0);
    const goalXp = Number(row.daily_goal_xp ?? 50);
    const streak = Number(row.current_streak ?? 0);

    const realFriendRows = await sql`
      SELECT u2.display_name, af.title
      FROM activity_feed af
      JOIN friendships f ON (
        (f.requester_id = ${userId} AND f.addressee_id = af.user_id) OR
        (f.addressee_id = ${userId} AND f.requester_id = af.user_id)
      ) AND f.status = 'accepted'
      JOIN users u2 ON u2.id = af.user_id
      WHERE af.created_at >= NOW() - INTERVAL '12 hours'
      ORDER BY af.created_at DESC
      LIMIT 1
    `;

    // Rotate message category based on slot ID & real events
    let category = 'learning_reminder';
    let title = 'Time to train on NUMBLI';
    let body = `Solve a quick verified set to hit your ${goalXp} XP daily goal.`;
    let url = '/learn';

    if (dueSlot.id === 'slot_0800' && categories.learningReminders !== false) {
      category = 'learning_reminder';
      title = 'Morning warm-up ready';
      body = `Start strong today — ${Math.max(0, goalXp - todayXp)} XP left to complete your daily goal.`;
      url = '/learn';
    } else if (dueSlot.id === 'slot_1100' && categories.dailyChallenges !== false) {
      category = 'daily_challenge';
      title = 'Quick brain challenge';
      body = 'Test your speed in a focused 5-question Math & Quant drill.';
      url = '/learn';
    } else if (dueSlot.id === 'slot_1400' && realFriendRows.length > 0 && categories.friendActivity !== false) {
      category = 'friend_activity';
      title = `${realFriendRows[0].display_name} just trained`;
      body = String(realFriendRows[0].title);
      url = '/friends';
    } else if (dueSlot.id === 'slot_1400' && categories.learningReminders !== false) {
      category = 'practice_reminder';
      title = 'Afternoon revision window';
      body = 'Flip your due flashcards with spaced repetition to lock in formulas.';
      url = '/flashcards';
    } else if (dueSlot.id === 'slot_1800' && categories.competitions !== false) {
      category = 'competition';
      title = '60-second Blitz is open';
      body = `Defend your ${row.league} league standing in today’s competitive challenge.`;
      url = '/compete';
    } else if (dueSlot.id === 'slot_2100' && categories.streakReminders !== false) {
      category = 'streak_reminder';
      if (todayXp < goalXp) {
        title = streak > 0 ? `Protect your ${streak}-day streak` : 'Close out your daily goal';
        body = `You’ve earned ${todayXp}/${goalXp} XP today. One quick session keeps momentum alive.`;
      } else {
        title = 'Daily summary: Goal complete';
        body = `Great work — ${todayXp} XP earned today in ${row.league} league.`;
      }
      url = '/progress';
    } else {
      skipped++;
      continue;
    }

    await sql`
      INSERT INTO scheduled_notifications (user_id, slot_id, local_date, category, title, body, target_url, status)
      VALUES (${userId}, ${dueSlot.id}, ${localDate}::date, ${category}, ${title}, ${body}, ${url}, 'pending')
      ON CONFLICT (user_id, slot_id, local_date) DO NOTHING
    `;

    const tokens = await sql`
      SELECT token, platform FROM device_tokens WHERE user_id = ${userId} AND is_active = TRUE
    `;
    if (tokens.length === 0) {
      await sql`
        UPDATE scheduled_notifications SET status = 'skipped'
        WHERE user_id = ${userId} AND slot_id = ${dueSlot.id} AND local_date = ${localDate}::date
      `;
      await sql`
        INSERT INTO notification_history (user_id, slot_id, category, title, body, delivery_status)
        VALUES (${userId}, ${dueSlot.id}, ${category}, ${title}, ${body}, 'no_token')
      `;
      skipped++;
      continue;
    }

    if (!isFcmServerConfigured()) {
      skipped++;
      continue;
    }

    let anySent = false;
    for (const tk of tokens) {
      const result = await sendFcmPush({
        token: String(tk.token),
        title,
        body,
        url,
        tag: `${dueSlot.id}-${localDate}`,
      });
      if (result.ok) {
        anySent = true;
        sent++;
        await sql`
          INSERT INTO notification_history (user_id, slot_id, category, title, body, platform, delivery_status, fcm_message_id)
          VALUES (${userId}, ${dueSlot.id}, ${category}, ${title}, ${body}, ${String(tk.platform)}, 'sent', ${result.messageId ?? null})
        `;
      } else {
        failed++;
        if (result.invalidToken) {
          await sql`UPDATE device_tokens SET is_active = FALSE WHERE token = ${String(tk.token)}`;
        }
        await sql`
          INSERT INTO notification_history (user_id, slot_id, category, title, body, platform, delivery_status, error_message)
          VALUES (${userId}, ${dueSlot.id}, ${category}, ${title}, ${body}, ${String(tk.platform)}, 'failed', ${result.error ?? 'UNKNOWN'})
        `;
      }
    }

    await sql`
      UPDATE scheduled_notifications
      SET status = ${anySent ? 'sent' : 'failed'}, sent_at = ${anySent ? new Date().toISOString() : null}
      WHERE user_id = ${userId} AND slot_id = ${dueSlot.id} AND local_date = ${localDate}::date
    `;
  }

  return { evaluated, sent, skipped, failed, fcmConfigured: isFcmServerConfigured() };
}
