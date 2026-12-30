import fs from 'node:fs';
import path from 'node:path';
import { neon } from '@neondatabase/serverless';
import { ACHIEVEMENTS_SEED, DAILY_MISSIONS_SEED, SUBJECTS } from '../shared/constants.js';
import { FLASHCARD_SEED } from '../shared/flashcardBank.js';
import { generateSessionQuestions } from '../shared/questionEngine.js';

async function main() {
  const url = process.env.DATABASE_URL;
  if (!url) {
    console.error('ERROR: DATABASE_URL is required. Copy .env.example to .env and set your Neon connection string.');
    process.exit(1);
  }
  const sql = neon(url);

  console.log('1/4 Applying Neon schema (db/schema.sql)...');
  const schemaSql = fs.readFileSync(path.join(process.cwd(), 'db', 'schema.sql'), 'utf-8');
  // Split safely on semicolon followed by newline (avoiding comments)
  const statements = schemaSql
    .split(/;\s*\n/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0 && !s.split('\n').every((line) => line.trim().startsWith('--') || !line.trim()));

  for (const stmt of statements) {
    await sql.query(stmt);
  }

  console.log('2/4 Seeding subjects & topics...');
  const subjectIds: Record<string, number> = {};
  for (let i = 0; i < SUBJECTS.length; i++) {
    const s = SUBJECTS[i];
    const rows = await sql`
      INSERT INTO subjects (slug, name, short_name, description, accent_color, icon_name, sort_order)
      VALUES (${s.slug}, ${s.name}, ${s.shortName}, ${s.description}, ${s.accent}, ${s.icon}, ${i})
      ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description
      RETURNING id
    `;
    subjectIds[s.slug] = rows[0].id;
    for (const topicName of s.topics) {
      const slug = topicName.toLowerCase().replace(/[^a-z0-9]+/g, '-');
      await sql`
        INSERT INTO topics (subject_id, slug, name)
        VALUES (${rows[0].id}, ${slug}, ${topicName})
        ON CONFLICT (subject_id, slug) DO NOTHING
      `;
    }
  }

  console.log('3/4 Seeding achievements, daily missions & flashcards...');
  for (const a of ACHIEVEMENTS_SEED) {
    await sql`
      INSERT INTO achievements (code, name, description, icon, category, xp_req)
      VALUES (${a.code}, ${a.name}, ${a.description}, ${a.icon}, ${a.category}, ${a.xpReq})
      ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description
    `;
  }
  for (const m of DAILY_MISSIONS_SEED) {
    await sql`
      INSERT INTO daily_missions (code, title, description, target, xp_reward)
      VALUES (${m.code}, ${m.title}, ${m.description}, ${m.target}, ${m.xpReward})
      ON CONFLICT (code) DO UPDATE SET title = EXCLUDED.title, target = EXCLUDED.target
    `;
  }
  for (const fc of FLASHCARD_SEED) {
    await sql`
      INSERT INTO flashcards (id, subject_id, topic, difficulty, front, back)
      VALUES (${fc.id}, ${subjectIds[fc.subject]}, ${fc.topic}, ${fc.difficulty}, ${fc.front}, ${fc.back})
      ON CONFLICT (id) DO UPDATE SET front = EXCLUDED.front, back = EXCLUDED.back
    `;
  }

  console.log('4/4 Replacing starter bank with audited 40% Easy / 35% Medium / 25% Hard distribution...');
  await sql`DELETE FROM questions WHERE source = 'verified_seed'`;
  let count = 0;
  for (const s of SUBJECTS) {
    // 20 questions per subject: 8 Easy (40%), 7 Medium (35%), 5 Hard (25%)
    const plan: [difficulty: 'easy' | 'medium' | 'hard', qty: number][] = [
      ['easy', 8],
      ['medium', 7],
      ['hard', 5],
    ];
    for (const [diff, qty] of plan) {
      const qs = generateSessionQuestions(s.slug, diff, qty, `seed-v2-${s.slug}-${diff}`, true);
      for (const q of qs) {
        const topicSlug = q.topic.toLowerCase().replace(/[^a-z0-9]+/g, '-');
        const topicRows = await sql`
          SELECT id FROM topics WHERE subject_id = ${subjectIds[s.slug]} AND slug = ${topicSlug} LIMIT 1
        `;
        const topicId = topicRows[0]?.id ?? null;
        await sql`
          INSERT INTO questions (id, subject_id, topic_id, difficulty, format, prompt, correct_option_id, correct_numeric, numeric_tolerance, correct_boolean, correct_pairs, match_left, match_right, explanation, xp_reward, is_verified, source)
          VALUES (
            ${q.id}, ${subjectIds[s.slug]}, ${topicId}, ${q.difficulty}, ${q.format}, ${q.prompt},
            ${q.correctOptionId ?? null}, ${q.correctNumeric ?? null}, ${q.numericTolerance ?? 0.01},
            ${q.correctBoolean ?? null}, ${q.correctPairs ? JSON.stringify(q.correctPairs) : null},
            ${q.matchLeft ? JSON.stringify(q.matchLeft) : null}, ${q.matchRight ? JSON.stringify(q.matchRight) : null},
            ${q.explanation}, ${q.xpReward}, TRUE, 'verified_seed'
          )
          ON CONFLICT (id) DO NOTHING
        `;
        if (q.options) {
          for (const opt of q.options) {
            await sql`
              INSERT INTO answer_options (question_id, option_key, option_text, is_correct)
              VALUES (${q.id}, ${opt.id}, ${opt.text}, ${opt.id === q.correctOptionId})
              ON CONFLICT (question_id, option_key) DO NOTHING
            `;
          }
        }
        count++;
      }
    }
  }
  console.log(`Done! Seeded ${SUBJECTS.length} subjects, ${FLASHCARD_SEED.length} flashcards, and ${count} audited questions (40% Easy / 35% Medium / 25% Hard).`);
}

main().catch((err) => {
  console.error('Seed failed:', err);
  process.exit(1);
});
