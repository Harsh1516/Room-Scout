import { CheckCircle2, XCircle } from 'lucide-react';
import { InstantDialog } from '../../common/InstantDialog';

export function RequestConfirmModal({
  requestConfirmModal,
  setRequestConfirmModal,
  actionLoadingId,
  handleApproveRequest,
  handleRejectRequest,
}) {
  if (!requestConfirmModal?.guest) return null;

  const targetGuest = requestConfirmModal.guest;
  const isApprove = requestConfirmModal.action === 'approve';
  const guestName = targetGuest.userName || targetGuest.fullName || 'this guest';
  const roomLabel = targetGuest.roomNumber ? `Room ${targetGuest.roomNumber}` : 'Selected room';
  const payable = Number(targetGuest.totalAmount || 0);
  const isProcessing =
    Boolean(actionLoadingId) &&
    actionLoadingId === (targetGuest.bookingId || targetGuest._id);

  return (
    <InstantDialog
      label={isApprove ? 'Approve Booking Request?' : 'Reject Booking Request?'}
      busy={isProcessing}
      onDismiss={() => setRequestConfirmModal(null)}
      backdrop="backdrop:bg-[#121418]/60 backdrop:backdrop-blur-xs"
      className="w-[calc(100%-2rem)] max-w-[380px] sm:max-w-[400px]"
    >
      <div className="w-full rounded-[28px] border border-slate-200/90 bg-white p-5 sm:p-6 text-[#1f1b16] shadow-[0_24px_60px_-12px_rgba(0,0,0,0.18)] space-y-4">
        <div
          className={`w-11 h-11 rounded-2xl border flex items-center justify-center mx-auto ${
            isApprove
              ? 'bg-emerald-50 border-emerald-200/80 text-emerald-600'
              : 'bg-rose-50 border-rose-200/80 text-rose-600'
          }`}
        >
          {isApprove ? (
            <CheckCircle2 className="w-5 h-5 stroke-[2.2]" aria-hidden="true" />
          ) : (
            <XCircle className="w-5 h-5 stroke-[2.2]" aria-hidden="true" />
          )}
        </div>

        <div className="text-center space-y-1.5">
          <h3 className="text-[20px] font-bold text-[#1f1b16] tracking-tight leading-tight">
            {isApprove ? 'Approve Booking Request?' : 'Reject Booking Request?'}
          </h3>
          <p className="text-[13px] sm:text-[13.5px] text-slate-500 font-normal leading-relaxed">
            {isApprove
              ? `Confirm approving ${guestName}'s request for ${roomLabel}?`
              : `Are you sure you want to reject ${guestName}'s request for ${roomLabel}?`}
          </p>
        </div>

        <div className="w-full rounded-2xl bg-slate-50 border border-slate-200/70 px-3.5 py-2.5 text-xs sm:text-[13px] text-slate-600 flex items-center justify-between">
          <span className="font-semibold text-[#1f1b16] truncate">{guestName}</span>
          <span className="font-bold text-[#1f1b16] shrink-0 ml-2">
            {roomLabel}
            {payable > 0 ? ` • ₹${payable.toLocaleString('en-IN')}` : ''}
          </span>
        </div>

        <p className="text-center text-xs text-slate-500 leading-relaxed">
          {isApprove
            ? 'The guest will be notified by email to proceed with their booking.'
            : 'This request will be declined and the guest will be notified.'}
        </p>

        <div className="grid grid-cols-2 gap-3 pt-1">
          <button
            type="button"
            disabled={isProcessing}
            onClick={() => setRequestConfirmModal(null)}
            className="min-h-[44px] px-5 rounded-full border border-slate-200/90 bg-slate-100 hover:bg-slate-200 text-[14px] font-semibold text-slate-700 transition-all cursor-pointer active:scale-95 disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={isProcessing}
            onClick={async () => {
              setRequestConfirmModal(null);
              if (isApprove) {
                await handleApproveRequest(targetGuest);
              } else {
                await handleRejectRequest(targetGuest);
              }
            }}
            className={`min-h-[44px] px-5 rounded-full text-white text-[14px] font-semibold shadow-md transition-all cursor-pointer active:scale-95 disabled:opacity-50 ${
              isApprove
                ? 'bg-emerald-600 hover:bg-emerald-700 shadow-emerald-600/20'
                : 'bg-rose-600 hover:bg-rose-700 shadow-rose-600/20'
            }`}
          >
            {isProcessing ? 'Please wait...' : isApprove ? 'Yes, Approve' : 'Yes, Reject'}
          </button>
        </div>
      </div>
    </InstantDialog>
  );
}
