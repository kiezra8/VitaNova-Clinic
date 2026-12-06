/**
 * VitaNova Clinic — TURN relay passes on Cloudflare Pages.
 *
 * GET /api/turn → { iceServers: RTCIceServer[] }
 *
 * Cloudflare Pages twin of api/turn.ts (which runs on Vercel). Both sign the same
 * short-lived passes for our own coturn relay (see turn-server/README.md).
 *
 * Settings (Cloudflare → Workers & Pages → vitanova-clinic → Settings → Variables and Secrets):
 *   TURN_HOST    — the relay server's public IP or domain
 *   TURN_SECRET  — the relay's shared secret (type: Secret)
 */

interface Env {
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

export async function onRequestGet(context: { env: Env }): Promise<Response> {
  const host = context.env.TURN_HOST?.trim();
  const secret = context.env.TURN_SECRET?.trim();
  if (!host || !secret) {
    return json({ error: 'TURN relay is not configured.' }, 503);
  }

  // TURN REST API scheme (coturn "use-auth-secret"): username = "<expiry>:<id>",
  // credential = base64(HMAC-SHA1(secret, username)). Unique per pass.
  const expiry = Math.floor(Date.now() / 1000) + CREDENTIAL_TTL_SEC;
  const rand = Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) =>
    b.toString(16).padStart(2, '0')
  ).join('');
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
