import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getSql, isDbConfigured } from '../lib/server/db.js';
import { handlePreflight } from '../lib/server/auth.js';
import { isFcmServerConfigured } from '../lib/server/fcm.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (handlePreflight(req, res)) return;
  const dbConfigured = isDbConfigured();
  let dbConnected = false;
  let schemaReady = false;

  if (dbConfigured) {
    try {
      const sql = getSql();
      await sql`SELECT 1`;
      dbConnected = true;
      const tbl = await sql`
        SELECT COUNT(*)::int AS cnt FROM information_schema.tables
        WHERE table_schema = 'public' AND table_name IN ('users','user_profiles','questions','flashcards','friendships')
      `;
      schemaReady = Number(tbl[0]?.cnt ?? 0) >= 5;
    } catch {
      dbConnected = false;
    }
  }

  res.status(200).json({
    ok: true,
    service: 'numbli-api',
    dbConfigured,
    dbConnected,
    schemaReady,
    googleAuthConfigured: Boolean(process.env.GOOGLE_CLIENT_ID || process.env.VITE_GOOGLE_CLIENT_ID),
    sessionConfigured: Boolean(process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 16),
    fcmConfigured: isFcmServerConfigured(),
    timestamp: new Date().toISOString(),
  });
}
