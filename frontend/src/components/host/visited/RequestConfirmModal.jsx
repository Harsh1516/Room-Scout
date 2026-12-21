import { createPortal } from 'react-dom';
import { CheckCircle2, XCircle } from 'lucide-react';

export function RequestConfirmModal({
  requestConfirmModal,
  setRequestConfirmModal,
  actionLoadingId,
  handleApproveRequest,
  handleRejectRequest,
}) {
  if (!requestConfirmModal?.guest || typeof document === 'undefined') return null;

  return (
    <>
 {/* Centered Approve / Reject Booking Request Confirmation Modal */}
 {requestConfirmModal?.guest &&
 typeof document !== 'undefined' &&
 createPortal(
 <div
 className="fixed inset-0 z-[10060] flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-[2px]"
 onClick={() => {
 if (!actionLoadingId) setRequestConfirmModal(null);
 }}
 >
 <div
 className="w-full max-w-sm rounded-3xl bg-white p-6 shadow-2xl border border-slate-100"
 onClick={(e) => e.stopPropagation()}
 >
 {(() => {
 const targetGuest = requestConfirmModal.guest;
 const isApprove = requestConfirmModal.action === 'approve';
 const guestName = targetGuest.userName || targetGuest.fullName || 'this guest';
 const roomLabel = targetGuest.roomNumber ? `Room ${targetGuest.roomNumber}` : 'Selected room';
 const payable = Number(targetGuest.totalAmount || 0);
 const isProcessing =
 Boolean(actionLoadingId) &&
 actionLoadingId === (targetGuest.bookingId || targetGuest._id);

 return (
 <>
 <div className="flex flex-col items-center text-center">
 <div
 className={`w-12 h-12 rounded-2xl flex items-center justify-center mb-3 ${
 isApprove ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600'
 }`}
 >
 {isApprove ? (
 <CheckCircle2 className="w-6 h-6" />
 ) : (
 <XCircle className="w-6 h-6" />
 )}
 </div>
 <h3 className="text-lg font-extrabold text-slate-900">
 {isApprove ? 'Approve Booking Request?' : 'Reject Booking Request?'}
 </h3>
 <p className="mt-1.5 text-sm text-slate-600">
 {isApprove
 ? `Confirm approving ${guestName}'s request for ${roomLabel}?`
 : `Are you sure you want to reject ${guestName}'s request for ${roomLabel}?`}
 </p>
 <div className="mt-3 w-full rounded-2xl bg-slate-50 border border-slate-100 px-3.5 py-2.5 text-xs text-slate-600 flex items-center justify-between">
 <span className="font-semibold text-slate-800 truncate">{guestName}</span>
 <span className="font-bold text-slate-900 shrink-0 ml-2">
 {roomLabel}
 {payable > 0 ? ` • ₹${payable.toLocaleString('en-IN')}` : ''}
 </span>
 </div>
 <p className="mt-2.5 text-xs text-slate-500">
 {isApprove
 ? 'The guest will be notified by email to proceed with their booking.'
 : 'This request will be declined and the guest will be notified.'}
 </p>
 </div>

 <div className="mt-5 grid grid-cols-2 gap-2.5">
 <button
 type="button"
 disabled={isProcessing}
 onClick={() => setRequestConfirmModal(null)}
 className="h-10 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-sm font-bold transition-colors disabled:opacity-60"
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
 className={`h-10 rounded-xl text-white text-sm font-bold shadow-xs transition-colors disabled:opacity-60 ${
 isApprove
 ? 'bg-emerald-600 hover:bg-emerald-700'
 : 'bg-rose-600 hover:bg-rose-700'
 }`}
 >
 {isProcessing ? 'Please wait...' : isApprove ? 'Yes, Approve' : 'Yes, Reject'}
 </button>
 </div>
 </>
 );
 })()}
 </div>
 </div>,
 document.body
 )}
    </>
  );
}
