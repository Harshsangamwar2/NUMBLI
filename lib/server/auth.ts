import crypto from 'node:crypto';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import { createRemoteJWKSet, jwtVerify } from 'jose';
import { getSql, isDbConfigured } from './db.js';

const GOOGLE_JWKS = createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
const COOKIE_NAME = 'numbli_session';

export interface SessionPayload {
  userId: string;
  email: string;
  exp: number;
}

function getSecret(): string {
  const secret = process.env.SESSION_SECRET;
  if (!secret || secret.length < 16) {
    throw new Error('SESSION_SECRET_MISSING');
  }
  return secret;
}

export function signToken(payload: object): string {
  const data = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', getSecret()).update(data).digest('base64url');
  return `${data}.${sig}`;
}

export function verifyToken<T = SessionPayload>(token: string | undefined): T | null {
  if (!token || !token.includes('.')) return null;
  try {
    const [data, sig] = token.split('.');
    const expected = crypto.createHmac('sha256', getSecret()).update(data).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const parsed = JSON.parse(Buffer.from(data, 'base64url').toString('utf8')) as T & { exp?: number };
    if (parsed.exp && Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookies(req: VercelRequest): Record<string, string> {
  const raw = req.headers.cookie || '';
  const out: Record<string, string> = {};
  raw.split(';').forEach((pair) => {
    const idx = pair.indexOf('=');
    if (idx === -1) return;
    const key = pair.slice(0, idx).trim();
    const val = decodeURIComponent(pair.slice(idx + 1).trim());
    out[key] = val;
  });
  return out;
}

export function setSessionCookie(res: VercelResponse, userId: string, email: string) {
  const exp = Date.now() + 30 * 24 * 60 * 60 * 1000;
  const token = signToken({ userId, email, exp });
  const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
  const cookie = `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${30 * 24 * 60 * 60}${isProd ? '; Secure' : ''}`;
  res.setHeader('Set-Cookie', cookie);
  return token;
}

export function clearSessionCookie(res: VercelResponse) {
  const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
  res.setHeader('Set-Cookie', `${COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${isProd ? '; Secure' : ''}`);
}

export function getSessionFromReq(req: VercelRequest): SessionPayload | null {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const fromHeader = verifyToken<SessionPayload>(authHeader.slice(7).trim());
      if (fromHeader) return fromHeader;
    }
    const cookies = parseCookies(req);
    return verifyToken<SessionPayload>(cookies[COOKIE_NAME]);
  } catch {
    return null;
  }
}

export async function requireUser(req: VercelRequest, res: VercelResponse): Promise<SessionPayload | null> {
  if (!isDbConfigured()) {
    res.status(503).json({ error: 'DATABASE_NOT_CONFIGURED', message: 'Connect Neon DATABASE_URL in environment variables.' });
    return null;
  }
  const session = getSessionFromReq(req);
  if (!session) {
    res.status(401).json({ error: 'UNAUTHORIZED', message: 'Please sign in with Google to continue.' });
    return null;
  }
  return session;
}

export async function verifyGoogleIdToken(idToken: string): Promise<{ sub: string; email: string; name: string; picture: string | null }> {
  const clientId = process.env.GOOGLE_CLIENT_ID || process.env.VITE_GOOGLE_CLIENT_ID;
  if (!clientId) {
    throw new Error('GOOGLE_CLIENT_ID_MISSING');
  }
  const { payload } = await jwtVerify(idToken, GOOGLE_JWKS, {
    issuer: ['https://accounts.google.com', 'accounts.google.com'],
    audience: clientId,
  });
  if (!payload.sub || !payload.email || payload.email_verified === false) {
    throw new Error('INVALID_GOOGLE_TOKEN');
  }
  return {
    sub: String(payload.sub),
    email: String(payload.email).toLowerCase(),
    name: String(payload.name || String(payload.email).split('@')[0]),
    picture: payload.picture ? String(payload.picture) : null,
  };
}

export async function checkRateLimit(key: string, maxRequests: number, windowSeconds: number): Promise<boolean> {
  if (!isDbConfigured()) return true;
  try {
    const sql = getSql();
    const rows = await sql`
      INSERT INTO rate_limits (bucket_key, count, window_start)
      VALUES (${key}, 1, NOW())
      ON CONFLICT (bucket_key) DO UPDATE SET
        count = CASE WHEN rate_limits.window_start < NOW() - (${windowSeconds} || ' seconds')::interval THEN 1 ELSE rate_limits.count + 1 END,
        window_start = CASE WHEN rate_limits.window_start < NOW() - (${windowSeconds} || ' seconds')::interval THEN NOW() ELSE rate_limits.window_start END
      RETURNING count
    `;
    return Number(rows[0]?.count ?? 1) <= maxRequests;
  } catch {
    return true;
  }
}

export function setCorsHeaders(req: VercelRequest, res: VercelResponse) {
  const origin = req.headers.origin;
  if (origin && (origin.startsWith('http://localhost') || origin.startsWith('https://localhost') || origin.startsWith('capacitor://') || origin.endsWith('.vercel.app'))) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization');
  }
}

export function handlePreflight(req: VercelRequest, res: VercelResponse): boolean {
  setCorsHeaders(req, res);
  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return true;
  }
  return false;
}
