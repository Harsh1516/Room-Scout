import { Trash2 } from 'lucide-react';
import { InstantDialog } from '../common/InstantDialog';

export function AccountDeleteTab({
  user,
  isHost,
  showDeleteModal,
  setShowDeleteModal,
  isDeleting,
  handleConfirmDeleteAccount,
}) {
  return (
    <>
          <section className="space-y-4 sm:space-y-5">
            {/* Header */}
            <div>
              <h2 className="text-xl sm:text-2xl font-manrope font-bold text-rose-600 tracking-tight">
                Delete Account Permanently
              </h2>
            </div>

            <div className="space-y-4">
              <div className="p-3.5 sm:p-4 rounded-xl sm:rounded-2xl bg-rose-50/50 border border-rose-200/80 text-rose-900 text-xs sm:text-[13px] font-medium space-y-2 leading-relaxed">
                <p className="font-semibold tracking-tight text-rose-950">Please note the following consequences:</p>
                <ul className="list-disc pl-4 space-y-1 text-rose-800">
                  <li>Your profile and login access will be immediately terminated.</li>
                  <li>{isHost ? 'Your listed property and host record will be permanently deleted.' : 'Your active bookings and wishlist history will be removed.'}</li>
                  <li>This action is irreversible and cannot be undone.</li>
                </ul>
              </div>

              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setShowDeleteModal(true)}
                  className="w-full min-h-[48px] sm:min-h-[52px] px-6 rounded-full bg-rose-600 hover:bg-rose-700 text-white font-semibold text-[15px] sm:text-base tracking-tight shadow-md shadow-rose-600/20 transition-all cursor-pointer active:scale-95"
                >
                  Delete Account
                </button>
              </div>
            </div>
          </section>

      {/* Confirmation Modal for Delete */}
      {showDeleteModal && (
        <InstantDialog
          label="Confirm Account Deletion"
          busy={isDeleting}
          onDismiss={() => setShowDeleteModal(false)}
          className="w-[calc(100%-2rem)] max-w-[380px] sm:max-w-[400px]"
        >
          <div className="w-full rounded-[28px] border border-slate-200/90 bg-white p-5 sm:p-6 text-[#1f1b16] shadow-[0_24px_60px_-12px_rgba(0,0,0,0.18)] space-y-4">
            <div className="w-11 h-11 rounded-2xl bg-rose-50 border border-rose-200/80 text-rose-600 flex items-center justify-center mx-auto">
              <Trash2 className="w-5 h-5 stroke-[2.2]" aria-hidden="true" />
            </div>

            <div className="text-center space-y-1.5">
              <h3 className="text-[20px] font-bold text-[#1f1b16] tracking-tight leading-tight">
                Confirm Account Deletion
              </h3>
              <p className="text-[13px] sm:text-[13.5px] text-slate-500 font-normal leading-relaxed">
                Are you sure you want to delete <span className="font-medium text-slate-700 break-all">{user?.email}</span>? All your records will be permanently removed.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-3 pt-1">
              <button
                type="button"
                disabled={isDeleting}
                onClick={() => setShowDeleteModal(false)}
                className="min-h-[44px] px-5 rounded-full border border-slate-200/90 bg-slate-100 hover:bg-slate-200 text-[14px] font-semibold text-slate-700 transition-all cursor-pointer active:scale-95 disabled:opacity-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isDeleting}
                onClick={handleConfirmDeleteAccount}
                className="min-h-[44px] px-5 rounded-full bg-rose-600 hover:bg-rose-700 text-white text-[14px] font-semibold shadow-md shadow-rose-600/20 transition-all cursor-pointer active:scale-95 disabled:opacity-50"
              >
                {isDeleting ? 'Deleting...' : 'Yes, Delete'}
              </button>
            </div>
          </div>
        </InstantDialog>
      )}
    </>
  );
}
