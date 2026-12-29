/**
 * VitaNova Clinic — TURN relay passes on Cloudflare Pages.
 *
 * GET /api/turn → { iceServers: RTCIceServer[] }
 *
 * A TURN relay carries a call when a network (often mobile data) blocks a direct
 * phone-to-phone connection. This endpoint hands out relay passes. Every provider
 * that is configured below is included, so if one is full or down the call can
 * still go through another.
 *
 * Free, no card needed:
 *   Metered Realtime key pair (relay logins come in the welcome message, "Auto-inject TURN")
 *     METERED_SK_ID      — sk_id_…     (type: Secret)
 *     METERED_SK_SECRET  — sk_secret_… (type: Secret)
 *   Metered Open Relay (20 GB/month free) — https://www.metered.ca/tools/openrelay/
 *     METERED_DOMAIN   — e.g. vitanova.metered.live
 *     METERED_API_KEY  — the app's API key (type: Secret)
 *   ExpressTURN (1 TB/month free) or any relay with a fixed login — https://expressturn.com/
 *     TURN_URLS        — comma separated, e.g. turn:free.expressturn.com:3478,turn:free.expressturn.com:3478?transport=tcp
 *     TURN_USERNAME    — (type: Secret)
 *     TURN_CREDENTIAL  — (type: Secret)
 *
 * Optional:
 *   Cloudflare Realtime TURN — CLOUDFLARE_TURN_KEY_ID, CLOUDFLARE_TURN_API_TOKEN
 *   Our own coturn relay (turn-server/README.md) — TURN_HOST, TURN_SECRET
 *
 * Set these in Cloudflare → Workers & Pages → vitanova-clinic → Settings → Variables and Secrets.
 * Twin of api/turn.ts (Vercel) and server/index.ts (local dev).
 */

interface Env {
  METERED_SK_ID?: string;
  METERED_SK_SECRET?: string;
  METERED_DOMAIN?: string;
  METERED_API_KEY?: string;
  TURN_URLS?: string;
  TURN_USERNAME?: string;
  TURN_CREDENTIAL?: string;
  CLOUDFLARE_TURN_KEY_ID?: string;
  CLOUDFLARE_TURN_API_TOKEN?: string;
  TURN_HOST?: string;
  TURN_SECRET?: string;
}

type Ice = { urls: string | string[]; username?: string; credential?: string };

const CREDENTIAL_TTL_SEC = 12 * 60 * 60; // 12 hours — longer than any consultation
const PROVIDER_TIMEOUT_MS = 6000;

// The Android app runs from https://localhost on the phone, so it needs permission to read this
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type'
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...CORS }
  });

export const onRequestOptions = (): Response => new Response(null, { status: 204, headers: CORS });

function toBase64(buf: ArrayBuffer): string {
  let bin = '';
  for (const b of new Uint8Array(buf)) bin += String.fromCharCode(b);
  return btoa(bin);
}

/** Keep only usable entries; browsers block port 53, so drop those addresses */
function clean(list: unknown): Ice[] {
  const arr = Array.isArray(list) ? list : list ? [list] : [];
  const out: Ice[] = [];
  for (const s of arr as any[]) {
    if (!s) continue;
    const urls = (Array.isArray(s.urls) ? s.urls : [s.urls ?? s.url]).filter(
      (u: unknown) => typeof u === 'string' && !/:53(\?|$)/.test(u)
    );
    if (urls.length) out.push({ ...s, urls });
  }
  return out;
}

async function fetchJson(url: string, init?: RequestInit): Promise<any> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), PROVIDER_TIMEOUT_MS);
  try {
    const res = await fetch(url, { ...init, signal: ctrl.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.json();
  } finally {
    clearTimeout(timer);
  }
}

/** Metered: the API key stays here on the server; the app only sees short-lived logins */
async function meteredIceServers(domain: string, apiKey: string): Promise<Ice[]> {
  const host = domain.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  const data = await fetchJson(
    `https://${host}/api/v1/turn/credentials?apiKey=${encodeURIComponent(apiKey)}`
  );
  return clean(data?.iceServers ?? data);
}

/** Metered Realtime: mint a short token, connect once, read the relay logins from "welcome" */
let rmsCache: { at: number; ice: Ice[] } | null = null;
const RMS_CACHE_MS = 60 * 60 * 1000; // logins last ~24h; refresh hourly
const RMS_CACHE_URL = 'https://vitanova-turn-cache.internal/metered-realtime';

async function rmsFetchOnce(skId: string, skSecret: string): Promise<Ice[]> {
  const peer = 'turn-' + Array.from(crypto.getRandomValues(new Uint8Array(6)), (b) => b.toString(16).padStart(2, '0')).join('');
  const { token } = await fetchJson('https://rms.metered.ca/v1/tokens', {
    method: 'POST',
    headers: { Authorization: `Bearer ${skId}:${skSecret}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ peerId: peer, expiresInSec: 120 })
  });
  if (!token) throw new Error('no token');
  const res: any = await fetch(`https://rms.metered.ca/v1?token=${encodeURIComponent(token)}`, {
    headers: { Upgrade: 'websocket' }
  });
  const ws: any = res.webSocket;
  if (!ws) throw new Error(`no websocket (HTTP ${res.status})`);
  // Listen first, then accept — otherwise the welcome message can arrive with nobody listening
  const ice = new Promise<Ice[]>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('welcome timeout')), PROVIDER_TIMEOUT_MS);
    ws.addEventListener('message', (ev: any) => {
      try {
        const raw = typeof ev.data === 'string' ? ev.data : new TextDecoder().decode(ev.data);
        const msg = JSON.parse(raw);
        if (msg?.type !== 'welcome') return;
        clearTimeout(timer);
        resolve(clean(msg.metadata?.iceServers));
      } catch (err) {
        clearTimeout(timer);
        reject(err);
      }
    });
    ws.addEventListener('close', (ev: any) => {
      clearTimeout(timer);
      reject(new Error(`closed before welcome (${ev?.code ?? '?'})`));
    });
    ws.addEventListener('error', () => {
      clearTimeout(timer);
      reject(new Error('websocket error'));
    });
  });
  ws.accept();
  try {
    const list = await ice;
    if (!list.length) throw new Error('welcome had no relay servers');
    return list;
  } finally {
    try { ws.close(1000, 'done'); } catch { /* already closed */ }
  }
}

