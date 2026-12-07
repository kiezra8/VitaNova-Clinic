import React, { useEffect, useRef, useState, useCallback } from 'react';
import { HealthcareWorker } from '../../types';
import {
  sendCallSignal,
  subscribeToCallSignals,
  updateCallLogBySession
} from '../../lib/supabase';
import {
  startRingbackTone,
  stopRingbackTone,
  playHangupTone,
  playConnectedTone
} from '../../lib/callSounds';
import { PeerCall, PeerCallStatus, RemoteMediaState } from '../../lib/peerCall';
import {
  PhoneOff,
  Mic,
  MicOff,
  Video as VideoIcon,
  VideoOff,
  SwitchCamera,
  Volume2,
  Volume1,
  ShieldCheck,
  AlertCircle
} from 'lucide-react';

interface VideoCallModalProps {
  clinician: HealthcareWorker;
  callType: 'video' | 'audio';
  userRole?: 'doctor' | 'patient';
  /** true for the person who placed the call (hears ringback, times out on no answer) */
  isCaller?: boolean;
  memberName: string;
  callerName?: string;
  sessionId?: string;
  onEnd: () => void;
}

type UiStatus = PeerCallStatus | 'declined' | 'noanswer';

const NO_ANSWER_MS = 60_000;
const JOIN_TIMEOUT_MS = 30_000;
const CONNECT_TIMEOUT_MS = 40_000;
const CALL_LOST_MS = 30_000;

const fmt = (s: number) =>
  `${Math.floor(s / 60).toString().padStart(2, '0')}:${(s % 60).toString().padStart(2, '0')}`;

