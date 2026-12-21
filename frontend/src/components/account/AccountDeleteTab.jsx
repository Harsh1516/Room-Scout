import { motion, AnimatePresence } from 'framer-motion';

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
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-white rounded-[28px] sm:rounded-3xl border border-rose-200/90 p-5 sm:p-8 shadow-[0_8px_30px_rgb(0,0,0,0.06)] space-y-4 sm:space-y-6 transition-all duration-300"
          >
            {/* Desktop Header */}
            <div className="hidden md:block border-b border-slate-100 pb-4">
              <h2 className="text-2xl lg:text-3xl font-manrope font-bold text-rose-600 flex items-center gap-2 tracking-tight">
                <span>Delete Account Permanently</span>
              </h2>
            </div>

            {/* Mobile Centered Title */}
            <div className="md:hidden flex flex-col items-center justify-center pt-1 mb-5 sm:mb-6 w-full text-center">
              <h2 className="text-xl sm:text-2xl font-bold text-rose-600 tracking-tight text-center flex items-center justify-center gap-2">
                <span>Delete Account Permanently</span>
              </h2>
            </div>

            {/* Inner Section Card Covering Consequences Box */}
            <section className="rounded-2xl sm:rounded-3xl border border-rose-200/60 bg-rose-50/30 p-4 sm:p-6 space-y-4 relative overflow-hidden">
              <div className="p-3.5 sm:p-4 rounded-xl sm:rounded-2xl bg-white border border-rose-200/80 text-rose-900 text-xs sm:text-[13px] font-medium space-y-2 leading-relaxed shadow-2xs">
                <p className="font-semibold tracking-tight text-rose-950">Please note the following consequences:</p>
                <ul className="list-disc pl-4 space-y-1 text-rose-800">
                  <li>Your profile and login access will be immediately terminated.</li>
                  <li>{isHost ? 'Your listed property and host record will be permanently deleted.' : 'Your active bookings and wishlist history will be removed.'}</li>
                  <li>This action is irreversible and cannot be undone.</li>
                </ul>
              </div>

              <div className="pt-2">
                <button
                  type="button"
                  onClick={() => setShowDeleteModal(true)}
                  className="w-full min-h-[52px] sm:min-h-[54px] rounded-xl sm:rounded-2xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-xs sm:text-sm tracking-tight shadow-md shadow-rose-600/20 transition-all cursor-pointer active:scale-95"
                >
                  Permanently Delete My Account
                </button>
              </div>
            </section>
          </motion.div>

 {/* Confirmation Modal for Delete */}
 <AnimatePresence>
 {showDeleteModal && (
 <div className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 ">
 <motion.div
 initial={{ scale: 0.95, opacity: 0 }}
 animate={{ scale: 1, opacity: 1 }}
 exit={{ scale: 0.95, opacity: 0 }}
 className="bg-white rounded-2xl sm:rounded-3xl p-5 sm:p-8 max-w-sm sm:max-w-md w-full border border-slate-200 shadow-2xl space-y-4 sm:space-y-5"
 >
 <div className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl sm:rounded-2xl bg-rose-100 text-rose-600 flex items-center justify-center text-lg sm:text-xl font-medium mx-auto">
 
 </div>

 <div className="text-center space-y-1">
 <h3 className="text-base sm:lg font-manrope font-medium text-[#1f1b16] tracking-tight">
 Confirm Account Deletion
 </h3>
 <p className="text-xs sm:text-[13px] text-slate-500 font-normal leading-relaxed">
 Are you absolutely sure you want to delete your account ({user?.email})? All your records will be wiped from the database.
 </p>
 </div>

 <div className="grid grid-cols-2 gap-2.5 sm:gap-3 pt-1 sm:pt-2">
 <button
 type="button"
 disabled={isDeleting}
 onClick={() => setShowDeleteModal(false)}
 className="py-2.5 px-3 sm:px-4 rounded-xl border border-slate-300 text-xs font-manrope font-medium text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
 >
 Cancel
 </button>
 <button
 type="button"
 disabled={isDeleting}
 onClick={handleConfirmDeleteAccount}
 className="py-2.5 px-3 sm:px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-manrope font-medium shadow-md shadow-rose-600/20 transition-all disabled:opacity-50 cursor-pointer"
 >
 {isDeleting ? 'Deleting...' : 'Yes, Delete'}
 </button>
 </div>
 </motion.div>
 </div>
 )}
 </AnimatePresence>
    </>
  );
}
