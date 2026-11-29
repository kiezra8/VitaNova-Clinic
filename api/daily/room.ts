/**
 * VitaNova Clinic — Daily.co room + token issuer.
 *
 * Used in two places:
 *  - Deployed on Vercel as the serverless function POST /api/daily/room
 *  - Imported by server/index.ts for local development (`npm run dev`)
 *
 * Kept free of relative imports so Vercel can bundle it on its own.
 * DAILY_API_KEY must be set in the environment (Vercel → Settings → Environment Variables).
 */

const DAILY_API = 'https://api.daily.co/v1';
const ROOM_TTL_SEC = 2 * 60 * 60; // rooms expire 2 hours after creation

export interface DailyRoomRequest {
  appointmentId?: string;
  roomName?: string;
  isDoctor?: boolean;
  userName?: string;
}

export interface DailyRoomResult {
  status: number;
  body: Record<string, unknown>;
}

export async function createDailyRoom(
  apiKey: string | undefined,
  input: DailyRoomRequest
): Promise<DailyRoomResult> {
  if (!apiKey) {
    return {
      status: 500,
      body: { error: 'DAILY_API_KEY is not configured on the server.' }
    };
  }

  const { appointmentId, roomName: requestedName, isDoctor, userName } = input || {};

  // Daily room names allow only A-Z a-z 0-9 - _  (max 128 chars)
  const rawId = String(appointmentId || requestedName || `call-${Date.now()}`)
    .toLowerCase()
    .replace(/[^a-z0-9_-]/g, '-')
    .slice(0, 100);
  const roomName = rawId.startsWith('vitanova-') ? rawId : `vitanova-${rawId}`;

  const headers = {
    Authorization: `Bearer ${apiKey}`,
    'Content-Type': 'application/json'
  };

  try {
    let roomData: any = null;
    const nowSec = Math.floor(Date.now() / 1000);

    // 1. Reuse the room if the other party already created it (and it hasn't expired)
    const checkRes = await fetch(`${DAILY_API}/rooms/${roomName}`, { headers });
    if (checkRes.ok) {
      const existing: any = await checkRes.json();
      const exp = existing?.config?.exp;
      if (!exp || exp > nowSec + 60) roomData = existing;
    }

    // 2. Otherwise create it
    if (!roomData) {
      const createRes = await fetch(`${DAILY_API}/rooms`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          name: roomName,
          // Private: only holders of a meeting token issued below can join.
          privacy: 'private',
          properties: {
            exp: nowSec + ROOM_TTL_SEC,
            max_participants: 4,
            enable_chat: true,
            enable_screenshare: true,
            enable_prejoin_ui: false,
            eject_at_room_exp: true
          }
        })
      });

      if (createRes.ok) {
        roomData = await createRes.json();
      } else {
        const errJson: any = await createRes.json().catch(() => ({}));
        // Race: both parties tried to create the same room at once
        if (String(errJson?.info || '').includes('already exists')) {
          const retryGet = await fetch(`${DAILY_API}/rooms/${roomName}`, { headers });
          if (retryGet.ok) roomData = await retryGet.json();
        }
        if (!roomData) {
          return {
            status: createRes.status,
            body: { error: errJson?.info || errJson?.error || 'Failed to create Daily room' }
          };
        }
      }
    }

    // 3. Issue a meeting token (required to enter a private room)
    const tokenRes = await fetch(`${DAILY_API}/meeting-tokens`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        properties: {
          room_name: roomData.name,
          user_name: userName || (isDoctor ? 'Doctor' : 'Patient'),
          is_owner: Boolean(isDoctor),
          exp: roomData.config?.exp || nowSec + ROOM_TTL_SEC
        }
      })
    });

    if (!tokenRes.ok) {
      const errJson: any = await tokenRes.json().catch(() => ({}));
      return {
        status: 502,
        body: { error: errJson?.info || 'Could not issue a video access token. Please retry.' }
      };
    }
    const { token } = (await tokenRes.json()) as { token: string };

    return {
      status: 200,
      body: {
        roomUrl: roomData.url,
        roomName: roomData.name,
        token,
        expiresAt: roomData.config?.exp
      }
    };
  } catch (err: any) {
    console.error('[VitaNova Daily] Error:', err);
    return { status: 500, body: { error: err?.message || 'Daily room creation failed' } };
  }
}

// Vercel serverless entry point: POST /api/daily/room
export default async function handler(req: any, res: any) {
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ error: 'Method not allowed' });
  }
  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch { body = {}; }
  }
  const result = await createDailyRoom(process.env.DAILY_API_KEY, body || {});
  return res.status(result.status).json(result.body);
}
