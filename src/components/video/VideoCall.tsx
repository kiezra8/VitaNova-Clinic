import React, { useEffect, useRef, useState, useCallback } from 'react';
import DailyIframe, { DailyCall } from '@daily-co/daily-js';
import {
  PhoneOff,
  Mic,
  MicOff,
  Video as VideoIcon,
  VideoOff,
  ShieldCheck,
  Loader2,
  WifiOff
} from 'lucide-react';

export interface VideoCallProps {
  roomUrl: string;
  token?: string;
  userName?: string;
  title?: string;
  subtitle?: string;
  callType?: 'video' | 'audio';
  onLeave?: () => void;
  onError?: (err: Error) => void;
}

type CallState = 'loading' | 'joining' | 'connected' | 'error' | 'ended';

// Resolves once the most recently torn-down Daily instance is fully destroyed.
let pendingDestroy: Promise<void> = Promise.resolve();

export const VideoCall: React.FC<VideoCallProps> = ({
  roomUrl,
  token,
  userName = 'Participant',
  title = 'VitaNova Consultation',
  subtitle = 'Encrypted Video Line',
  callType = 'video',
  onLeave,
  onError
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const callFrameRef = useRef<DailyCall | null>(null);
  const hasDestroyedRef = useRef(false);

  const onLeaveRef = useRef(onLeave);
  onLeaveRef.current = onLeave;
  const onErrorRef = useRef(onError);
  onErrorRef.current = onError;

  const [callState, setCallState] = useState<CallState>('loading');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isAudioMuted, setIsAudioMuted] = useState(false);
  const [isVideoMuted, setIsVideoMuted] = useState(callType === 'audio');
  const [durationSec, setDurationSec] = useState(0);

  const fmt = (s: number) =>
    `${Math.floor(s / 60).toString().padStart(2, '0')}:${(s % 60).toString().padStart(2, '0')}`;

  const [joinAttempt, setJoinAttempt] = useState(0);

  const handleEnd = useCallback(() => {
    if (hasDestroyedRef.current) return;
    hasDestroyedRef.current = true;
    setCallState('ended');
    // Leave right away so camera/mic are released; the unmount cleanup destroys the frame.
    callFrameRef.current?.leave().catch(() => {});
    setTimeout(() => onLeaveRef.current?.(), 200);
  }, []);

  // Build & join the Daily call frame
  useEffect(() => {
    if (!roomUrl) return;

    let disposed = false;
    let frame: DailyCall | null = null;

    const fail = (msg: string) => {
      if (disposed) return;
      setErrorMessage(msg);
      setCallState('error');
      onErrorRef.current?.(new Error(msg));
    };

    const start = async () => {
      // Daily permits only one call instance per page and destroy() is async, so wait
      // for any previous instance (previous call, retry, StrictMode remount) to be gone.
      await pendingDestroy;
      const stray = DailyIframe.getCallInstance();
      if (stray) await stray.destroy().catch(() => {});
      if (disposed || !containerRef.current) return;

      containerRef.current.innerHTML = '';
      setCallState('loading');
      setErrorMessage(null);

      try {
        frame = DailyIframe.createFrame(containerRef.current, {
          iframeStyle: {
            position: 'absolute',
            top: '0',
            left: '0',
            width: '100%',
            height: '100%',
            border: 'none',
            backgroundColor: '#020617'
          },
          showLeaveButton: false, // We provide our own End Call button
          showFullscreenButton: true,
          theme: {
            colors: {
              accent: '#0d9488',
              accentText: '#ffffff',
              background: '#090d16',
              baseText: '#f8fafc',
              mainAreaBg: '#020617',
              mainAreaBgAccent: '#0f172a'
            }
          }
        });
      } catch (initErr: any) {
        console.error('[Daily] createFrame error:', initErr);
        fail(initErr?.message || 'Failed to initialize video frame');
        return;
      }

      const f = frame;
      callFrameRef.current = f;

      f.on('loading', () => { if (!disposed) setCallState('loading'); });
      f.on('joining-meeting', () => { if (!disposed) setCallState('joining'); });
      f.on('joined-meeting', () => { if (!disposed) setCallState('connected'); });
      f.on('left-meeting', () => { if (!disposed) handleEnd(); });

      // Keep our mic/camera buttons in sync if the user toggles inside Daily's own UI
      f.on('participant-updated', (e) => {
        if (disposed || !e?.participant?.local) return;
        setIsAudioMuted(!e.participant.audio);
        setIsVideoMuted(!e.participant.video);
      });

      f.on('error', (e: any) => {
        console.error('[Daily] frame error event:', e);
        fail(e?.errorMsg || e?.message || 'Video connection failed. Check your network and camera permissions.');
      });

      try {
        await f.join({
          url: roomUrl,
          ...(token ? { token } : {}),
          userName,
          startAudioOff: false,
          // Voice calls never turn the camera on (and never prompt for it)
          ...(callType === 'audio' ? { startVideoOff: true, videoSource: false } : { startVideoOff: false })
        });
      } catch (err: any) {
        console.error('[Daily] join() rejected:', err);
        fail(
          err?.message ||
            err?.errorMsg ||
            'Could not connect to call room. Ensure camera/microphone access is allowed.'
        );
      }
    };

    start();

    return () => {
      disposed = true;
      if (frame) {
        const f = frame;
        if (callFrameRef.current === f) callFrameRef.current = null;
        pendingDestroy = f.destroy().catch(() => {});
      }
    };
  }, [roomUrl, token, userName, callType, handleEnd, joinAttempt]);

  // Call duration timer
  useEffect(() => {
    if (callState !== 'connected') return;
    const t = setInterval(() => setDurationSec((d) => d + 1), 1000);
    return () => clearInterval(t);
  }, [callState]);

  // Toggle audio
  const toggleAudio = () => {
    const frame = callFrameRef.current;
    if (!frame) return;
    const next = !isAudioMuted;
    try { frame.setLocalAudio(!next); } catch (_) {}
    setIsAudioMuted(next);
  };

  // Toggle video
  const toggleVideo = () => {
    const frame = callFrameRef.current;
    if (!frame) return;
    const next = !isVideoMuted;
    try { frame.setLocalVideo(!next); } catch (_) {}
    setIsVideoMuted(next);
  };

  // ── Render ────────────────────────────────────────────────────────────────

  return (
    <div className="fixed inset-0 z-[10002] bg-slate-950 flex flex-col overflow-hidden select-none animate-in fade-in duration-200">
      {/* ── TOP HEADER ── */}
      <div className="h-14 bg-slate-900/95 backdrop-blur-md px-4 flex items-center justify-between shrink-0 border-b border-white/10 z-30">
        <div className="flex items-center space-x-2.5 min-w-0">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          <div className="flex flex-col min-w-0">
            <span className="text-xs sm:text-sm font-bold text-white truncate">{title}</span>
            <span className="text-[10px] text-slate-400 flex items-center space-x-1.5">
              <span>{subtitle}</span>
              <span>•</span>
              <span
                className={
                  callState === 'connected'
                    ? 'text-emerald-400 font-bold'
                    : 'text-amber-400 animate-pulse'
                }
              >
                {callState === 'connected'
                  ? fmt(durationSec)
                  : callState === 'joining'
                  ? 'Joining...'
                  : callState === 'error'
                  ? 'Connection failed'
                  : 'Connecting...'}
              </span>
            </span>
          </div>
        </div>

        {/* Controls */}
        <div className="flex items-center space-x-2">
          {callState === 'connected' && (
            <>
              <button
                onClick={toggleAudio}
                className={`p-2 rounded-xl transition-all ${
                  isAudioMuted
                    ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                    : 'bg-slate-800 text-slate-300 hover:text-white'
                }`}
                title={isAudioMuted ? 'Unmute mic' : 'Mute mic'}
              >
                {isAudioMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>

              {callType === 'video' && (
                <button
                  onClick={toggleVideo}
                  className={`p-2 rounded-xl transition-all ${
                    isVideoMuted
                      ? 'bg-rose-500/20 text-rose-400 border border-rose-500/30'
                      : 'bg-slate-800 text-slate-300 hover:text-white'
                  }`}
                  title={isVideoMuted ? 'Turn camera on' : 'Turn camera off'}
                >
                  {isVideoMuted ? (
                    <VideoOff className="w-4 h-4" />
                  ) : (
                    <VideoIcon className="w-4 h-4" />
                  )}
                </button>
              )}
            </>
          )}

          <button
            onClick={handleEnd}
            className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 active:scale-95 text-white font-bold text-xs flex items-center space-x-1.5 shadow-md shadow-rose-600/30 transition-all"
          >
            <PhoneOff className="w-3.5 h-3.5" />
            <span>End Call</span>
          </button>
        </div>
      </div>

      {/* ── DAILY EMBED ── */}
      <div className="relative flex-1 w-full bg-slate-950 min-h-0 overflow-hidden">
        {/* The Daily.co iframe mounts here */}
        <div ref={containerRef} className="absolute inset-0 w-full h-full bg-slate-950" />

        {/* Loading / Joining overlay */}
        {(callState === 'loading' || callState === 'joining') && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-slate-950/95 p-6 text-center pointer-events-none">
            <div className="relative w-16 h-16 mb-4 flex items-center justify-center">
              <span className="absolute inset-0 rounded-full bg-teal-500/20 animate-ping" />
              <div className="w-12 h-12 rounded-full bg-slate-900 border border-teal-500/40 flex items-center justify-center shadow-xl">
                <Loader2 className="w-6 h-6 text-teal-400 animate-spin" />
              </div>
            </div>
            <h4 className="text-sm font-bold text-white mb-1">
              {callState === 'joining' ? 'Joining consultation room...' : 'Preparing secure room...'}
            </h4>
            <p className="text-xs text-slate-400 max-w-xs">
              Private encrypted line via Daily.co
            </p>
          </div>
        )}

        {/* Error overlay */}
        {callState === 'error' && (
          <div className="absolute inset-0 z-40 bg-slate-950 flex flex-col items-center justify-center p-6 text-center">
            <div className="w-14 h-14 rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400 mb-4">
              <WifiOff className="w-7 h-7" />
            </div>
            <h4 className="text-sm font-bold text-rose-300 mb-2">Connection Failed</h4>
            <p className="text-xs text-slate-400 max-w-xs mb-6 leading-relaxed">
              {errorMessage || 'Unable to connect to the video room. Check your network and allow camera / microphone access.'}
            </p>
            <div className="flex items-center space-x-3">
              <button
                onClick={() => {
                  setErrorMessage(null);
                  setCallState('loading');
                  setJoinAttempt((n) => n + 1);
                }}
                className="px-5 py-2 rounded-xl bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold transition-all"
              >
                Retry
              </button>
              <button
                onClick={handleEnd}
                className="px-5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold transition-all"
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
