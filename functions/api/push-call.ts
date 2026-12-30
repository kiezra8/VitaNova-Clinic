/**
 * WonaHealth: ring a doctor's phone even when the app is closed (like WhatsApp).
 *
 * POST /api/push-call  { id: "<call_signals row id>" }
 *
 * The app calls this right after it sends INCOMING_CALL (ring), or HANGUP / DECLINE / ANSWERED
 * (stop ringing). The row is looked up in Supabase, so only real, recent calls are pushed, and
 * the phones to ring come from the push_tokens table (supabase/migrations/20261230_call_push.sql).
 *
 * Needs one secret, set in Cloudflare → Workers & Pages → vitanova-clinic → Settings → Variables and Secrets:
 *   FCM_SERVICE_ACCOUNT — the whole Firebase service-account JSON file (Firebase console → Project
 *                         settings → Service accounts → Generate new private key). Type: Secret.
 */

interface Env {
  FCM_SERVICE_ACCOUNT?: string;
}

// Public app keys (the same ones the website uses)
const SUPABASE_URL = 'https://skthogttabcvfvhqujra.supabase.co';
const SUPABASE_ANON_KEY =
  'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNrdGhvZ3R0YWJjdmZ2aHF1anJhIiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTE5NjM1MzIsImV4cCI6MjEwNzUzOTUzMn0.EP3YFzoBVY7bumfTJpDgzwu7RwdWuqJU-0ekDop21pM';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type'
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...CORS }
  });

export const onRequestOptions = (): Response => new Response(null, { status: 204, headers: CORS });

interface Target {
  token: string;
  signal_type: string;
  caller_name: string | null;
  call_type: string | null;
  session_id: string | null;
  clinician_id: string;
}

interface ServiceAccount {
  client_email: string;
  private_key: string;
  project_id: string;
}

const b64url = (data: ArrayBuffer | string) => {
  const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : new Uint8Array(data);
  let bin = '';
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};

/** Google access token for sending pushes, reused for ~50 minutes */
let tokenCache: { token: string; until: number } | null = null;

async function googleAccessToken(sa: ServiceAccount): Promise<string> {
  if (tokenCache && Date.now() < tokenCache.until) return tokenCache.token;
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64url(
    JSON.stringify({
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600
    })
  );
  const pem = sa.private_key.replace(/-----[^-]+-----/g, '').replace(/\s+/g, '');
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8', der, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, new TextEncoder().encode(`${header}.${claims}`));
  const res = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${header}.${claims}.${b64url(sig)}`
    })
  });
  const data: any = await res.json();
  if (!res.ok || !data.access_token) throw new Error(`Google token: HTTP ${res.status}`);
  tokenCache = { token: data.access_token, until: Date.now() + 50 * 60 * 1000 };
  return data.access_token;
}

export async function onRequestPost(context: { request: Request; env: Env }): Promise<Response> {
  let id = '';
  try {
    id = String(((await context.request.json()) as any)?.id || '');
  } catch {
    /* bad body */
  }
  if (!id || id.length > 64) return json({ error: 'id needed' }, 400);

  const raw = context.env.FCM_SERVICE_ACCOUNT?.trim();
  if (!raw) return json({ sent: 0, note: 'Call push is not set up yet (FCM_SERVICE_ACCOUNT).' });
  let sa: ServiceAccount;
  try {
    sa = JSON.parse(raw);
  } catch {
    return json({ error: 'FCM_SERVICE_ACCOUNT is not valid JSON' }, 500);
  }

  // Which phones to ring (only for a real call from the last 90 seconds)
  const rpc = await fetch(`${SUPABASE_URL}/rest/v1/rpc/wh_call_push_targets`, {
    method: 'POST',
    headers: {
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify({ p_signal_id: id })
  });
  // 200 on purpose: Cloudflare hides the reason behind its own page for 5xx answers
  if (!rpc.ok) return json({ sent: 0, error: `lookup failed (HTTP ${rpc.status}); run supabase/migrations/20261230_call_push.sql` });
  const targets = (await rpc.json()) as Target[];
  if (!targets.length) return json({ sent: 0 });

  const access = await googleAccessToken(sa);
  const results = await Promise.allSettled(
    targets.map(async (t) => {
      const ring = t.signal_type === 'INCOMING_CALL';
      const res = await fetch(`https://fcm.googleapis.com/v1/projects/${sa.project_id}/messages:send`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${access}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: {
            token: t.token,
            // Data only, high priority: wakes the phone and lets the app ring like a phone call
            data: {
              type: ring ? 'call' : 'cancel',
              reason: t.signal_type,
              sessionId: t.session_id || '',
              clinicianId: t.clinician_id,
              callerName: t.caller_name || '',
              callType: t.call_type || 'video'
            },
            android: { priority: 'HIGH', ttl: ring ? '60s' : '120s' }
          }
        })
      });
      if (!res.ok) throw new Error(`FCM HTTP ${res.status}`);
    })
  );
  const sent = results.filter((r) => r.status === 'fulfilled').length;
  return json({ sent, failed: results.length - sent });
}
