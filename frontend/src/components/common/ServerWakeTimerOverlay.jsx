import { useEffect, useRef, useState } from 'react';

const TOTAL_SECONDS = 10;
const RING_RADIUS = 46;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

/**
 * Centered circular countdown overlay shown only while the backend is waking from sleep.
 * Displays a live 10 -> 0 countdown with a continuous 60fps decrementing clock border.
 */
export function ServerWakeTimerOverlay() {
  const [wakeState, setWakeState] = useState({ active: false, secondsLeft: TOTAL_SECONDS });
  const [smoothProgress, setSmoothProgress] = useState(1);
  const startTimeRef = useRef(null);

  useEffect(() => {
    const handleWakeState = (event) => {
      const detail = event?.detail || {};
      const nextActive = Boolean(detail.active);
      const nextSeconds =
        typeof detail.secondsLeft === 'number'
          ? Math.max(0, Math.min(TOTAL_SECONDS, detail.secondsLeft))
          : TOTAL_SECONDS;

      if (nextActive) {
        const expectedStart = performance.now() - (TOTAL_SECONDS - nextSeconds) * 1000;
        if (startTimeRef.current === null || nextSeconds === TOTAL_SECONDS) {
          startTimeRef.current = expectedStart;
        }
      } else {
        startTimeRef.current = null;
      }

      setWakeState({ active: nextActive, secondsLeft: nextSeconds });
    };

    window.addEventListener('stayin:wake_state', handleWakeState);
    return () => window.removeEventListener('stayin:wake_state', handleWakeState);
  }, []);

  useEffect(() => {
    if (!wakeState.active) {
      setSmoothProgress(1);
      return;
    }

    if (startTimeRef.current === null) {
      startTimeRef.current = performance.now() - (TOTAL_SECONDS - wakeState.secondsLeft) * 1000;
    }

    let rafId = null;
    const tick = (now) => {
      const elapsedSec = (now - startTimeRef.current) / 1000;
      const nextProgress = Math.max(0, Math.min(1, 1 - elapsedSec / TOTAL_SECONDS));
      setSmoothProgress(nextProgress);
      if (nextProgress > 0) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      if (rafId !== null) cancelAnimationFrame(rafId);
    };
  }, [wakeState.active]);

  if (!wakeState.active) return null;

  const progress = wakeState.secondsLeft <= 0 ? 0 : smoothProgress;
  const strokeDashoffset = RING_CIRCUMFERENCE * (1 - progress);

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label={`Waking up server, retrying in ${wakeState.secondsLeft} seconds`}
      className="fixed inset-0 z-[9998] flex flex-col items-center justify-center bg-black/20 backdrop-blur-[4px] px-4 select-none"
    >
      <div className="relative w-32 h-32 sm:w-36 sm:h-36 rounded-full bg-white/95 shadow-[0_24px_60px_-12px_rgba(0,0,0,0.28)] border border-slate-200/90 flex flex-col items-center justify-center">
        <svg
          className="absolute inset-0 w-full h-full -rotate-90"
          viewBox="0 0 112 112"
          aria-hidden="true"
        >
          <circle
            cx="56"
            cy="56"
            r={RING_RADIUS}
            fill="none"
            stroke="#E2E8F0"
            strokeWidth="5"
          />
          <circle
            cx="56"
            cy="56"
            r={RING_RADIUS}
            fill="none"
            stroke="#00A6FF"
            strokeWidth="5"
            strokeLinecap="round"
            strokeDasharray={RING_CIRCUMFERENCE}
            strokeDashoffset={strokeDashoffset}
          />
        </svg>

        <span className="relative text-4xl sm:text-[42px] font-black leading-none tracking-tight text-slate-900 tabular-nums">
          {wakeState.secondsLeft}
        </span>
        <span className="relative mt-1 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500">
          Syncing
        </span>
      </div>

      <p className="mt-3 px-3.5 py-1 rounded-full bg-white/90 border border-slate-200/80 shadow-sm text-xs font-semibold text-slate-700">
        Waking up server…
      </p>
    </div>
  );
}
