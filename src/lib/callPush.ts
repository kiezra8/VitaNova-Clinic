import { registerPlugin } from '@capacitor/core';
import { supabase } from './supabase';
import { isNativeApp } from './native';

/**
 * Incoming calls when the app is closed (Android app only), like WhatsApp.
 * The phone gets a push from wonahealth.com, rings, and shows a full-screen call screen.
 */
export interface AnsweredCall {
  sessionId?: string;
  clinicianId?: string;
  callerName?: string;
  callType?: 'video' | 'audio' | string;
}

interface CallPushPlugin {
  requestPermission(): Promise<{ granted: boolean; fullScreen: boolean }>;
  openFullScreenSettings(): Promise<void>;
  getToken(): Promise<{ token: string | null }>;
  takePendingAnswer(): Promise<{ call: AnsweredCall | null }>;
  stopRinging(opts: { sessionId?: string }): Promise<void>;
  setOverLockScreen(opts: { on: boolean }): Promise<void>;
  addListener(event: 'answer', fn: (call: AnsweredCall) => void): Promise<{ remove: () => void }>;
  addListener(event: 'token', fn: (e: { token: string }) => void): Promise<{ remove: () => void }>;
}

const CallPush = registerPlugin<CallPushPlugin>('CallPush');
const TOKEN_KEY = 'wona_push_token';

const saveToken = async (token: string, clinicianId: string) => {
  const { error } = await supabase.rpc('wh_save_push_token', {
    p_token: token,
    p_clinician_id: clinicianId,
    p_platform: 'android'
  });
  if (!error) localStorage.setItem(TOKEN_KEY, token);
  else console.warn('[WonaHealth] could not save call push address', error.message);
};

/** Ask once for notifications and tell WonaHealth where to ring this doctor. */
export async function enableCallPush(clinicianId: string): Promise<{ fullScreen: boolean } | null> {
  if (!isNativeApp) return null;
  try {
    const perm = await CallPush.requestPermission();
    const { token } = await CallPush.getToken();
    if (token) await saveToken(token, clinicianId);
    CallPush.addListener('token', (e) => saveToken(e.token, clinicianId));
    return { fullScreen: perm.fullScreen };
  } catch (e) {
    console.warn('[WonaHealth] call push not available', e);
    return null;
  }
}

/** Signed out: stop ringing this phone. */
export async function disableCallPush() {
  if (!isNativeApp) return;
  const token = localStorage.getItem(TOKEN_KEY);
  if (!token) return;
  localStorage.removeItem(TOKEN_KEY);
  try {
    await supabase.rpc('wh_forget_push_token', { p_token: token });
  } catch {
    /* offline: the address expires by itself */
  }
}

export const openFullScreenSettings = () => (isNativeApp ? CallPush.openFullScreenSettings() : Promise.resolve());

/** Answer tapped on the call notification / call screen (now or while the app was closed). */
export function onCallAnswered(fn: (call: AnsweredCall) => void): () => void {
  if (!isNativeApp) return () => {};
  let handle: { remove: () => void } | undefined;
  let stopped = false;
  CallPush.takePendingAnswer()
    .then(({ call }) => call && !stopped && fn(call))
    .catch(() => {});
  CallPush.addListener('answer', (call) => {
    CallPush.takePendingAnswer().catch(() => {});
    fn(call);
  }).then((h) => (stopped ? h.remove() : (handle = h)));
  return () => {
    stopped = true;
    handle?.remove();
  };
}

export const stopNativeRinging = (sessionId?: string) => {
  if (isNativeApp) CallPush.stopRinging({ sessionId }).catch(() => {});
};

export const setCallOverLockScreen = (on: boolean) => {
  if (isNativeApp) CallPush.setOverLockScreen({ on }).catch(() => {});
};
