import { useEffect, useState } from 'react';

const TOTAL_SECONDS = 10;
const RING_RADIUS = 46;
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS;

/**
 * Centered circular countdown overlay shown only while the backend is waking from sleep.
 * Displays the live 10 -> 0 countdown in exact sync with api.js's wake-up monitor.
 */
export function ServerWakeTimerOverlay() {
  const [wakeState, setWakeState] = useState({ active: false, secondsLeft: TOTAL_SECONDS });

  useEffect(() => {
    const handleWakeState = (event) => {
      const detail = event?.detail || {};
      setWakeState({
        active: Boolean(detail.active),
        secondsLeft:
          typeof detail.secondsLeft === 'number'
            ? Math.max(0, Math.min(TOTAL_SECONDS, detail.secondsLeft))
            : TOTAL_SECONDS,
      });
    };

    window.addEventListener('stayin:wake_state', handleWakeState);
    return () => window.removeEventListener('stayin:wake_state', handleWakeState);
  }, []);

  if (!wakeState.active) return null;

  const progress = Math.max(0, Math.min(1, wakeState.secondsLeft / TOTAL_SECONDS));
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
            className="transition-[stroke-dashoffset] duration-700 ease-linear"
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
