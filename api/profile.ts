import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getSql, localDateInTz } from '../lib/server/db.js';
import { handlePreflight, requireUser } from '../lib/server/auth.js';
import { ACHIEVEMENTS_SEED, DAILY_MISSIONS_SEED, SUBJECTS } from '../shared/constants.js';
import type { DashboardData, SubjectSlug } from '../shared/types.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (handlePreflight(req, res)) return;
  const session = await requireUser(req, res);
  if (!session) return;
  const sql = getSql();

  if (req.method === 'PATCH' || req.method === 'POST') {
    const body = req.body || {};
    const displayName = typeof body.displayName === 'string' ? body.displayName.trim().slice(0, 48) : undefined;
    const username = typeof body.username === 'string' ? body.username.trim().toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 20) : undefined;
    const countryCode = typeof body.countryCode === 'string' ? body.countryCode.trim().toUpperCase().slice(0, 2) : undefined;
    const timezone = typeof body.timezone === 'string' ? body.timezone.trim().slice(0, 64) : undefined;
    const theme = body.theme === 'light' || body.theme === 'dark' ? body.theme : undefined;
    const dailyGoalXp = Number.isFinite(Number(body.dailyGoalXp)) ? Math.max(10, Math.min(1000, Math.round(Number(body.dailyGoalXp)))) : undefined;

    try {
      if (displayName) await sql`UPDATE users SET display_name = ${displayName}, updated_at = NOW() WHERE id = ${session.userId}`;
      if (username && username.length >= 3) {
        const dup = await sql`SELECT id FROM users WHERE LOWER(username) = ${username} AND id <> ${session.userId} LIMIT 1`;
        if (dup.length > 0) return res.status(409).json({ error: 'USERNAME_TAKEN' });
        await sql`UPDATE users SET username = ${username}, updated_at = NOW() WHERE id = ${session.userId}`;
      }
      if (countryCode && countryCode.length === 2) await sql`UPDATE users SET country_code = ${countryCode}, updated_at = NOW() WHERE id = ${session.userId}`;
      if (timezone) {
        await sql`UPDATE users SET timezone = ${timezone}, updated_at = NOW() WHERE id = ${session.userId}`;
        await sql`UPDATE notification_preferences SET timezone = ${timezone}, updated_at = NOW() WHERE user_id = ${session.userId}`;
      }
      if (theme) await sql`UPDATE user_profiles SET theme = ${theme}, updated_at = NOW() WHERE user_id = ${session.userId}`;
      if (dailyGoalXp) await sql`UPDATE user_profiles SET daily_goal_xp = ${dailyGoalXp}, updated_at = NOW() WHERE user_id = ${session.userId}`;
      return res.status(200).json({ ok: true });
    } catch {
      return res.status(500).json({ error: 'PROFILE_UPDATE_FAILED' });
    }
  }

  // GET full dashboard aggregate from Neon
  try {
    const userRows = await sql`
      SELECT
        u.id, u.email, u.username, u.display_name, u.avatar_url, u.country_code, u.timezone,
        p.theme, p.daily_goal_xp, p.total_xp, p.weekly_xp, p.league,
        p.total_questions, p.total_correct, p.total_study_seconds,
        p.best_compete_score, p.best_compete_accuracy,
        COALESCE(s.current_streak, 0)::int AS current_streak,
        COALESCE(s.longest_streak, 0)::int AS longest_streak
      FROM users u
      JOIN user_profiles p ON p.user_id = u.id
      LEFT JOIN streaks s ON s.user_id = u.id
      WHERE u.id = ${session.userId}
      LIMIT 1
    `;
    if (userRows.length === 0) return res.status(404).json({ error: 'USER_NOT_FOUND' });
    const u = userRows[0];
    const tz = String(u.timezone || 'Asia/Kolkata');
    const today = localDateInTz(tz);

    const [todayXpRows, rankRows, txWeekRows, subjRows, weakTopicRows, missionRows, achRows, actRows] = await Promise.all([
      sql`SELECT COALESCE(SUM(amount), 0)::int AS xp FROM xp_transactions WHERE user_id = ${session.userId} AND created_at >= (NOW() - INTERVAL '24 hours')`,
      sql`SELECT (COUNT(*) + 1)::int AS rank FROM user_profiles WHERE total_xp > ${Number(u.total_xp)}`,
      sql`
        SELECT TO_CHAR(answered_at AT TIME ZONE ${tz}, 'YYYY-MM-DD') AS day,
               COUNT(*)::int AS questions,
               COALESCE(SUM(xp_awarded), 0)::int AS xp,
               COALESCE(ROUND(SUM(response_time_ms) / 60000.0), 0)::int AS minutes
        FROM user_answers
        WHERE user_id = ${session.userId} AND answered_at >= NOW() - INTERVAL '7 days'
        GROUP BY 1
      `,
      sql`
        SELECT subject_slug,
               COUNT(*)::int AS answered,
               SUM(CASE WHEN is_correct THEN 1 ELSE 0 END)::int AS correct,
               COALESCE(SUM(xp_awarded), 0)::int AS xp
        FROM user_answers
        WHERE user_id = ${session.userId}
        GROUP BY subject_slug
      `,
      sql`
        SELECT subject_slug, topic,
               COUNT(*)::int AS answered,
               SUM(CASE WHEN is_correct THEN 1 ELSE 0 END)::int AS correct
        FROM user_answers
        WHERE user_id = ${session.userId}
        GROUP BY subject_slug, topic
        HAVING COUNT(*) >= 2
        ORDER BY (SUM(CASE WHEN is_correct THEN 1 ELSE 0 END)::float / COUNT(*)) ASC
        LIMIT 5
      `,
      sql`SELECT mission_code, progress, completed FROM user_daily_missions WHERE user_id = ${session.userId} AND mission_date = ${today}::date`,
      sql`SELECT achievement_code, unlocked_at FROM user_achievements WHERE user_id = ${session.userId}`,
      sql`SELECT id, event_type, title, xp_delta, created_at FROM activity_feed WHERE user_id = ${session.userId} ORDER BY created_at DESC LIMIT 12`,
    ]);

    const dayMap = new Map(txWeekRows.map((r) => [String(r.day), r]));
    const weekLabels = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const weekStreaks: DashboardData['weekStreaks'] = [];
    const studyMatrix: DashboardData['studyMatrix'] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400 * 1000);
      const iso = localDateInTz(tz, d);
      const info = dayMap.get(iso);
      const lbl = weekLabels[d.getDay()];
      weekStreaks.push({ label: lbl[0], date: iso, active: Boolean(info && Number(info.questions) > 0) });
      studyMatrix.push({
        date: iso,
        dayLabel: lbl,
        minutes: info ? Math.max(info.questions > 0 ? 5 : 0, Number(info.minutes)) : 0,
        questions: info ? Number(info.questions) : 0,
        xp: info ? Number(info.xp) : 0,
      });
    }

    const subjMap = new Map(subjRows.map((r) => [String(r.subject_slug), r]));
    const subjectProgress = SUBJECTS.map((s) => {
      const row = subjMap.get(s.slug);
      const answered = Number(row?.answered ?? 0);
      const correct = Number(row?.correct ?? 0);
      const accuracy = answered > 0 ? Math.round((correct / answered) * 100) : 0;
      const weak = weakTopicRows.find((w) => String(w.subject_slug) === s.slug);
      const mastery = Math.min(100, Math.round((Math.min(answered, 50) / 50) * 60 + (accuracy / 100) * 40));
      return {
        subject: s.slug as SubjectSlug,
        name: s.name,
        answered,
        correct,
        accuracy,
        xp: Number(row?.xp ?? 0),
        mastery,
        weakTopic: weak ? String(weak.topic) : null,
        currentDifficulty: accuracy >= 82 && answered >= 15 ? 'hard' : accuracy >= 60 && answered >= 8 ? 'medium' : 'easy',
      } as DashboardData['subjectProgress'][number];
    });

    const mMap = new Map(missionRows.map((r) => [String(r.mission_code), r]));
    const missions = DAILY_MISSIONS_SEED.map((m) => {
      const row = mMap.get(m.code);
      return {
        id: m.code,
        code: m.code,
        title: m.title,
        description: m.description,
        target: m.target,
        progress: Math.min(m.target, Number(row?.progress ?? 0)),
        xpReward: m.xpReward,
        completed: Boolean(row?.completed),
      };
    });

    const aMap = new Map(achRows.map((r) => [String(r.achievement_code), String(r.unlocked_at)]));
    const achievements = ACHIEVEMENTS_SEED.map((a) => ({
      code: a.code,
      name: a.name,
      description: a.description,
      icon: a.icon,
      unlocked: aMap.has(a.code),
      unlockedAt: aMap.get(a.code) ?? null,
    }));

    const weakest = weakTopicRows[0];
    const weakFocus = weakest
      ? {
          subject: String(weakest.subject_slug) as SubjectSlug,
          topic: String(weakest.topic),
          accuracy: Math.round((Number(weakest.correct) / Math.max(1, Number(weakest.answered))) * 100),
          suggestion: `Your accuracy in ${weakest.topic} is ${Math.round((Number(weakest.correct) / Math.max(1, Number(weakest.answered))) * 100)}%. Review flashcards and practice a targeted set.`,
        }
      : null;

    const totalQ = Number(u.total_questions ?? 0);
    const totalC = Number(u.total_correct ?? 0);

    const payload: DashboardData = {
      user: {
        id: String(u.id),
        email: String(u.email),
        username: String(u.username),
        displayName: String(u.display_name),
        avatarUrl: u.avatar_url ? String(u.avatar_url) : null,
        countryCode: String(u.country_code || 'IN').trim(),
        timezone: tz,
        theme: u.theme === 'light' ? 'light' : 'dark',
        dailyGoalXp: Number(u.daily_goal_xp ?? 50),
        totalXp: Number(u.total_xp ?? 0),
        weeklyXp: Number(u.weekly_xp ?? 0),
        league: u.league as DashboardData['user']['league'],
        currentStreak: Number(u.current_streak ?? 0),
        longestStreak: Number(u.longest_streak ?? 0),
      },
      todayXp: Number(todayXpRows[0]?.xp ?? 0),
      totalQuestions: totalQ,
      totalCorrect: totalC,
      accuracy: totalQ > 0 ? Math.round((totalC / totalQ) * 100) : 0,
      totalStudyMinutes: Math.round(Number(u.total_study_seconds ?? 0) / 60),
      globalRank: Number(rankRows[0]?.rank ?? 1),
      bestCompeteScore: Number(u.best_compete_score ?? 0),
      bestCompeteAccuracy: Number(u.best_compete_accuracy ?? 0),
      weekStreaks,
      studyMatrix,
      subjectProgress,
      missions,
      achievements,
      recentActivity: actRows.map((a) => ({
        id: String(a.id),
        type: String(a.event_type),
        title: String(a.title),
        xpDelta: Number(a.xp_delta ?? 0),
        createdAt: String(a.created_at),
      })),
      weakFocus,
    };

    return res.status(200).json(payload);
  } catch (err) {
    console.error('profile api error', err);
    return res.status(500).json({ error: 'DASHBOARD_LOAD_FAILED' });
  }
}
