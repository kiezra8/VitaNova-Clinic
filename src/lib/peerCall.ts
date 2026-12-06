/**
 * VitaNova Clinic — our own 1:1 video / voice calling engine.
 *
 * Media (camera + microphone) flows directly between the two devices using the
 * browser's built-in WebRTC. Supabase Realtime Broadcast is used only to pass the
 * small "how do I reach you" messages (offer / answer / network candidates).
 * No third-party video service and no API keys are involved.
 *
 * Both sides join the same channel (`vn-call-<sessionId>`). They introduce
 * themselves with `hello`; the side with the smaller random id makes the offer,
 * so it doesn't matter who joins first, and a refreshed page simply reconnects.
 */
import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from './supabase';

export type PeerCallStatus =
  | 'starting'      // asking for camera / mic
  | 'waiting'       // waiting for the other person to pick up / join
  | 'connecting'    // other person is here, linking up
  | 'connected'
  | 'reconnecting'  // network blip — trying to recover
  | 'ended'
  | 'failed';

export interface RemoteMediaState {
  audio: boolean;
  video: boolean;
}

export interface PeerCallOptions {
  sessionId: string;
  callType: 'video' | 'audio';
  onStatus: (status: PeerCallStatus, detail?: string) => void;
  onLocalStream: (stream: MediaStream) => void;
  onRemoteStream: (stream: MediaStream) => void;
  onRemoteMedia?: (state: RemoteMediaState) => void;
  onRemoteHangup?: () => void;
}

type Signal =
  | { type: 'hello'; from: string }
  | { type: 'offer'; from: string; sdp: RTCSessionDescriptionInit }
  | { type: 'answer'; from: string; sdp: RTCSessionDescriptionInit }
  | { type: 'ice'; from: string; candidate: RTCIceCandidateInit }
  | { type: 'media'; from: string; audio: boolean; video: boolean }
  | { type: 'restart'; from: string }
  | { type: 'bye'; from: string };

/** STUN finds each device's public address. TURN relays media when a network blocks
 *  direct device-to-device connections (common on mobile data).
 *  By default credentials come from our /api/turn endpoint (own coturn server or Cloudflare). Or set:
 *   - VITE_TURN_CREDENTIALS_URL: an endpoint returning an array of ICE servers
 *     (e.g. Metered: https://<app>.metered.live/api/v1/turn/credentials?apiKey=<key>)
 *   - or VITE_TURN_URL / VITE_TURN_USERNAME / VITE_TURN_CREDENTIAL for a fixed server. */
const BASE_ICE: RTCIceServer[] = [
  { urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] },
  { urls: 'stun:stun.cloudflare.com:3478' }
];

let iceCache: { servers: RTCIceServer[]; at: number } | null = null;

export async function loadIceServers(): Promise<RTCIceServer[]> {
  if (iceCache && Date.now() - iceCache.at < 10 * 60_000) return iceCache.servers;
  const env = import.meta.env;

  // 1. Relay passes from our own /api/turn endpoint (own coturn server, or Cloudflare)
  const fetched: RTCIceServer[] = [];
  const credUrl = String(env.VITE_TURN_CREDENTIALS_URL || '/api/turn').trim();
  if (credUrl) {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 5000);
      const res = await fetch(credUrl, { signal: ctrl.signal, cache: 'no-store' });
      clearTimeout(timer);
      if (res.ok) {
        const data = await res.json();
        const list = Array.isArray(data) ? data : data?.iceServers;
        if (Array.isArray(list)) fetched.push(...list);
      }
    } catch (e) {
      console.warn('[PeerCall] could not load TURN credentials', e);
    }
  }

  // 2. Optional fixed TURN server from build-time env
  const turnUrls = String(env.VITE_TURN_URL || '')
    .split(',')
    .map((u: string) => u.trim())
    .filter(Boolean);
  const fixed: RTCIceServer[] = turnUrls.length
    ? [{ urls: turnUrls, username: env.VITE_TURN_USERNAME, credential: env.VITE_TURN_CREDENTIAL }]
    : [];

  // With our own relay configured, use only our servers (no public STUN).
  // Otherwise fall back to free public STUN so direct calls still work.
  const servers = fetched.length ? [...fetched, ...fixed] : [...BASE_ICE, ...fixed];
  iceCache = { servers, at: Date.now() };
  return servers;
}

