import crypto from 'node:crypto';

let cachedToken: { token: string; exp: number } | null = null;

export function isFcmServerConfigured(): boolean {
  return Boolean(
    process.env.FIREBASE_PROJECT_ID &&
    process.env.FIREBASE_CLIENT_EMAIL &&
    process.env.FIREBASE_PRIVATE_KEY
  );
}

function base64url(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url');
}

async function getGoogleAccessToken(): Promise<string> {
  if (cachedToken && Date.now() < cachedToken.exp - 60_000) {
    return cachedToken.token;
  }
  const email = process.env.FIREBASE_CLIENT_EMAIL!;
  const privateKey = process.env.FIREBASE_PRIVATE_KEY!.replace(/\\n/g, '\n');
  const now = Math.floor(Date.now() / 1000);

  const header = base64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claim = base64url(
    JSON.stringify({
      iss: email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })
  );
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(`${header}.${claim}`);
  const signature = signer.sign(privateKey).toString('base64url');
  const jwt = `${header}.${claim}.${signature}`;

  const resp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  });
  if (!resp.ok) {
    const errText = await resp.text();
    throw new Error(`FCM OAuth failed: ${resp.status} ${errText.slice(0, 200)}`);
  }
  const data = (await resp.json()) as { access_token: string; expires_in: number };
  cachedToken = { token: data.access_token, exp: Date.now() + (data.expires_in || 3600) * 1000 };
  return cachedToken.token;
}

export async function sendFcmPush(params: {
  token: string;
  title: string;
  body: string;
  url?: string;
  tag?: string;
}): Promise<{ ok: boolean; messageId?: string; error?: string; invalidToken?: boolean }> {
  if (!isFcmServerConfigured()) {
    return { ok: false, error: 'FCM_NOT_CONFIGURED' };
  }
  try {
    const accessToken = await getGoogleAccessToken();
    const projectId = process.env.FIREBASE_PROJECT_ID!;
    const resp = await fetch(`https://fcm.googleapis.com/v1/projects/${projectId}/messages:send`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        message: {
          token: params.token,
          notification: {
            title: params.title,
            body: params.body,
          },
          data: {
            url: params.url || '/',
            tag: params.tag || 'numbli',
          },
          webpush: {
            fcm_options: { link: params.url || '/' },
            notification: { icon: '/favicon.svg', badge: '/favicon.svg' },
          },
          android: {
            priority: 'high',
            notification: { sound: 'default', color: '#a855f7' },
          },
        },
      }),
    });

    if (!resp.ok) {
      const errBody = await resp.text();
      const invalidToken = resp.status === 404 || errBody.includes('UNREGISTERED') || errBody.includes('INVALID_ARGUMENT');
      return { ok: false, error: `HTTP ${resp.status}`, invalidToken };
    }
    const json = (await resp.json()) as { name?: string };
    return { ok: true, messageId: json.name };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : 'SEND_ERROR' };
  }
}
