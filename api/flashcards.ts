import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getSql, isDbConfigured } from '../lib/server/db.js';
import { getSessionFromReq, handlePreflight, requireUser } from '../lib/server/auth.js';
import { FLASHCARD_SEED } from '../shared/flashcardBank.js';
import { updateSm2 } from '../shared/sm2.js';
import { awardXpAndUpdateStreak, unlockAchievementDirect } from '../lib/server/gamification.js';
import type { FlashcardItem } from '../shared/types.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (handlePreflight(req, res)) return;
  const action = String(req.query.action || 'list');

  if (action === 'list' && req.method === 'GET') {
    const subject = String(req.query.subject || 'all');
    const session = getSessionFromReq(req);

    if (!session || !isDbConfigured()) {
      const filtered = FLASHCARD_SEED.filter((f) => subject === 'all' || f.subject === subject).map<FlashcardItem>((f) => ({
        ...f,
        easeFactor: 2.5,
        intervalDays: 0,
        repetitions: 0,
        lapses: 0,
        dueAt: new Date().toISOString(),
        status: 'new',
      }));
      return res.status(200).json({ cards: filtered, persisted: false });
    }

    const sql = getSql();
    const rows = subject === 'all'
      ? await sql`
          SELECT f.id, s.slug AS subject, f.topic, f.difficulty, f.front, f.back,
                 COALESCE(fp.ease_factor, 2.5) AS ease_factor,
                 COALESCE(fp.interval_days, 0)::int AS interval_days,
                 COALESCE(fp.repetitions, 0)::int AS repetitions,
                 COALESCE(fp.lapses, 0)::int AS lapses,
                 COALESCE(fp.due_at, NOW()) AS due_at,
                 COALESCE(fp.status, 'new') AS status
          FROM flashcards f
          JOIN subjects s ON s.id = f.subject_id
          LEFT JOIN flashcard_progress fp ON fp.flashcard_id = f.id AND fp.user_id = ${session.userId}
          ORDER BY COALESCE(fp.lapses, 0) DESC, COALESCE(fp.due_at, NOW()) ASC
        `
      : await sql`
          SELECT f.id, s.slug AS subject, f.topic, f.difficulty, f.front, f.back,
                 COALESCE(fp.ease_factor, 2.5) AS ease_factor,
                 COALESCE(fp.interval_days, 0)::int AS interval_days,
                 COALESCE(fp.repetitions, 0)::int AS repetitions,
                 COALESCE(fp.lapses, 0)::int AS lapses,
                 COALESCE(fp.due_at, NOW()) AS due_at,
                 COALESCE(fp.status, 'new') AS status
          FROM flashcards f
          JOIN subjects s ON s.id = f.subject_id
          LEFT JOIN flashcard_progress fp ON fp.flashcard_id = f.id AND fp.user_id = ${session.userId}
          WHERE s.slug = ${subject}
          ORDER BY COALESCE(fp.lapses, 0) DESC, COALESCE(fp.due_at, NOW()) ASC
        `;

    return res.status(200).json({
      cards: rows.map((r) => ({
        id: String(r.id),
        subject: String(r.subject) as FlashcardItem['subject'],
        topic: String(r.topic),
        difficulty: String(r.difficulty) as FlashcardItem['difficulty'],
        front: String(r.front),
        back: String(r.back),
        easeFactor: Number(r.ease_factor),
        intervalDays: Number(r.interval_days),
        repetitions: Number(r.repetitions),
        lapses: Number(r.lapses),
        dueAt: String(r.due_at),
        status: String(r.status) as FlashcardItem['status'],
      })),
      persisted: true,
    });
  }

  if (action === 'review' && req.method === 'POST') {
    const session = await requireUser(req, res);
    if (!session) return;
    const cardId = String(req.body?.cardId || '');
    const qRaw = Number(req.body?.quality);
    const quality = ([1, 3, 4, 5].includes(qRaw) ? qRaw : 4) as 1 | 3 | 4 | 5;
    if (!cardId) return res.status(400).json({ error: 'MISSING_CARD_ID' });

    const sql = getSql();
    const curRows = await sql`
      SELECT ease_factor, interval_days, repetitions, lapses
      FROM flashcard_progress WHERE user_id = ${session.userId} AND flashcard_id = ${cardId} LIMIT 1
    `;
    const prev = curRows[0]
      ? {
          easeFactor: Number(curRows[0].ease_factor),
          intervalDays: Number(curRows[0].interval_days),
          repetitions: Number(curRows[0].repetitions),
          lapses: Number(curRows[0].lapses),
        }
      : { easeFactor: 2.5, intervalDays: 0, repetitions: 0, lapses: 0 };

    const next = updateSm2(prev, quality);
    await sql`
      INSERT INTO flashcard_progress (user_id, flashcard_id, ease_factor, interval_days, repetitions, lapses, status, due_at, last_reviewed_at)
      VALUES (${session.userId}, ${cardId}, ${next.easeFactor}, ${next.intervalDays}, ${next.repetitions}, ${next.lapses}, ${next.status}, ${next.dueAt.toISOString()}, NOW())
      ON CONFLICT (user_id, flashcard_id) DO UPDATE SET
        ease_factor = ${next.easeFactor},
        interval_days = ${next.intervalDays},
        repetitions = ${next.repetitions},
        lapses = ${next.lapses},
        status = ${next.status},
        due_at = ${next.dueAt.toISOString()},
        last_reviewed_at = NOW()
    `;

    const userRows = await sql`SELECT timezone FROM users WHERE id = ${session.userId} LIMIT 1`;
    const tz = String(userRows[0]?.timezone || 'Asia/Kolkata');
    const xp = quality >= 4 ? 5 : 2;
    const gamif = await awardXpAndUpdateStreak({
      userId: session.userId,
      timezone: tz,
      xpAmount: xp,
      reason: 'flashcard_review',
      refId: cardId,
      studySeconds: 15,
      flashReviewed: 1,
    });

    const revCount = await sql`SELECT COUNT(*)::int AS c FROM flashcard_progress WHERE user_id = ${session.userId}`;
    if (Number(revCount[0]?.c ?? 0) >= 10) {
      const a = await unlockAchievementDirect(session.userId, 'flash_10');
      if (a) gamif.unlockedAchievements.push(a);
    }

    return res.status(200).json({ ok: true, next: { ...next, dueAt: next.dueAt.toISOString() }, xpAwarded: xp, ...gamif });
  }

  return res.status(400).json({ error: 'INVALID_ACTION' });
}
