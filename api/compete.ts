import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getSql, isDbConfigured } from '../lib/server/db.js';
import { getSessionFromReq, handlePreflight, requireUser, signToken, verifyToken } from '../lib/server/auth.js';
import { buildVerifiedQuestion, generateSessionQuestions, gradeVerifiedAnswer, stripAnswer } from '../shared/questionEngine.js';
import { awardXpAndUpdateStreak } from '../lib/server/gamification.js';
import type { Difficulty, LeaderboardEntry, SubjectSlug } from '../shared/types.js';

interface BlitzTokenPayload {
  userId: string;
  nonce: string;
  subject: string;
  difficulty: Difficulty;
  startedAt: number;
  questionIds: string[];
  exp: number;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (handlePreflight(req, res)) return;
  const action = String(req.query.action || 'leaderboard');

  if (action === 'leaderboard' && req.method === 'GET') {
    if (!isDbConfigured()) {
      return res.status(200).json({ entries: [], scope: 'global', dbConfigured: false });
    }
    const scope = String(req.query.scope || 'global');
    const subject = String(req.query.subject || 'all');
    const session = getSessionFromReq(req);
    const sql = getSql();

    try {
      let rows: Record<string, unknown>[] = [];
      if (scope === 'weekly') {
        rows = await sql`
          SELECT u.id, u.username, u.display_name, u.avatar_url, u.country_code, p.weekly_xp AS xp, p.league, COALESCE(s.current_streak, 0)::int AS streak
          FROM users u JOIN user_profiles p ON p.user_id = u.id LEFT JOIN streaks s ON s.user_id = u.id
          WHERE p.profile_public = TRUE
          ORDER BY p.weekly_xp DESC, u.created_at ASC LIMIT 50
        `;
      } else if (scope === 'country' && session) {
        const me = await sql`SELECT country_code FROM users WHERE id = ${session.userId} LIMIT 1`;
        const cc = String(me[0]?.country_code || 'IN');
        rows = await sql`
          SELECT u.id, u.username, u.display_name, u.avatar_url, u.country_code, p.total_xp AS xp, p.league, COALESCE(s.current_streak, 0)::int AS streak
          FROM users u JOIN user_profiles p ON p.user_id = u.id LEFT JOIN streaks s ON s.user_id = u.id
          WHERE p.profile_public = TRUE AND u.country_code = ${cc}
          ORDER BY p.total_xp DESC LIMIT 50
        `;
      } else if (scope === 'friends' && session) {
        rows = await sql`
          SELECT u.id, u.username, u.display_name, u.avatar_url, u.country_code, p.total_xp AS xp, p.league, COALESCE(s.current_streak, 0)::int AS streak
          FROM users u JOIN user_profiles p ON p.user_id = u.id LEFT JOIN streaks s ON s.user_id = u.id
          WHERE u.id = ${session.userId} OR u.id IN (
            SELECT CASE WHEN requester_id = ${session.userId} THEN addressee_id ELSE requester_id END
            FROM friendships WHERE status = 'accepted' AND (requester_id = ${session.userId} OR addressee_id = ${session.userId})
          )
          ORDER BY p.total_xp DESC LIMIT 50
        `;
      } else if (scope === 'subject' && subject !== 'all') {
        rows = await sql`
          SELECT u.id, u.username, u.display_name, u.avatar_url, u.country_code,
                 COALESCE(SUM(ua.xp_awarded), 0)::int AS xp, p.league, COALESCE(s.current_streak, 0)::int AS streak
          FROM users u
          JOIN user_profiles p ON p.user_id = u.id
          LEFT JOIN streaks s ON s.user_id = u.id
          LEFT JOIN user_answers ua ON ua.user_id = u.id AND ua.subject_slug = ${subject}
          WHERE p.profile_public = TRUE
          GROUP BY u.id, u.username, u.display_name, u.avatar_url, u.country_code, p.league, s.current_streak
          HAVING COALESCE(SUM(ua.xp_awarded), 0) > 0
          ORDER BY xp DESC LIMIT 50
        `;
      } else {
        rows = await sql`
          SELECT u.id, u.username, u.display_name, u.avatar_url, u.country_code, p.total_xp AS xp, p.league, COALESCE(s.current_streak, 0)::int AS streak
          FROM users u JOIN user_profiles p ON p.user_id = u.id LEFT JOIN streaks s ON s.user_id = u.id
          WHERE p.profile_public = TRUE
          ORDER BY p.total_xp DESC, u.created_at ASC LIMIT 50
        `;
      }

      const entries: LeaderboardEntry[] = rows.map((r, i) => ({
        rank: i + 1,
        userId: String(r.id),
        username: String(r.username),
        displayName: String(r.display_name),
        avatarUrl: r.avatar_url ? String(r.avatar_url) : null,
        countryCode: String(r.country_code || 'IN').trim(),
        xp: Number(r.xp ?? 0),
        league: r.league as LeaderboardEntry['league'],
        streak: Number(r.streak ?? 0),
        isCurrentUser: session ? String(r.id) === session.userId : false,
      }));
      return res.status(200).json({ entries, scope, subject, dbConfigured: true });
    } catch {
      return res.status(500).json({ error: 'LEADERBOARD_FAILED' });
    }
  }