export function describeMediaError(err: any, callType: 'video' | 'audio'): string {
  const name = err?.name || '';
  const device = callType === 'video' ? 'camera and microphone' : 'microphone';
  if (name === 'NotAllowedError' || name === 'SecurityError') {
    return `Please allow ${device} access. Tap the lock icon next to the website address, allow ${device}, then try again.`;
  }
  if (name === 'NotFoundError' || name === 'OverconstrainedError') {
    return `No ${device} was found on this device.`;
  }
  if (name === 'NotReadableError') {
    return `Your ${device} is being used by another app. Close it and try again.`;
  }
  if (!window.isSecureContext) {
    return 'Calls only work over a secure (https) connection.';
  }
  return err?.message || `Could not start your ${device}.`;
}

export class PeerCall {
  private opts: PeerCallOptions;
  private myId = Math.random().toString(36).slice(2) + Date.now().toString(36);
  private peerId: string | null = null;
  private channel: RealtimeChannel | null = null;
  private pc: RTCPeerConnection | null = null;
  private localStream: MediaStream | null = null;
  private remoteStream: MediaStream | null = null;
  private pendingIce: RTCIceCandidateInit[] = [];
  private lastRemoteOffer: string | null = null;
  private helloTimer: ReturnType<typeof setInterval> | null = null;
  private offerTimer: ReturnType<typeof setTimeout> | null = null;
  private recoverTimer: ReturnType<typeof setTimeout> | null = null;
  private facingMode: 'user' | 'environment' = 'user';
  private status: PeerCallStatus = 'starting';
  private localTypes = new Set<string>();
  private remoteTypes = new Set<string>();
  private iceRestarts = 0;
  private everConnected = false;
  private lastIceState = 'new';
  private iceServers: RTCIceServer[] = BASE_ICE;
  private closed = false;

  constructor(opts: PeerCallOptions) {
    this.opts = opts;
  }

  private get isOfferer() {
    return !!this.peerId && this.myId < this.peerId;
  }

  private setStatus(s: PeerCallStatus, detail?: string) {
    if (this.closed && s !== 'ended' && s !== 'failed') return;
    this.status = s;
    this.opts.onStatus(s, detail);
  }

  // ── Lifecycle ────────────────────────────────────────────────────────────

