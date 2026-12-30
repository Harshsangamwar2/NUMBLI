import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getSql, isDbConfigured } from '../lib/server/db.js';
import { checkRateLimit, getSessionFromReq, handlePreflight, requireUser } from '../lib/server/auth.js';
import { buildVerifiedQuestion, generateSessionQuestions, gradeVerifiedAnswer, stripAnswer } from '../shared/questionEngine.js';
import { awardXpAndUpdateStreak, unlockAchievementDirect } from '../lib/server/gamification.js';
import type { Difficulty, SubjectSlug } from '../shared/types.js';

const VALID_SUBJECTS = new Set(['math', 'physics', 'cs', 'programming', 'quant', 'all']);
const VALID_DIFFS = new Set(['easy', 'medium', 'hard', 'mixed']);

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (handlePreflight(req, res)) return;
  const action = String(req.query.action || 'session');

  // Generate verified questions (works signed-in with Neon session record, or read-only preview)
  if (action === 'session' && req.method === 'POST') {
    const rawSubject = String(req.body?.subject || 'math');
    const rawDiff = String(req.body?.difficulty || 'easy');
    const count = Math.max(3, Math.min(15, Number(req.body?.count ?? 6)));
    if (!VALID_SUBJECTS.has(rawSubject) || !VALID_DIFFS.has(rawDiff)) {
      return res.status(400).json({ error: 'INVALID_PARAMS' });
    }
    const subject = rawSubject as SubjectSlug | 'all';
    const difficulty = rawDiff as Difficulty | 'mixed';
    const dbDiff: Difficulty = difficulty === 'mixed' ? 'medium' : difficulty;
    const seedPrefix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
    const questions = generateSessionQuestions(subject, difficulty, count, seedPrefix, true).map(stripAnswer);

    let sessionId: string | null = null;
    const session = getSessionFromReq(req);
    if (session && isDbConfigured()) {
      try {
        const sql = getSql();
        const rows = await sql`
          INSERT INTO learning_sessions (user_id, subject_slug, difficulty, mode, question_count)
          VALUES (${session.userId}, ${subject}, ${dbDiff}, 'practice', ${questions.length})
          RETURNING id
        `;
        sessionId = String(rows[0]?.id);
      } catch {
        sessionId = null;
      }
    }

    return res.status(200).json({ sessionId, subject, difficulty, questions });
  }

  // Server-side answer validation & XP/streak update
  if (action === 'answer' && req.method === 'POST') {
    const questionId = String(req.body?.questionId || '');
    const response = req.body?.response;
    const sessionId = typeof req.body?.sessionId === 'string' ? req.body.sessionId : null;
    const responseTimeMs = Math.max(0, Math.min(300_000, Number(req.body?.responseTimeMs ?? 0)));

    if (!questionId.startsWith('gen:')) {
      return res.status(400).json({ error: 'INVALID_QUESTION_ID' });
    }
    const verified = buildVerifiedQuestion(questionId);
    const graded = gradeVerifiedAnswer(verified, response);
    const xpAwarded = graded.correct ? verified.xpReward : 2; // small effort XP

    const session = getSessionFromReq(req);
    if (!session || !isDbConfigured()) {
      return res.status(200).json({
        questionId,
        correct: graded.correct,
        explanation: verified.explanation,
        xpAwarded,
        correctDisplay: graded.correctDisplay,
        persisted: false,
      });
    }

    const allowed = await checkRateLimit(`ans:${session.userId}`, 90, 60);
    if (!allowed) return res.status(429).json({ error: 'RATE_LIMITED' });

    const sql = getSql();
    const userRows = await sql`SELECT timezone FROM users WHERE id = ${session.userId} LIMIT 1`;
    const tz = String(userRows[0]?.timezone || 'Asia/Kolkata');

    // Prevent duplicate XP farming on same question ID within same session
    if (sessionId) {
      const dup = await sql`
        SELECT id FROM user_answers WHERE user_id = ${session.userId} AND session_id = ${sessionId}::uuid AND question_id = ${questionId} LIMIT 1
      `;
      if (dup.length > 0) {
        return res.status(409).json({ error: 'ALREADY_ANSWERED' });
      }
    }

    await sql`
      INSERT INTO user_answers (user_id, session_id, question_id, subject_slug, topic, difficulty, format, user_response, is_correct, response_time_ms, xp_awarded)
      VALUES (${session.userId}, ${sessionId ? sessionId : null}::uuid, ${questionId}, ${verified.subject}, ${verified.topic}, ${verified.difficulty}, ${verified.format}, ${graded.normalizedResponse.slice(0, 500)}, ${graded.correct}, ${responseTimeMs}, ${xpAwarded})
    `;

    if (sessionId) {
      await sql`
        UPDATE learning_sessions
        SET correct_count = correct_count + ${graded.correct ? 1 : 0},
            xp_earned = xp_earned + ${xpAwarded},
            duration_seconds = duration_seconds + ${Math.round(responseTimeMs / 1000)}
        WHERE id = ${sessionId}::uuid AND user_id = ${session.userId}
      `;
    }

    const gamif = await awardXpAndUpdateStreak({
      userId: session.userId,
      timezone: tz,
      xpAmount: xpAwarded,
      reason: graded.correct ? 'correct_answer' : 'practice_effort',
      subjectSlug: verified.subject,
      refId: questionId,
      studySeconds: Math.round(responseTimeMs / 1000),
      answeredDelta: 1,
      correctDelta: graded.correct ? 1 : 0,
    });

    return res.status(200).json({
      questionId,
      correct: graded.correct,
      explanation: verified.explanation,
      xpAwarded,
      correctDisplay: graded.correctDisplay,
      persisted: true,
      ...gamif,
    });
  }

  if (action === 'complete' && req.method === 'POST') {
    const session = await requireUser(req, res);
    if (!session) return;
    const sessionId = String(req.body?.sessionId || '');
    if (!sessionId) return res.status(400).json({ error: 'MISSING_SESSION_ID' });

    const sql = getSql();
    const rows = await sql`
      UPDATE learning_sessions
      SET completed_at = NOW()
      WHERE id = ${sessionId}::uuid AND user_id = ${session.userId}
      RETURNING subject_slug, question_count, correct_count, xp_earned
    `;
    if (rows.length === 0) return res.status(404).json({ error: 'SESSION_NOT_FOUND' });
    const s = rows[0];
    const unlocked = [];
    if (Number(s.question_count) > 0 && Number(s.correct_count) === Number(s.question_count)) {
      const a = await unlockAchievementDirect(session.userId, 'perfect_session');
      if (a) unlocked.push(a);
    }
    await sql`
      INSERT INTO activity_feed (user_id, event_type, title, xp_delta)
      VALUES (${session.userId}, 'session', ${`Finished ${s.subject_slug.toUpperCase()} session (${s.correct_count}/${s.question_count})`}, ${Number(s.xp_earned)})
    `;
    return res.status(200).json({ ok: true, unlockedAchievements: unlocked });
  }

  return res.status(400).json({ error: 'INVALID_ACTION' });
}
