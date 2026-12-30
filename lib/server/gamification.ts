import { computeLeague, ACHIEVEMENTS_SEED, DAILY_MISSIONS_SEED } from '../../shared/constants.js';
import { getSql, localDateInTz } from './db.js';

export async function awardXpAndUpdateStreak(params: {
  userId: string;
  timezone: string;
  xpAmount: number;
  reason: string;
  subjectSlug?: string;
  refId?: string;
  studySeconds?: number;
  answeredDelta?: number;
  correctDelta?: number;
  competeScore?: number;
  competeAccuracy?: number;
  flashReviewed?: number;
}) {
  const sql = getSql();
  const {
    userId,
    timezone,
    xpAmount,
    reason,
    subjectSlug = null,
    refId = null,
    studySeconds = 0,
    answeredDelta = 0,
    correctDelta = 0,
    competeScore,
    competeAccuracy,
    flashReviewed = 0,
  } = params;

  const today = localDateInTz(timezone);
  const yesterday = localDateInTz(timezone, new Date(Date.now() - 86400 * 1000));

  if (xpAmount > 0) {
    await sql`
      INSERT INTO xp_transactions (user_id, amount, reason, subject_slug, ref_id)
      VALUES (${userId}, ${xpAmount}, ${reason}, ${subjectSlug}, ${refId})
    `;
  }

  // Reset weekly XP if a new ISO week has begun
  const profRows = await sql`
    UPDATE user_profiles
    SET
      total_xp = total_xp + ${xpAmount},
      weekly_xp = CASE WHEN weekly_reset_at < date_trunc('week', NOW()) THEN ${xpAmount} ELSE weekly_xp + ${xpAmount} END,
      weekly_reset_at = CASE WHEN weekly_reset_at < date_trunc('week', NOW()) THEN date_trunc('week', NOW()) ELSE weekly_reset_at END,
      total_questions = total_questions + ${answeredDelta},
      total_correct = total_correct + ${correctDelta},
      total_study_seconds = total_study_seconds + ${Math.max(0, Math.min(3600, studySeconds))},
      best_compete_score = CASE WHEN ${competeScore ?? null}::int IS NOT NULL AND ${competeScore ?? 0} > best_compete_score THEN ${competeScore ?? 0} ELSE best_compete_score END,
      best_compete_accuracy = CASE WHEN ${competeScore ?? null}::int IS NOT NULL AND ${competeScore ?? 0} >= best_compete_score THEN ${competeAccuracy ?? 0} ELSE best_compete_accuracy END,
      updated_at = NOW()
    WHERE user_id = ${userId}
    RETURNING total_xp, weekly_xp, total_questions, total_correct, best_compete_score
  `;

  const totalXp = Number(profRows[0]?.total_xp ?? 0);
  const newLeague = computeLeague(totalXp);
  await sql`UPDATE user_profiles SET league = ${newLeague} WHERE user_id = ${userId}`;
  await sql`UPDATE users SET last_active_at = NOW() WHERE id = ${userId}`;

  // Streak update
  const stRows = await sql`SELECT current_streak, longest_streak, last_activity_date FROM streaks WHERE user_id = ${userId}`;
  let currentStreak = Number(stRows[0]?.current_streak ?? 0);
  let longestStreak = Number(stRows[0]?.longest_streak ?? 0);
  const lastDate = stRows[0]?.last_activity_date ? String(stRows[0].last_activity_date).slice(0, 10) : null;

  if (xpAmount > 0 || answeredDelta > 0 || flashReviewed > 0) {
    if (lastDate !== today) {
      currentStreak = lastDate === yesterday ? currentStreak + 1 : 1;
      longestStreak = Math.max(longestStreak, currentStreak);
      await sql`
        INSERT INTO streaks (user_id, current_streak, longest_streak, last_activity_date, updated_at)
        VALUES (${userId}, ${currentStreak}, ${longestStreak}, ${today}::date, NOW())
        ON CONFLICT (user_id) DO UPDATE SET
          current_streak = ${currentStreak},
          longest_streak = ${longestStreak},
          last_activity_date = ${today}::date,
          updated_at = NOW()
      `;
    }
  }

  // Update daily missions
  const missionIncrements: Record<string, number> = {};
  if (xpAmount > 0) missionIncrements.daily_xp_50 = xpAmount;
  if (answeredDelta > 0) missionIncrements.daily_q_10 = answeredDelta;
  if (competeScore !== undefined) missionIncrements.daily_compete_1 = 1;
  if (flashReviewed > 0) missionIncrements.daily_flash_5 = flashReviewed;

  for (const [code, inc] of Object.entries(missionIncrements)) {
    const meta = DAILY_MISSIONS_SEED.find((m) => m.code === code);
    if (!meta) continue;
    const rows = await sql`
      INSERT INTO user_daily_missions (user_id, mission_code, mission_date, progress, completed, completed_at)
      VALUES (${userId}, ${code}, ${today}::date, ${inc}, ${inc >= meta.target}, ${inc >= meta.target ? new Date().toISOString() : null})
      ON CONFLICT (user_id, mission_code, mission_date) DO UPDATE SET
        progress = user_daily_missions.progress + ${inc},
        completed = CASE WHEN user_daily_missions.completed THEN TRUE ELSE (user_daily_missions.progress + ${inc}) >= ${meta.target} END,
        completed_at = CASE WHEN user_daily_missions.completed THEN user_daily_missions.completed_at WHEN (user_daily_missions.progress + ${inc}) >= ${meta.target} THEN NOW() ELSE NULL END
      RETURNING completed, completed_at, progress
    `;
    const justDone = rows[0]?.completed && Number(rows[0]?.progress) - inc < meta.target;
    if (justDone) {
      await sql`UPDATE user_profiles SET total_xp = total_xp + ${meta.xpReward}, weekly_xp = weekly_xp + ${meta.xpReward} WHERE user_id = ${userId}`;
      await sql`INSERT INTO xp_transactions (user_id, amount, reason, ref_id) VALUES (${userId}, ${meta.xpReward}, 'mission_completed', ${code})`;
      await sql`INSERT INTO activity_feed (user_id, event_type, title, xp_delta) VALUES (${userId}, 'mission', ${`Completed mission: ${meta.title}`}, ${meta.xpReward})`;
    }
  }

  // Evaluate achievements
  const existing = await sql`SELECT achievement_code FROM user_achievements WHERE user_id = ${userId}`;
  const owned = new Set(existing.map((r) => String(r.achievement_code)));
  const candidates: string[] = [];
  if (Number(profRows[0]?.total_questions ?? 0) >= 1) candidates.push('first_answer');
  if (currentStreak >= 3) candidates.push('streak_3');
  if (currentStreak >= 7) candidates.push('streak_7');
  if (currentStreak >= 30) candidates.push('streak_30');
  if (totalXp >= 500) candidates.push('xp_500');
  if (totalXp >= 1500) candidates.push('xp_1500');
  if (totalXp >= 5000) candidates.push('xp_5000');
  if (competeScore !== undefined && competeScore >= 10) candidates.push('speed_10');

  const unlocked: { code: string; name: string; icon: string }[] = [];
  for (const code of candidates) {
    if (owned.has(code)) continue;
    const meta = ACHIEVEMENTS_SEED.find((a) => a.code === code);
    if (!meta) continue;
    await sql`
      INSERT INTO user_achievements (user_id, achievement_code)
      VALUES (${userId}, ${code})
      ON CONFLICT DO NOTHING
    `;
    await sql`
      INSERT INTO activity_feed (user_id, event_type, title, metadata, xp_delta)
      VALUES (${userId}, 'achievement', ${`Unlocked badge: ${meta.name}`}, ${JSON.stringify({ code })}, 0)
    `;
    unlocked.push({ code: meta.code, name: meta.name, icon: meta.icon });
  }

  return { newTotalXp: totalXp, newStreak: currentStreak, newLeague, unlockedAchievements: unlocked };
}

export async function unlockAchievementDirect(userId: string, code: string) {
  const sql = getSql();
  const meta = ACHIEVEMENTS_SEED.find((a) => a.code === code);
  if (!meta) return null;
  const rows = await sql`
    INSERT INTO user_achievements (user_id, achievement_code)
    VALUES (${userId}, ${code})
    ON CONFLICT DO NOTHING
    RETURNING unlocked_at
  `;
  if (rows.length > 0) {
    await sql`
      INSERT INTO activity_feed (user_id, event_type, title, metadata, xp_delta)
      VALUES (${userId}, 'achievement', ${`Unlocked badge: ${meta.name}`}, ${JSON.stringify({ code })}, 0)
    `;
    return { code: meta.code, name: meta.name, icon: meta.icon };
  }
  return null;
}
