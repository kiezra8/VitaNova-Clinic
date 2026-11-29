/**
 * VitaNova Clinic — TURN relay credentials (Cloudflare Realtime TURN).
 *
 * GET /api/turn → { iceServers: RTCIceServer[] }
 *
 * The browser needs a TURN relay when a network (often mobile data) blocks a direct
 * device-to-device connection. Cloudflare issues short-lived relay credentials; the
 * API token that creates them must stay on the server, so the app asks this function.
 *
 * Env (Vercel → Settings → Environment Variables, and .env for local dev):
 *   CLOUDFLARE_TURN_KEY_ID     — "Turn Token ID" from Cloudflare dashboard → Realtime → TURN
 *   CLOUDFLARE_TURN_API_TOKEN  — the matching API token
 *
 * Kept free of relative imports so Vercel can bundle it on its own.
 */

const CREDENTIAL_TTL_SEC = 12 * 60 * 60; // 12 hours — longer than any consultation

export interface TurnResult {
  status: number;
  body: { iceServers?: unknown[]; error?: string };
}

export async function getTurnIceServers(
  keyId: string | undefined,
  apiToken: string | undefined
): Promise<TurnResult> {
  if (!keyId || !apiToken) {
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
    process.env.CLOUDFLARE_TURN_API_TOKEN
  );
  res.setHeader('Cache-Control', 'no-store');
  return res.status(result.status).json(result.body);
}