const initials = (name: string) =>
  name
    .replace(/^dr\.?\s+/i, '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase())
    .join('') || '?';

/** Attaches a MediaStream to a <video>/<audio> element and reports autoplay blocks. */
function useAttachStream(
  ref: React.RefObject<HTMLMediaElement | null>,
  stream: MediaStream | null,
  onBlocked?: () => void
) {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (el.srcObject !== stream) el.srcObject = stream;
    if (stream) {
      el.play().catch((e) => {
        if (e?.name === 'NotAllowedError') onBlocked?.();
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref, stream]);
}

/**
 * Loudspeaker / earpiece. Phones that expose both outputs to the browser get a real switch
 * (setSinkId); everywhere else "speaker on" plays the call louder through a limiter.
 */
async function routeAudioOutput(el: HTMLMediaElement, speaker: boolean): Promise<boolean> {
  const anyEl = el as any;
  if (typeof anyEl.setSinkId !== 'function' || !navigator.mediaDevices?.enumerateDevices) return false;
  try {
    const outs = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audiooutput');
    const speakerDev = outs.find((d) => /speaker/i.test(d.label));
    const earDev = outs.find((d) => /earpiece|receiver|handset/i.test(d.label));
    if (!speakerDev || !earDev) return false;
    await anyEl.setSinkId((speaker ? speakerDev : earDev).deviceId);
    return true;
  } catch {
    return false;
  }
}

type Booster = { ctx: AudioContext; src: MediaStreamAudioSourceNode };

export const VideoCallModal: React.FC<VideoCallModalProps> = ({
  clinician,
  callType,
  userRole = 'patient',
  isCaller = false,
  memberName,
  callerName,
  sessionId: propSessionId,
  onEnd
}) => {
  const [sessionId] = useState(
    () =>
      propSessionId ||
      `vitanova_call_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`
  );

  const [status, setStatus] = useState<UiStatus>('starting');
  const [errorText, setErrorText] = useState<string | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [remoteMedia, setRemoteMedia] = useState<RemoteMediaState>({ audio: true, video: callType === 'video' });
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(callType === 'video');
  const [facing, setFacing] = useState<'user' | 'environment'>('user');
  const [swapped, setSwapped] = useState(false);
  const [needsTap, setNeedsTap] = useState(false);
  const [controlsVisible, setControlsVisible] = useState(true);
  const [durationSec, setDurationSec] = useState(0);
  const [speakerOn, setSpeakerOn] = useState(callType === 'video');
  const boosterRef = useRef<Booster | null>(null);

  const engineRef = useRef<PeerCall | null>(null);
  const endedRef = useRef(false);
  const everConnectedRef = useRef(false);
  const connectedAtRef = useRef<number | null>(null);
  const onEndRef = useRef(onEnd);
  onEndRef.current = onEnd;

  const bigVideoRef = useRef<HTMLVideoElement>(null);
  const smallVideoRef = useRef<HTMLVideoElement>(null);
  const remoteAudioRef = useRef<HTMLAudioElement>(null);

  const remoteName = userRole === 'doctor' ? callerName || 'Patient' : clinician.name;
  const remoteAvatar = userRole === 'doctor' ? undefined : clinician.avatar;
  const isVideo = callType === 'video';

  // ── Ending ───────────────────────────────────────────────────────────────

  // Latest props for use inside stable callbacks (so a prop change never restarts the call)
  const propsRef = useRef({ userRole, memberName, clinicianId: clinician.id, callType });
  propsRef.current = { userRole, memberName, clinicianId: clinician.id, callType };

  const diagSentRef = useRef(false);
  /** Saves a short, IP-free connection summary to Supabase for troubleshooting. */
  const reportDiagnostics = useCallback(
    (outcome: string, detail?: string) => {
      const engine = engineRef.current;
      if (!engine || diagSentRef.current) return;
      diagSentRef.current = true;
      const p = propsRef.current;
      sendCallSignal({
        signalType: 'CALL_DIAG',
        fromRole: p.userRole,
        callerName: p.memberName,
        targetClinicianId: p.clinicianId,
        callType: p.callType,
        sessionId,
        payload: { outcome, detail, ...engine.getDiagnostics() }
      }).catch(() => {});
    },
    [sessionId]
  );

  /** Close the call screen. `notifyOther` sends HANGUP through the app signal table too. */
  const finish = useCallback(
    (finalStatus: UiStatus, notifyOther: boolean, delayMs: number) => {
      if (endedRef.current) return;
      endedRef.current = true;
      stopRingbackTone();
      playHangupTone();
      setStatus(finalStatus);
      reportDiagnostics(finalStatus);
      engineRef.current?.hangup();

      const p = propsRef.current;
      if (notifyOther) {
        sendCallSignal({
          signalType: 'HANGUP',
          fromRole: p.userRole,
          callerName: p.memberName,
          targetClinicianId: p.clinicianId,
          callType: p.callType,
          sessionId
        }).catch(() => {});
      }
      updateCallLogBySession(sessionId, {
        status: everConnectedRef.current ? 'ended' : finalStatus === 'declined' ? 'declined' : 'missed',
        endedAt: new Date().toISOString(),
        durationSec: connectedAtRef.current ? Math.round((Date.now() - connectedAtRef.current) / 1000) : 0
      }).catch(() => {});

      setTimeout(() => onEndRef.current(), delayMs);
    },
    [sessionId, reportDiagnostics]
  );

  const handleHangupClick = () => finish('ended', true, 400);

  // ── Start the call engine ────────────────────────────────────────────────

  useEffect(() => {
    const engine = new PeerCall({
      sessionId,
      callType,
      onStatus: (s, detail) => {
        if (engineRef.current !== engine) return;
        if (s === 'failed') {
          reportDiagnostics('media-error', detail);
          setErrorText(detail || 'The call could not be started.');
          stopRingbackTone();
        }
        if (s === 'connected' && !everConnectedRef.current) {
          everConnectedRef.current = true;
          stopRingbackTone();
          playConnectedTone();
          connectedAtRef.current = Date.now();
          updateCallLogBySession(sessionId, { status: 'answered', answeredAt: new Date().toISOString() }).catch(() => {});
        }
        if (s === 'ended') return; // handled by finish()
        setStatus(s);
      },
      onLocalStream: (st) => {
        if (engineRef.current === engine) setLocalStream(st);
      },
      onRemoteStream: (st) => {
        // New object each time so React re-attaches it to the media elements
        if (engineRef.current === engine) setRemoteStream(new MediaStream(st.getTracks()));
      },
      onRemoteMedia: (m) => {
        if (engineRef.current === engine) setRemoteMedia(m);
      },
      onRemoteHangup: () => {
        if (engineRef.current === engine) finish('ended', false, 1200);
      }
    });
    engineRef.current = engine;
    engine.start();

    return () => {
      if (engineRef.current === engine) engineRef.current = null;
      engine.hangup();
      stopRingbackTone();
    };
  }, [sessionId, callType, finish]);

  // Ringback for the caller while the other phone rings
  useEffect(() => {
    if (isCaller && status === 'waiting') {
      startRingbackTone();
      return () => stopRingbackTone();
    }
  }, [isCaller, status]);

  // No answer / couldn't join timeouts
  useEffect(() => {
    if (status !== 'waiting') return;
    const t = setTimeout(
      () => {
        if (isCaller) finish('noanswer', true, 2000);
        else {
          setErrorText('Could not reach the other person. They may have hung up or lost their connection.');
          setStatus('failed');
        }
      },
      isCaller ? NO_ANSWER_MS : JOIN_TIMEOUT_MS
    );
    return () => clearTimeout(t);
  }, [status, isCaller, finish]);

  // Give up if the devices found each other but the media link never forms (blocked network),
  // or if an established call stays disconnected for too long.
  useEffect(() => {
    const stuck = status === 'connecting' || status === 'reconnecting';
    if (!stuck) return;
    const t = setTimeout(
      () => {
        const msg = everConnectedRef.current
          ? 'The connection was lost. Check your internet and call again.'
          : "Couldn't connect the call. One of the networks is blocking direct calls. Try switching between Wi-Fi and mobile data, then call again.";
        reportDiagnostics('connect-timeout', msg);
        engineRef.current?.hangup();
        stopRingbackTone();
        setErrorText(msg);
        setStatus('failed');
      },
      everConnectedRef.current ? CALL_LOST_MS : CONNECT_TIMEOUT_MS
    );
    return () => clearTimeout(t);
  }, [status, reportDiagnostics]);

  // Doctor declined, or other side hung up via the app signal table (backup to the call channel)
  useEffect(() => {
    const unsub = subscribeToCallSignals(clinician.id, (sig) => {
      if (sig.sessionId !== sessionId) return;
      if (sig.signalType === 'DECLINE') finish('declined', false, 2000);
      else if (sig.signalType === 'HANGUP' && sig.fromRole !== userRole) finish('ended', false, 1200);
    });
    return () => unsub();
  }, [clinician.id, sessionId, userRole, finish]);

  // Call timer
  useEffect(() => {
    if (status !== 'connected') return;
    const t = setInterval(() => setDurationSec((d) => d + 1), 1000);
    return () => clearInterval(t);
  }, [status]);

  // Auto-hide controls during a connected video call (tap the screen to show)
  useEffect(() => {
    if (!isVideo || status !== 'connected' || !controlsVisible) return;
    const t = setTimeout(() => setControlsVisible(false), 5000);
    return () => clearTimeout(t);
  }, [isVideo, status, controlsVisible]);

  // ── Media elements ───────────────────────────────────────────────────────

  const remoteHasVideo =
    isVideo && remoteMedia.video && !!remoteStream && remoteStream.getVideoTracks().length > 0;
  const bigStream = swapped ? localStream : remoteStream;
  const smallStream = swapped ? remoteStream : localStream;
  const isConnectedLike = status === 'connected' || status === 'reconnecting';

  // Before the other person joins, show your own camera full-screen (like WhatsApp)
  const showLocalFull = isVideo && !isConnectedLike;

  useAttachStream(bigVideoRef, showLocalFull ? localStream : bigStream, () => setNeedsTap(true));
  useAttachStream(smallVideoRef, showLocalFull ? null : smallStream);
  // The other person's voice always plays through one <audio> element (videos stay muted),
  // so the loudspeaker switch has a single place to act on.
  useAttachStream(remoteAudioRef, remoteStream, () => setNeedsTap(true));

  // ── Loudspeaker ──────────────────────────────────────────────────────────

  const stopBooster = () => {
    const b = boosterRef.current;
    boosterRef.current = null;
    if (b) {
      try { b.src.disconnect(); } catch { /* already gone */ }
      b.ctx.close().catch(() => {});
    }
  };

  useEffect(() => {
    const el = remoteAudioRef.current;
    if (!el || !remoteStream || remoteStream.getAudioTracks().length === 0) return;
    let cancelled = false;
    (async () => {
      if (await routeAudioOutput(el, speakerOn)) {
        if (cancelled) return;
        stopBooster();
        el.muted = false;
        return;
      }
      if (cancelled) return;
      stopBooster();
      if (!speakerOn) {
        el.muted = false;
        return;
      }
      try {
        const Ctx = window.AudioContext || (window as any).webkitAudioContext;
        const ctx: AudioContext = new Ctx();
        const src = ctx.createMediaStreamSource(remoteStream);
        const gain = ctx.createGain();
        gain.gain.value = 2.2;
        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = -6;
        limiter.knee.value = 6;
        limiter.ratio.value = 12;
        src.connect(gain).connect(limiter).connect(ctx.destination);
        await ctx.resume().catch(() => {});
        if (cancelled || ctx.state !== 'running') {
          ctx.close().catch(() => {});
          el.muted = false;
          return;
        }
        boosterRef.current = { ctx, src };
        el.muted = true; // the louder copy plays instead
      } catch {
        el.muted = false;
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [speakerOn, remoteStream]);

  useEffect(() => () => stopBooster(), []);

  const unlockAudio = () => {
    setNeedsTap(false);
    bigVideoRef.current?.play().catch(() => {});
    remoteAudioRef.current?.play().catch(() => {});
    boosterRef.current?.ctx.resume().catch(() => {});
  };

  // ── Controls ─────────────────────────────────────────────────────────────

  const toggleMic = () => {
    const next = !micOn;
    engineRef.current?.setMicEnabled(next);
    setMicOn(next);
  };

  const toggleCam = () => {
    const next = !camOn;
    engineRef.current?.setCameraEnabled(next);
    setCamOn(next);
  };

  const flipCamera = async () => {
    const st = await engineRef.current?.switchCamera();
    if (st) {
      setLocalStream(new MediaStream(st.getTracks()));
      setFacing(engineRef.current!.cameraFacing);
    }
  };

  // ── Labels ───────────────────────────────────────────────────────────────

  const statusLabel = (() => {
    switch (status) {
      case 'starting':
        return isVideo ? 'Starting camera…' : 'Starting microphone…';
      case 'waiting':
        return isCaller ? 'Ringing…' : 'Connecting…';
      case 'connecting':
        return 'Connecting…';
      case 'connected':
        return fmt(durationSec);
      case 'reconnecting':
        return 'Reconnecting…';
      case 'declined':
        return 'Call declined';
      case 'noanswer':
        return 'No answer';
      case 'ended':
        return 'Call ended';
      case 'failed':
        return 'Call failed';
    }
  })();

  // ── Error screen ─────────────────────────────────────────────────────────

  if (status === 'failed') {
    return (
      <div className="fixed inset-0 z-[10002] bg-slate-950 flex items-center justify-center p-6 text-center">
        <div className="max-w-sm w-full">
          <div className="w-16 h-16 rounded-full bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400 mx-auto mb-5">
            <AlertCircle className="w-8 h-8" />
          </div>
          <h3 className="text-lg font-bold text-white mb-2">Call couldn't start</h3>
          <p className="text-sm text-slate-300 leading-relaxed mb-8">{errorText}</p>
          <button
            onClick={() => finish('ended', true, 0)}
            className="w-full py-3 rounded-2xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-sm"
          >
            Close
          </button>
        </div>
      </div>
    );
  }

  // ── Avatar block (voice calls, or when the remote camera is off) ─────────

  const avatarBlock = (
    <div className="flex flex-col items-center text-center px-6">
      <div className="relative mb-5">
        {status === 'waiting' && (
          <span className="absolute inset-0 rounded-full bg-teal-400/25 animate-ping" />
        )}
        {remoteAvatar ? (
          <img
            src={remoteAvatar}
            alt=""
            className="relative w-28 h-28 rounded-full object-cover border-4 border-white/10 shadow-2xl"
          />
        ) : (
          <div className="relative w-28 h-28 rounded-full bg-gradient-to-br from-teal-500 to-emerald-600 flex items-center justify-center text-3xl font-black text-white border-4 border-white/10 shadow-2xl">
            {initials(remoteName)}
          </div>
        )}
      </div>
      <h2 className="text-2xl font-bold text-white mb-1.5">{remoteName}</h2>
      <p className="text-sm text-slate-300">
        {isVideo && isConnectedLike && !remoteMedia.video ? 'Camera off' : statusLabel}
      </p>
    </div>
  );

  const ctrlBtn = (active: boolean) =>
    `w-14 h-14 rounded-full flex items-center justify-center transition-all active:scale-90 backdrop-blur-md ${
      active ? 'bg-white/15 text-white hover:bg-white/25' : 'bg-white text-slate-900'
    }`;

  return (
    <div
      className="fixed inset-0 z-[10002] bg-black overflow-hidden select-none"
      onClick={() => setControlsVisible(true)}
    >
      {/* The other person's voice (voice and video calls) */}
      <audio ref={remoteAudioRef} autoPlay playsInline />

      {/* ── Main area ── */}
      {isVideo ? (
        <>
          <video
            ref={bigVideoRef}
            autoPlay
            playsInline
            muted
            className={`absolute inset-0 w-full h-full object-cover bg-black ${
              (showLocalFull || swapped) && facing === 'user' ? '-scale-x-100' : ''
            } ${
              showLocalFull
                ? camOn && localStream ? 'opacity-100' : 'opacity-0'
                : swapped
                ? camOn ? 'opacity-100' : 'opacity-0'
                : remoteHasVideo ? 'opacity-100' : 'opacity-0'
            }`}
          />
          {/* Avatar when there's nothing to show in the big area */}
          {(showLocalFull ? !camOn || !localStream : swapped ? !camOn : !remoteHasVideo) && (
            <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-b from-slate-900 to-black">
              {avatarBlock}
            </div>
          )}
          {/* Darken top for readable text */}
          <div className="absolute inset-x-0 top-0 h-40 bg-gradient-to-b from-black/70 to-transparent pointer-events-none" />
          <div className="absolute inset-x-0 bottom-0 h-48 bg-gradient-to-t from-black/80 to-transparent pointer-events-none" />
        </>
      ) : (
        <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-b from-teal-900 via-slate-900 to-black">
          {avatarBlock}
        </div>
      )}

      {/* ── Top bar: name + status (video) ── */}
      {isVideo && (
        <div
          className={`absolute top-0 inset-x-0 pt-[max(env(safe-area-inset-top),1rem)] px-5 text-center transition-opacity duration-300 ${
            controlsVisible || !isConnectedLike ? 'opacity-100' : 'opacity-0'
          }`}
        >
          <div className="flex items-center justify-center gap-1.5 text-[11px] text-white/70 mb-1">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>End-to-end encrypted</span>
          </div>
          <h2 className="text-lg font-bold text-white drop-shadow">{remoteName}</h2>
          <p className="text-sm text-white/85 drop-shadow">{statusLabel}</p>
        </div>
      )}

      {/* ── Small self-view (picture-in-picture) — tap to swap ── */}
      {isVideo && isConnectedLike && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            setSwapped((v) => !v);
          }}
          className="absolute right-4 top-[max(calc(env(safe-area-inset-top)+5.5rem),6.5rem)] w-28 h-40 sm:w-36 sm:h-52 rounded-2xl overflow-hidden border-2 border-white/20 shadow-2xl bg-slate-800 z-10"
          title="Tap to swap"
        >
          <video
            ref={smallVideoRef}
            autoPlay
            playsInline
            muted
            className={`w-full h-full object-cover ${!swapped && facing === 'user' ? '-scale-x-100' : ''} ${
              (swapped ? remoteHasVideo : camOn) ? 'opacity-100' : 'opacity-0'
            }`}
          />
          {!(swapped ? remoteHasVideo : camOn) && (
            <div className="absolute inset-0 flex items-center justify-center text-white/70">
              <VideoOff className="w-6 h-6" />
            </div>
          )}
        </button>
      )}

      {/* Reconnecting banner */}
      {status === 'reconnecting' && (
        <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 px-4 py-2 rounded-full bg-black/60 text-white text-sm font-semibold z-20">
          Reconnecting…
        </div>
      )}

      {/* Browser blocked autoplay with sound */}
      {needsTap && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            unlockAudio();
          }}
          className="absolute top-1/2 left-1/2 -translate-x-1/2 translate-y-10 px-5 py-3 rounded-full bg-teal-500 text-slate-950 font-bold text-sm flex items-center gap-2 z-30 shadow-xl"
        >
          <Volume2 className="w-4 h-4" />
          Tap to hear the call
        </button>
      )}

      {/* ── Bottom controls ── */}
      <div
        onClick={(e) => e.stopPropagation()}
        className={`absolute bottom-0 inset-x-0 pb-[max(env(safe-area-inset-bottom),1.75rem)] pt-4 flex items-center justify-center gap-3 sm:gap-5 z-20 transition-all duration-300 ${
          controlsVisible || !isConnectedLike || !isVideo ? 'opacity-100 translate-y-0' : 'opacity-0 translate-y-6 pointer-events-none'
        }`}
      >
        {isVideo && (
          <button onClick={flipCamera} className={ctrlBtn(true)} title="Switch camera">
            <SwitchCamera className="w-6 h-6" />
          </button>
        )}
        {isVideo && (
          <button onClick={toggleCam} className={ctrlBtn(camOn)} title={camOn ? 'Turn camera off' : 'Turn camera on'}>
            {camOn ? <VideoIcon className="w-6 h-6" /> : <VideoOff className="w-6 h-6" />}
          </button>
        )}
        <button
          onClick={() => setSpeakerOn((v) => !v)}
          className={ctrlBtn(!speakerOn)}
          title={speakerOn ? 'Loudspeaker on' : 'Loudspeaker off'}
          aria-pressed={speakerOn}
        >
          {speakerOn ? <Volume2 className="w-6 h-6" /> : <Volume1 className="w-6 h-6" />}
        </button>
        <button onClick={toggleMic} className={ctrlBtn(micOn)} title={micOn ? 'Mute' : 'Unmute'}>
          {micOn ? <Mic className="w-6 h-6" /> : <MicOff className="w-6 h-6" />}
        </button>
        <button
          onClick={handleHangupClick}
          className="w-16 h-16 rounded-full bg-rose-600 hover:bg-rose-500 active:scale-90 flex items-center justify-center shadow-lg shadow-rose-600/40 transition-all"
          title="End call"
        >
          <PhoneOff className="w-7 h-7 text-white" />
        </button>
      </div>
    </div>
  );
};