async function meteredRealtimeIceServers(skId: string, skSecret: string): Promise<Ice[]> {
  if (rmsCache && Date.now() - rmsCache.at < RMS_CACHE_MS) return rmsCache.ice;
  // Shared cache, so every server location reuses the same logins for an hour
  const cache: Cache | undefined = (globalThis as any).caches?.default;
  try {
    const hit = await cache?.match(RMS_CACHE_URL);
    if (hit) {
      const ice = clean(await hit.json());
      if (ice.length) {
        rmsCache = { at: Date.now(), ice };
        return ice;
      }
    }
  } catch { /* cache unavailable */ }

  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const ice = await rmsFetchOnce(skId, skSecret);
      rmsCache = { at: Date.now(), ice };
      try {
        await cache?.put(
          RMS_CACHE_URL,
          new Response(JSON.stringify(ice), { headers: { 'Cache-Control': `max-age=${RMS_CACHE_MS / 1000}` } })
        );
      } catch { /* cache unavailable */ }
      return ice;
    } catch (err) {
      lastErr = err;
    }
  }
  // A recent copy is still better than nothing (logins last ~24h)
  if (rmsCache && Date.now() - rmsCache.at < 20 * 60 * 60 * 1000) return rmsCache.ice;
  throw lastErr;
}

/** ExpressTURN or any relay with a fixed username/password */
function staticIceServers(urls: string, username: string, credential: string): Ice[] {
  const list = urls.split(',').map((u) => u.trim()).filter(Boolean);
  return list.length ? clean([{ urls: list, username, credential }]) : [];
}

async function cloudflareIceServers(keyId: string, apiToken: string): Promise<Ice[]> {
  const data = await fetchJson(
    `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(keyId)}/credentials/generate-ice-servers`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ ttl: CREDENTIAL_TTL_SEC })
    }
  );
  return clean(data?.iceServers);
}

/** Own coturn relay (TURN REST API scheme, "use-auth-secret") */
async function ownRelayIceServers(host: string, secret: string): Promise<Ice[]> {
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
  return [
    {
      urls: [`turn:${host}:3478?transport=udp`, `turn:${host}:3478?transport=tcp`],
      username,
      credential
    }
  ];
}

export async function onRequestGet(context: { env: Env }): Promise<Response> {
  const e = context.env;
  const v = (s?: string) => s?.trim() || '';
  const jobs: { name: string; run: () => Promise<Ice[]> | Ice[] }[] = [];

  if (v(e.CLOUDFLARE_TURN_KEY_ID) && v(e.CLOUDFLARE_TURN_API_TOKEN))
    jobs.push({ name: 'cloudflare', run: () => cloudflareIceServers(v(e.CLOUDFLARE_TURN_KEY_ID), v(e.CLOUDFLARE_TURN_API_TOKEN)) });
  if (v(e.METERED_SK_ID) && v(e.METERED_SK_SECRET))
    jobs.push({ name: 'metered-realtime', run: () => meteredRealtimeIceServers(v(e.METERED_SK_ID), v(e.METERED_SK_SECRET)) });
  if (v(e.METERED_DOMAIN) && v(e.METERED_API_KEY))
    jobs.push({ name: 'metered', run: () => meteredIceServers(v(e.METERED_DOMAIN), v(e.METERED_API_KEY)) });
  if (v(e.TURN_URLS) && v(e.TURN_USERNAME) && v(e.TURN_CREDENTIAL))
    jobs.push({ name: 'static', run: () => staticIceServers(v(e.TURN_URLS), v(e.TURN_USERNAME), v(e.TURN_CREDENTIAL)) });
  // Own relay only as a last resort (the old Contabo one is gone)
  if (!jobs.length && v(e.TURN_HOST) && v(e.TURN_SECRET))
    jobs.push({ name: 'own', run: () => ownRelayIceServers(v(e.TURN_HOST), v(e.TURN_SECRET)) });

  if (!jobs.length) return json({ error: 'TURN relay is not configured.' }, 503);

  const results = await Promise.allSettled(jobs.map((j) => Promise.resolve().then(j.run)));
  const iceServers: Ice[] = [];
  const failed: { provider: string; reason: string }[] = [];
  results.forEach((r, i) => {
    if (r.status === 'fulfilled') iceServers.push(...r.value);
    else {
      const reason = String((r.reason as any)?.message ?? r.reason).slice(0, 160);
      failed.push({ provider: jobs[i].name, reason });
      console.error(`[VitaNova TURN] ${jobs[i].name} failed`, reason);
    }
  });

  if (!iceServers.length) return json({ error: 'No TURN relay is reachable right now.', failed }, 502);
  return json({ iceServers });
}
