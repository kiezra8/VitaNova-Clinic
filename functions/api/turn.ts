/**
 * VitaNova Clinic — TURN relay passes on Cloudflare Pages.
 *
 * GET /api/turn → { iceServers: RTCIceServer[] }
 *
 * A TURN relay carries a call when a network (often mobile data) blocks a direct
 * phone-to-phone connection. This endpoint hands out short-lived relay passes.
 *
 * Option A — Cloudflare Realtime TURN (preferred: nothing to run or maintain, servers
 * close to Uganda, first 1,000 GB a month free). Settings:
 *   CLOUDFLARE_TURN_KEY_ID     — the TURN key's ID   (Cloudflare → Realtime → TURN Server)
 *   CLOUDFLARE_TURN_API_TOKEN  — the TURN key's API token (type: Secret)
 *
 * Option B — our own coturn relay (see turn-server/README.md), used only if A isn't set:
 *   TURN_HOST    — the relay server's public IP or domain
 *   TURN_SECRET  — the relay's shared secret (type: Secret)
 *
 * Set these in Cloudflare → Workers & Pages → vitanova-clinic → Settings → Variables and Secrets.
 * Twin of api/turn.ts (Vercel) and server/index.ts (local dev).
 */

interface Env {
  CLOUDFLARE_TURN_KEY_ID?: string;
  CLOUDFLARE_TURN_API_TOKEN?: string;
  TURN_HOST?: string;
  TURN_SECRET?: string;
}

const CREDENTIAL_TTL_SEC = 12 * 60 * 60; // 12 hours — longer than any consultation

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }
  });

function toBase64(buf: ArrayBuffer): string {
  let bin = '';
  for (const b of new Uint8Array(buf)) bin += String.fromCharCode(b);
  return btoa(bin);
}

/** Option A: ask Cloudflare for a short-lived set of relay servers */
async function cloudflareIceServers(keyId: string, apiToken: string): Promise<Response> {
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
      return json({ error: `Cloudflare TURN error (${res.status})` }, 502);
    }
    const data: any = await res.json();
    const raw = data?.iceServers;
    const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
    // Browsers block port 53; drop those addresses so calls don't waste time on them
    const iceServers = list
      .map((s: any) => {
        const urls = (Array.isArray(s.urls) ? s.urls : [s.urls]).filter(
          (u: unknown) => typeof u === 'string' && !/:53(\?|$)/.test(u)
        );
        return urls.length ? { ...s, urls } : null;
      })
      .filter(Boolean);
    return json({ iceServers });
  } catch (err) {
    console.error('[VitaNova TURN] request failed', err);
    return json({ error: 'Could not reach Cloudflare TURN.' }, 502);
  }
}

/** Option B: sign a pass for our own coturn relay (TURN REST API scheme, "use-auth-secret") */
async function ownRelayIceServers(host: string, secret: string): Promise<Response> {
  const expiry = Math.floor(Date.now() / 1000) + CREDENTIAL_TTL_SEC;
  const rand = Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, '0')).join('');
  const username = `${expiry}:vitanova-${rand}`;
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-1' },
    false,
    ['sign']
  );
  const credential = toBase64(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(username)));
  return json({
    iceServers: [
      { urls: [`stun:${host}:3478`] },
      {
        urls: [`turn:${host}:3478?transport=udp`, `turn:${host}:3478?transport=tcp`],
        username,
        credential
      }
    ]
  });
}

export async function onRequestGet(context: { env: Env }): Promise<Response> {
  const keyId = context.env.CLOUDFLARE_TURN_KEY_ID?.trim();
  const apiToken = context.env.CLOUDFLARE_TURN_API_TOKEN?.trim();
  if (keyId && apiToken) return cloudflareIceServers(keyId, apiToken);

  const host = context.env.TURN_HOST?.trim();
  const secret = context.env.TURN_SECRET?.trim();
  if (host && secret) return ownRelayIceServers(host, secret);

  return json({ error: 'TURN relay is not configured.' }, 503);
}
