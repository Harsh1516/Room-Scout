import { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { haptic } from '../utils/haptics';

const ToastContext = createContext(null);

// Global event bus listener for non-hook usage (e.g. standalone helpers)
const toastListeners = new Set();

export const toast = {
  success: (msg) => notify(msg, 'success'),
  error: (msg, group) => notify(msg, 'error', group),
  info: (msg) => notify(msg, 'info'),
  warn: (msg) => notify(msg, 'warn'),
  warning: (msg) => notify(msg, 'warn'),
};

function notify(message, type = 'info', group) {
  const cleanMessage = String(message?.message ?? message ?? '').trim();
  if (!cleanMessage) return;

  if (type === 'success') {
    haptic.success();
  } else if (type === 'error') {
    haptic.error();
  } else {
    haptic.tap();
  }
  toastListeners.forEach((listener) => listener({ id: Date.now() + Math.random(), message: cleanMessage, type, group }));
}

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const toastContainerRef = useRef(null);

  const addToast = useCallback(({ id, message, type, group }) => {
    const now = Date.now();
    setToasts((prev) => {
      // Deduplicate identical message within recent 1200ms window
      const isDuplicate = !group && prev.some(
        (t) => t.message === message && (t.timestamp ? now - t.timestamp < 1200 : true)
      );
      if (isDuplicate) return prev;

      // Keep at most 2 active toasts to keep center neat and uncrowded
      const retained = group ? prev.filter((item) => item.group !== group) : prev;
      const next = [...retained, { id, message, type, group, timestamp: now }].slice(-2);
      return next;
    });

    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, Math.min(12000, Math.max(3200, message.split(/\s+/).length * 350)));
  }, []);

  const removeToast = (id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  useEffect(() => {
    toastListeners.add(addToast);
    return () => {
      toastListeners.delete(addToast);
    };
  }, [addToast]);

  useEffect(() => {
    const el = toastContainerRef.current;
    if (!el || typeof el.showPopover !== 'function') return;

    if (toasts.length > 0) {
      try {
        if (el.matches(':popover-open')) {
          el.hidePopover();
        }
        el.showPopover();
      } catch {
        // Ignore if popover cannot be shown in current DOM state
      }
      return undefined;
    }

    const timer = setTimeout(() => {
      try {
        if (el.matches(':popover-open')) {
          el.hidePopover();
        }
      } catch {
        // Ignore if already hidden or detached
      }
    }, 250);

    return () => clearTimeout(timer);
  }, [toasts]);

  return (
    <ToastContext.Provider value={{ showToast: (msg, type) => notify(msg, type) }}>
      {children}

      {/* Top-center notifications with room for multiline messages */}
      <div
        ref={toastContainerRef}
        popover="manual"
        className="fixed !inset-auto !top-4 sm:!top-6 !left-1/2 !-translate-x-1/2 !m-0 !p-0 !bg-transparent !border-0 overflow-visible z-[99999] pointer-events-none flex flex-col items-center gap-1.5 w-max max-w-[90vw]"
      >
        <AnimatePresence>
          {toasts.map((t) => (
            <motion.div
              key={t.group || t.id}
              initial={{ opacity: 0, y: -16, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -12, scale: 0.95 }}
              transition={{ type: 'spring', stiffness: 500, damping: 32 }}
              className="pointer-events-auto inline-flex items-center justify-center min-h-11 px-4 py-3 rounded-xl bg-[#0f1115]/95 backdrop-blur-md text-white border border-white/15 shadow-[0_4px_16px_rgba(0,0,0,0.45)] text-[13px] sm:text-sm font-medium cursor-pointer max-w-[90vw] sm:max-w-md"
              onClick={() => removeToast(t.id)}
            >
              {t.type === 'error' && (
                <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-rose-500 mr-2 shrink-0 shadow-[0_0_6px_rgba(244,63,94,0.8)]" />
              )}
              {t.type === 'success' && (
                <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-emerald-400 mr-2 shrink-0 shadow-[0_0_6px_rgba(52,211,153,0.8)]" />
              )}
              {t.type === 'warn' && (
                <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-amber-400 mr-2 shrink-0 shadow-[0_0_6px_rgba(251,191,36,0.8)]" />
              )}
              {t.type === 'info' && (
                <span className="w-1.5 h-1.5 sm:w-2 sm:h-2 rounded-full bg-sky-400 mr-2 shrink-0 shadow-[0_0_6px_rgba(56,189,248,0.8)]" />
              )}
              <span className="min-w-0 text-zinc-100 text-left leading-5 whitespace-pre-wrap [overflow-wrap:anywhere]">
                {t.message}
              </span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context;
}