  async start() {
    this.setStatus('starting');
    // Fetch relay details while the camera starts, instead of after
    const icePromise = loadIceServers();
    try {
      this.localStream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        video:
          this.opts.callType === 'video'
            ? { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } }
            : false
      });
    } catch (err) {
      this.setStatus('failed', describeMediaError(err, this.opts.callType));
      return;
    }
    if (this.closed) {
      this.stopLocal();
      return;
    }
    this.opts.onLocalStream(this.localStream);
    this.iceServers = await icePromise;
    if (this.closed) return;
    this.setStatus('waiting');

    const channel = supabase.channel(`vn-call-${this.opts.sessionId}`, {
      config: { broadcast: { self: false, ack: false } }
    });
    this.channel = channel;
    channel.on('broadcast', { event: 'sig' }, ({ payload }) => {
      this.handleSignal(payload as Signal).catch((e) => console.warn('[PeerCall] signal error', e));
    });
    channel.subscribe((state) => {
      if (state === 'SUBSCRIBED') {
        this.send({ type: 'hello', from: this.myId });
        // Keep saying hello until the other person shows up (covers lost messages)
        this.helloTimer = setInterval(() => {
          if (!this.peerId) this.send({ type: 'hello', from: this.myId });
        }, 2500);
      } else if (state === 'CHANNEL_ERROR' || state === 'TIMED_OUT') {
        console.warn('[PeerCall] signaling channel', state);
      }
    });
  }

  hangup() {
    if (this.closed) return;
    this.send({ type: 'bye', from: this.myId });
    // Give the 'bye' a moment to leave before tearing down the channel
    setTimeout(() => this.cleanup(), 150);
    this.closed = true;
    this.setStatus('ended');
    this.stopLocal();
    this.pc?.close();
  }

  private cleanup() {
    this.closed = true;
    if (this.helloTimer) clearInterval(this.helloTimer);
    if (this.offerTimer) clearTimeout(this.offerTimer);
    if (this.recoverTimer) clearTimeout(this.recoverTimer);
    this.helloTimer = this.offerTimer = this.recoverTimer = null;
    try { this.pc?.close(); } catch (_) {}
    this.pc = null;
    this.stopLocal();
    if (this.channel) {
      supabase.removeChannel(this.channel);
      this.channel = null;
    }
  }

  private stopLocal() {
    this.localStream?.getTracks().forEach((t) => t.stop());
  }

  // ── Controls ─────────────────────────────────────────────────────────────

  setMicEnabled(on: boolean) {
    this.localStream?.getAudioTracks().forEach((t) => (t.enabled = on));
    this.announceMedia();
  }

  setCameraEnabled(on: boolean) {
    this.localStream?.getVideoTracks().forEach((t) => (t.enabled = on));
    this.announceMedia();
  }

  /** Flip between front and back camera (phones). */
  async switchCamera(): Promise<MediaStream | null> {
    if (!this.localStream || this.opts.callType !== 'video') return null;
    const next = this.facingMode === 'user' ? 'environment' : 'user';
    const oldTrack = this.localStream.getVideoTracks()[0];
    let newStream: MediaStream;
    try {
      newStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { exact: next } } });
    } catch {
      try {
        newStream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: next } });
      } catch {
        return null; // device has only one camera
      }
    }
    const newTrack = newStream.getVideoTracks()[0];
    newTrack.enabled = oldTrack ? oldTrack.enabled : true;
    const sender = this.pc?.getSenders().find((s) => s.track?.kind === 'video');
    if (sender) await sender.replaceTrack(newTrack);
    if (oldTrack) {
      this.localStream.removeTrack(oldTrack);
      oldTrack.stop();
    }
    this.localStream.addTrack(newTrack);
    this.facingMode = next;
    return this.localStream;
  }

  get cameraFacing() {
    return this.facingMode;
  }

  private announceMedia() {
    const a = this.localStream?.getAudioTracks()[0];
    const v = this.localStream?.getVideoTracks()[0];
    this.send({ type: 'media', from: this.myId, audio: a ? a.enabled : false, video: v ? v.enabled : false });
  }

  // ── Signaling ────────────────────────────────────────────────────────────

  private send(msg: Signal) {
    this.channel?.send({ type: 'broadcast', event: 'sig', payload: msg }).catch(() => {});
  }

  private async handleSignal(msg: Signal) {
    if (this.closed || !msg || msg.from === this.myId) return;

    if (msg.type === 'hello') {
      if (this.peerId === msg.from) return;
      // New peer (or the same person after refreshing their page): start fresh
      const wasKnown = !!this.peerId;
      this.peerId = msg.from;
      this.resetPeerConnection();
      this.send({ type: 'hello', from: this.myId });
      this.setStatus(wasKnown ? 'reconnecting' : 'connecting');
      if (this.isOfferer) await this.makeOffer();
      return;
    }

    // Ignore anything not from our current peer (e.g. stale tabs)
    if (msg.from !== this.peerId) {
      if (msg.type === 'offer' && !this.peerId) {
        // Their hello got lost but their offer arrived — adopt them
        this.peerId = msg.from;
        this.resetPeerConnection();
      } else {
        return;
      }
    }

    switch (msg.type) {
      case 'offer': {
        const pc = this.ensurePc();
        if (this.lastRemoteOffer === msg.sdp.sdp && pc.localDescription?.type === 'answer') {
          // Duplicate (resent) offer — just resend our answer
          this.send({ type: 'answer', from: this.myId, sdp: pc.localDescription.toJSON() });
          return;
        }
        this.lastRemoteOffer = msg.sdp.sdp || null;
        await pc.setRemoteDescription(msg.sdp);
        await this.flushIce();
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        this.send({ type: 'answer', from: this.myId, sdp: pc.localDescription!.toJSON() });
        this.announceMedia();
        break;
      }
      case 'answer': {
        const pc = this.pc;
        if (!pc || pc.signalingState !== 'have-local-offer') return;
        if (this.offerTimer) clearTimeout(this.offerTimer);
        await pc.setRemoteDescription(msg.sdp);
        await this.flushIce();
        this.announceMedia();
        break;
      }
      case 'ice': {
        const typ = / typ (\w+)/.exec(msg.candidate?.candidate || '')?.[1];
        if (typ) this.remoteTypes.add(typ);
        if (this.pc?.remoteDescription) {
          await this.pc.addIceCandidate(msg.candidate).catch(() => {});
        } else {
          this.pendingIce.push(msg.candidate);
        }
        break;
      }
      case 'restart':
        if (this.isOfferer) await this.makeOffer(true);
        break;
      case 'media':
        this.opts.onRemoteMedia?.({ audio: msg.audio, video: msg.video });
        break;
      case 'bye':
        this.closed = true;
        this.setStatus('ended');
        this.cleanup();
        this.opts.onRemoteHangup?.();
        break;
    }
  }

  private async flushIce() {
    const pc = this.pc;
    if (!pc) return;
    const queued = this.pendingIce;
    this.pendingIce = [];
    for (const c of queued) await pc.addIceCandidate(c).catch(() => {});
  }

  private async makeOffer(iceRestart = false) {
    const pc = this.ensurePc();
    if (iceRestart) this.iceRestarts++;
    if (pc.signalingState !== 'stable' && !iceRestart) return;
    const offer = await pc.createOffer({ iceRestart });
    await pc.setLocalDescription(offer);
    const sendOffer = () => {
      if (this.closed || !pc.localDescription) return;
      this.send({ type: 'offer', from: this.myId, sdp: pc.localDescription.toJSON() });
    };
    sendOffer();
    // Resend if no answer arrives (message lost on a flaky network)
    if (this.offerTimer) clearTimeout(this.offerTimer);
    const resend = (attempt: number) => {
      this.offerTimer = setTimeout(() => {
        if (pc.signalingState === 'have-local-offer' && attempt < 6) {
          sendOffer();
          resend(attempt + 1);
        }
      }, 3000);
    };
    resend(0);
  }

  // ── Peer connection ──────────────────────────────────────────────────────

  private resetPeerConnection() {
    if (this.pc) {
      try { this.pc.close(); } catch (_) {}
    }
    this.pc = null;
    this.pendingIce = [];
    this.lastRemoteOffer = null;
    this.ensurePc();
  }

  private ensurePc(): RTCPeerConnection {
    if (this.pc) return this.pc;
    const pc = new RTCPeerConnection({ iceServers: this.iceServers });
    this.pc = pc;

    this.localStream?.getTracks().forEach((t) => pc.addTrack(t, this.localStream!));

    this.remoteStream = new MediaStream();
    const remote = this.remoteStream;
    this.opts.onRemoteStream(remote);
    pc.ontrack = (e) => {
      if (!remote.getTracks().includes(e.track)) remote.addTrack(e.track);
      // Re-emit so the UI re-attaches the (now non-empty) stream
      this.opts.onRemoteStream(remote);
    };

    pc.onicecandidate = (e) => {
      if (e.candidate) {
        if (e.candidate.type) this.localTypes.add(e.candidate.type);
        this.send({ type: 'ice', from: this.myId, candidate: e.candidate.toJSON() });
      }
    };

    pc.onconnectionstatechange = () => {
      if (this.pc !== pc || this.closed) return;
      const st = pc.connectionState;
      this.lastIceState = st;
      if (st === 'connected') {
        this.everConnected = true;
        if (this.recoverTimer) clearTimeout(this.recoverTimer);
        this.setStatus('connected');
      } else if (st === 'disconnected') {
        this.setStatus('reconnecting');
        // Give the network a few seconds to come back, then force a new route
        if (this.recoverTimer) clearTimeout(this.recoverTimer);
        this.recoverTimer = setTimeout(() => {
          if (this.pc === pc && pc.connectionState !== 'connected' && this.isOfferer) {
            this.makeOffer(true).catch(() => {});
          }
        }, 4000);
      } else if (st === 'failed') {
        this.setStatus('reconnecting');
        if (this.isOfferer) {
          this.makeOffer(true).catch(() => {});
        } else {
          // Ask the offerer to find a new route
          this.send({ type: 'restart', from: this.myId });
        }
      }
    };

    return pc;
  }

  /** Summary for troubleshooting (no IP addresses). */
  getDiagnostics() {
    return {
      everConnected: this.everConnected,
      peerJoined: !!this.peerId,
      lastState: this.lastIceState,
      localCandidateTypes: [...this.localTypes],
      remoteCandidateTypes: [...this.remoteTypes],
      iceRestarts: this.iceRestarts,
      turnConfigured: this.iceServers.some((s) => String(s.urls).includes('turn')),
      userAgent: navigator.userAgent,
      connectionType: (navigator as any).connection?.effectiveType || null
    };
  }

  get currentStatus() {
    return this.status;
  }
}
