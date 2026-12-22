import { useState } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import { managersAPI } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { toast } from '../../context/ToastContext';

function formatInviteDate(rawDate) {
  if (!rawDate) return '—';
  const d = new Date(rawDate);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function ManagerRequestsModal({
  isOpen,
  onClose,
  requests = [],
  loading = false,
  onRequestsChanged,
}) {
  const navigate = useNavigate();
  const { updateUserSession } = useAuth();
  const [busyId, setBusyId] = useState(null);

  const handleAccept = async (reqItem) => {
    if (!reqItem?._id) return;
    setBusyId(reqItem._id);
    try {
      const res = await managersAPI.acceptRequest(reqItem._id);
      if (!res?.success || !res?.token) {
        toast.error(res?.message || 'Failed to accept manager offer.');
        return;
      }
      if (typeof updateUserSession === 'function') {
        updateUserSession({ ...res.host, isManager: true }, res.token);
      }
      if (typeof onRequestsChanged === 'function') {
        onRequestsChanged();
      }
      toast.success('Offer accepted! Opening Manager Dashboard...');
      onClose?.();
      navigate('/host/dashboard');
    } catch (err) {
      toast.error(err?.message || 'Could not accept offer.');
    } finally {
      setBusyId(null);
    }
  };

  const handleDecline = async (reqItem) => {
    if (!reqItem?._id) return;
    setBusyId(reqItem._id);
    try {
      const res = await managersAPI.declineRequest(reqItem._id);
      if (res?.success) {
        toast.info('Offer declined.');
        if (typeof onRequestsChanged === 'function') {
          onRequestsChanged();
        }
      } else {
        toast.error(res?.message || 'Could not decline offer.');
      }
    } catch (err) {
      toast.error(err?.message || 'Could not decline offer.');
    } finally {
      setBusyId(null);
    }
  };

  const handleOpenDashboard = async (reqItem) => {
    if (!reqItem?._id) return;
    setBusyId(reqItem._id);
    try {
      const res = await managersAPI.openDashboard(reqItem._id);
      if (res?.success && res?.token) {
        if (typeof updateUserSession === 'function') {
          updateUserSession({ ...res.host, isManager: true }, res.token);
        }
        onClose?.();
        navigate('/host/dashboard');
      } else {
        toast.error(res?.message || 'Unable to open manager dashboard.');
      }
    } catch (err) {
      toast.error(err?.message || 'Unable to open manager dashboard.');
    } finally {
      setBusyId(null);
    }
  };

  const modalContent = (
    <AnimatePresence>
      {isOpen && (
        <div
          className="fixed inset-0 z-[120] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          data-modal="true"
        >
          {/* Same blur intensity as app centered modals */}
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/45 backdrop-blur-xs"
          />

          <motion.div
            initial={{ opacity: 0, scale: 0.96, y: 10 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: 10 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            onClick={(e) => e.stopPropagation()}
            className="relative z-10 w-full max-w-[390px] rounded-[30px] bg-white border border-slate-200/80 shadow-[0_24px_64px_rgba(15,23,42,0.22)] p-6 space-y-5 text-slate-900"
          >
            <h2 className="text-center text-2xl font-extrabold tracking-tight text-slate-900">
              Manager Requests
            </h2>

            {loading ? (
              <div className="py-8 text-center text-sm font-medium text-slate-400">
                Loading…
              </div>
            ) : requests.length === 0 ? (
              <div className="py-8 text-center text-sm font-medium text-slate-500">
                No pending requests
              </div>
            ) : (
              <div className="space-y-3.5 max-h-[65vh] overflow-y-auto pr-0.5">
                {requests.map((item) => {
                  const isBusy = busyId === item._id;
                  const isPending = item.status === 'PENDING';
                  const displayDate = formatInviteDate(item.invitedAt || item.activatedAt);
                  return (
                    <div
                      key={item._id}
                      className="rounded-2xl border border-slate-200/90 bg-slate-50/75 p-4 sm:p-5 space-y-4"
                    >
                      <div className="divide-y divide-slate-200/70">
                        <div className="pb-3 flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
                              Property
                            </p>
                            <h3 className="text-base sm:text-[17px] font-bold text-slate-900 truncate mt-0.5 leading-tight">
                              {item.propertyName}
                            </h3>
                            {item.propertyLocation && (
                              <p className="text-xs font-medium text-slate-500 truncate mt-0.5">
                                {item.propertyLocation}
                              </p>
                            )}
                          </div>
                          {!isPending && (
                            <span className="shrink-0 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-emerald-100 text-emerald-700">
                              Active
                            </span>
                          )}
                        </div>

                        <div className="py-2.5 flex items-center justify-between gap-3 text-sm">
                          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                            Position
                          </span>
                          <span className="font-semibold text-slate-900">
                            Property Manager
                          </span>
                        </div>

                        <div className="py-2.5 flex items-center justify-between gap-3 text-sm">
                          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                            Invited by
                          </span>
                          <span className="font-semibold text-slate-900 truncate">
                            {item.hostName}
                          </span>
                        </div>

                        <div className="pt-2.5 flex items-center justify-between gap-3 text-sm">
                          <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                            Date
                          </span>
                          <span className="font-semibold text-slate-900">
                            {displayDate}
                          </span>
                        </div>
                      </div>

                      {isPending ? (
                        <div className="grid grid-cols-[1fr_1.45fr] gap-2.5 pt-0.5">
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleDecline(item)}
                            className="py-3 px-4 rounded-full border border-slate-200 bg-white text-slate-700 text-[13px] font-semibold hover:bg-slate-100 transition-colors cursor-pointer disabled:opacity-50"
                          >
                            Decline
                          </button>
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleAccept(item)}
                            className="py-3 px-4 rounded-full bg-[#FACC15] hover:bg-[#EAB308] text-amber-950 text-[13px] font-bold border border-[#EAB308]/80 shadow-[0_6px_16px_rgba(234,179,8,0.28)] transition-all cursor-pointer active:scale-[0.98] disabled:opacity-50"
                          >
                            {isBusy ? 'Accepting…' : 'Accept Invitation'}
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => handleOpenDashboard(item)}
                          className="w-full py-3 px-4 rounded-full bg-[#FACC15] hover:bg-[#EAB308] text-amber-950 text-[13px] font-bold border border-[#EAB308]/80 shadow-[0_6px_16px_rgba(234,179,8,0.28)] transition-all cursor-pointer active:scale-[0.98] disabled:opacity-50"
                        >
                          {isBusy ? 'Opening…' : 'Open Dashboard'}
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );

  if (typeof document !== 'undefined') {
    return createPortal(modalContent, document.body);
  }
  return modalContent;
}

export default ManagerRequestsModal;
