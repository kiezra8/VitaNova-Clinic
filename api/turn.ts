/**
 * VitaNova Clinic — TURN relay credentials.
 *
 * GET /api/turn → { iceServers: RTCIceServer[] }
 *
 * The browser needs a TURN relay when a network (often mobile data) blocks a direct
 * device-to-device connection. This endpoint hands out short-lived relay passes.
 *
 * Option A — our own relay server (coturn, see turn-server/README.md). Used only if B isn't set.
 *   TURN_HOST    — the relay server's public IP or domain
 *   TURN_SECRET  — the shared secret printed by turn-server/setup.sh
 *   Passes are signed here with HMAC-SHA1 (coturn "use-auth-secret" / TURN REST API),
 *   so the secret never reaches the browser and each pass expires on its own.
 *
 * Option B — Cloudflare Realtime TURN. Preferred: managed, first 1,000 GB a month free.
 *   CLOUDFLARE_TURN_KEY_ID, CLOUDFLARE_TURN_API_TOKEN
 *
 * Set these in Vercel → Settings → Environment Variables (and .env for local dev).
 * Kept free of relative imports so Vercel can bundle it on its own.
 */
import { createHmac, randomBytes } from 'node:crypto';

const CREDENTIAL_TTL_SEC = 12 * 60 * 60; // 12 hours — longer than any consultation

export interface TurnResult {
  status: number;
  body: { iceServers?: unknown[]; error?: string };
}

/** Time-limited credentials for our own coturn server (TURN REST API scheme). */
export function selfHostedIceServers(host: string, secret: string, ttlSec = CREDENTIAL_TTL_SEC) {
  const expiry = Math.floor(Date.now() / 1000) + ttlSec;
  // Unique per pass, so each caller gets their own allocation quota on the relay
  const username = `${expiry}:vitanova-${randomBytes(6).toString('hex')}`;
  const credential = createHmac('sha1', secret).update(username).digest('base64');
  return [
    { urls: [`stun:${host}:3478`] },
    {
      urls: [`turn:${host}:3478?transport=udp`, `turn:${host}:3478?transport=tcp`],
      username,
      credential
    }
  ];
}

export async function getTurnIceServers(
  keyId: string | undefined,
  apiToken: string | undefined,
  own?: { host?: string; secret?: string }
): Promise<TurnResult> {
  // Cloudflare first (managed, nothing to maintain); our own relay only if Cloudflare isn't set
  if (!keyId || !apiToken) {
    if (own?.host && own?.secret) {
      return { status: 200, body: { iceServers: selfHostedIceServers(own.host.trim(), own.secret.trim()) } };
    }
    return { status: 503, body: { error: 'TURN relay is not configured.' } };
  }
  try {
    const res = await fetch(
      `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(keyId)}/credentials/generate-ice-servers`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ttl: CREDENTIAL_TTL_SEC })
      }
    );
    if (!res.ok) {
      const text = await res.text().catch(() => '');
      console.error('[VitaNova TURN] Cloudflare error', res.status, text.slice(0, 200));
      return { status: 502, body: { error: `Cloudflare TURN error (${res.status})` } };
    }
    const data: any = await res.json();
    // Accept both the array form and the older single-object form
    const raw = data?.iceServers;
    const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
    // Port 53 is blocked by most browsers; drop those URLs to avoid wasted attempts
    const iceServers = list
      .map((s: any) => {
        const urls = (Array.isArray(s.urls) ? s.urls : [s.urls]).filter(
          (u: string) => typeof u === 'string' && !/:53(\?|$)/.test(u)
        );
        return urls.length ? { ...s, urls } : null;
      })
      .filter(Boolean);
    return { status: 200, body: { iceServers } };
  } catch (err: any) {
    console.error('[VitaNova TURN] request failed', err);
    return { status: 502, body: { error: 'Could not reach Cloudflare TURN.' } };
  }
}

// Vercel serverless entry point
export default async function handler(req: any, res: any) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', 'GET');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  const result = await getTurnIceServers(
    process.env.CLOUDFLARE_TURN_KEY_ID,
    process.env.CLOUDFLARE_TURN_API_TOKEN,
    { host: process.env.TURN_HOST, secret: process.env.TURN_SECRET }
  );
  res.setHeader('Cache-Control', 'no-store');
  return res.status(result.status).json(result.body);
}