  // Start a server-signed 60-second Blitz challenge (anti-cheat nonce + exact question IDs)
  if (action === 'start' && req.method === 'POST') {
    const rawSubject = String(req.body?.subject || 'all');
    const difficulty = (['easy', 'medium', 'hard'].includes(String(req.body?.difficulty)) ? req.body.difficulty : 'medium') as Difficulty;
    const nonce = crypto.randomBytes(12).toString('hex');
    const qs = generateSessionQuestions(rawSubject as SubjectSlug | 'all', difficulty, 25, `blitz-${nonce}`, false);
    const questionIds = qs.map((q) => q.id);

    const session = getSessionFromReq(req);
    let challengeToken: string | null = null;
    if (session && process.env.SESSION_SECRET) {
      challengeToken = signToken({
        userId: session.userId,
        nonce,
        subject: rawSubject,
        difficulty,
        startedAt: Date.now(),
        questionIds,
        exp: Date.now() + 180_000,
      } satisfies BlitzTokenPayload);
    }

    return res.status(200).json({
      challengeToken,
      nonce,
      durationSeconds: 60,
      subject: rawSubject,
      difficulty,
      questions: qs.map(stripAnswer),
    });
  }

  // Server-validated submission of 60-second challenge
  if (action === 'submit' && req.method === 'POST') {
    const answers = Array.isArray(req.body?.answers) ? req.body.answers : [];
    const challengeToken = typeof req.body?.challengeToken === 'string' ? req.body.challengeToken : undefined;
    const clientDuration = Math.max(5, Math.min(65, Number(req.body?.durationSeconds ?? 60)));

    let correct = 0;
    let attempted = 0;
    let totalMs = 0;
    const breakdown: { questionId: string; correct: boolean; correctDisplay: string }[] = [];

    for (const item of answers.slice(0, 40)) {
      const qid = String(item?.questionId || '');
      if (!qid.startsWith('gen:')) continue;
      const verified = buildVerifiedQuestion(qid);
      const graded = gradeVerifiedAnswer(verified, item?.response);
      attempted++;
      if (graded.correct) correct++;
      totalMs += Math.max(100, Math.min(60_000, Number(item?.responseTimeMs ?? 2000)));
      breakdown.push({ questionId: qid, correct: graded.correct, correctDisplay: graded.correctDisplay });
    }

    const accuracy = attempted > 0 ? Math.round((correct / attempted) * 1000) / 10 : 0;
    const avgResponseMs = attempted > 0 ? Math.round(totalMs / attempted) : 0;
    const score = Math.round(correct * 100 + accuracy * 2);
    const xpAwarded = Math.min(250, Math.max(10, correct * 12 + (accuracy >= 80 && attempted >= 5 ? 25 : 0)));

    const session = getSessionFromReq(req);
    if (!session || !isDbConfigured() || !challengeToken) {
      return res.status(200).json({ attempted, correct, accuracy, avgResponseMs, score, xpAwarded, persisted: false, breakdown });
    }

    const payload = verifyToken<BlitzTokenPayload>(challengeToken);
    if (!payload || payload.userId !== session.userId) {
      return res.status(400).json({ error: 'INVALID_CHALLENGE_TOKEN' });
    }
    const elapsedSec = (Date.now() - payload.startedAt) / 1000;
    if (elapsedSec > 180) {
      return res.status(400).json({ error: 'CHALLENGE_EXPIRED' });
    }

    const sql = getSql();
    const dup = await sql`SELECT id FROM competition_results WHERE nonce = ${payload.nonce} LIMIT 1`;
    if (dup.length > 0) return res.status(409).json({ error: 'DUPLICATE_SUBMISSION' });

    const userRows = await sql`SELECT timezone FROM users WHERE id = ${session.userId} LIMIT 1`;
    const tz = String(userRows[0]?.timezone || 'Asia/Kolkata');

    await sql`
      INSERT INTO competition_results (user_id, subject_slug, difficulty, attempted, correct, accuracy, avg_response_ms, score, xp_awarded, duration_seconds, nonce)
      VALUES (${session.userId}, ${payload.subject}, ${payload.difficulty}, ${attempted}, ${correct}, ${accuracy}, ${avgResponseMs}, ${score}, ${xpAwarded}, ${Math.min(60, Math.round(clientDuration))}, ${payload.nonce})
    `;
    await sql`
      INSERT INTO activity_feed (user_id, event_type, title, xp_delta)
      VALUES (${session.userId}, 'compete', ${`Scored ${score} (${correct}/${attempted}) in 60s Blitz`}, ${xpAwarded})
    `;

    const gamif = await awardXpAndUpdateStreak({
      userId: session.userId,
      timezone: tz,
      xpAmount: xpAwarded,
      reason: 'blitz_60s',
      subjectSlug: payload.subject === 'all' ? undefined : payload.subject,
      refId: payload.nonce,
      studySeconds: Math.min(60, Math.round(clientDuration)),
      answeredDelta: attempted,
      correctDelta: correct,
      competeScore: score,
      competeAccuracy: accuracy,
    });

    return res.status(200).json({
      attempted,
      correct,
      accuracy,
      avgResponseMs,
      score,
      xpAwarded,
      persisted: true,
      breakdown,
      ...gamif,
    });
  }

  return res.status(400).json({ error: 'INVALID_ACTION' });
}
