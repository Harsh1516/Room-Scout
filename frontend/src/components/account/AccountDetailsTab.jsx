import { useCallback, useId, useState } from 'react';
import { motion } from 'framer-motion';
import { useAadharUpload } from '../../hooks/useAadharUpload';
import { GuestAadharField } from '../booking/GuestAadharField';
import { AadharPhotoLightbox } from '../common/AadharPhotoModal';

export function AccountDetailsTab({
  user,
  isHost,
  personalForm,
  setPersonalForm,
  personalErrors,
  setPersonalErrors,
  validatePersonalField,
  canSaveProfile,
  loading,
  handleUpdatePersonal,
  navigate,
}) {
  const aadharInputId = useId();
  const [previewPhotoUrl, setPreviewPhotoUrl] = useState('');

  const setAadharPhoto = useCallback(
    (updater) => {
      setPersonalForm((prev) => ({
        ...prev,
        aadharPhoto: typeof updater === 'function' ? updater(prev.aadharPhoto || '') : updater,
      }));
    },
    [setPersonalForm]
  );

  const aadhar = useAadharUpload({
    photo: personalForm.aadharPhoto || '',
    setPhoto: setAadharPhoto,
    isUserLoggedIn: Boolean(user?._id || user?.email),
    isReadOnly: isHost,
  });

  const displayAadharPhoto = personalForm.aadharPhoto
    ? aadhar.localPreview || personalForm.aadharPhoto
    : '';
  return (
          <>
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-white rounded-[28px] sm:rounded-3xl border border-slate-200/90 p-5 sm:p-8 shadow-[0_8px_30px_rgb(0,0,0,0.06)] space-y-4 sm:space-y-6 transition-all duration-300"
          >
            {/* Desktop Header */}
            <div className="hidden md:flex border-b border-slate-100 pb-4 items-center justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-2xl lg:text-3xl font-manrope font-bold text-[#1f1b16] tracking-tight">
                  {isHost ? 'Host Profile Details' : 'Personal Profile Details'}
                </h2>
              </div>
              <div className="w-11 h-11 rounded-2xl bg-slate-100 text-slate-700 border border-slate-200 font-manrope font-semibold text-sm flex items-center justify-center shadow-xs shrink-0 select-none">
                {user?.name?.slice(0, 2)?.toUpperCase() || 'U'}
              </div>
            </div>

            {/* Mobile Centered Title */}
            <div className="md:hidden flex flex-col items-center justify-center pt-1 mb-5 sm:mb-6 w-full text-center">
              <h2 className="text-xl sm:text-2xl font-bold text-[#1f1b16] tracking-tight text-center">
                {isHost ? 'Host Profile Details' : 'Personal Profile Details'}
              </h2>
            </div>

            {/* Inner Section Card Covering Input Fields */}
            <section className="rounded-2xl sm:rounded-3xl border border-slate-200/80 bg-slate-50/70 p-4 sm:p-6 shadow-xs space-y-4 relative overflow-hidden">
              <form onSubmit={handleUpdatePersonal} className="space-y-3.5 sm:space-y-4">
                {/* Full Name */}
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Full Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={personalForm.name}
                    onChange={(e) => {
                      const val = e.target.value;
                      setPersonalForm((prev) => ({ ...prev, name: val }));
                      if (personalErrors.name) validatePersonalField('name', val);
                    }}
                    onBlur={(e) => validatePersonalField('name', e.target.value)}
                    placeholder="e.g. Happy Chhikara"
                    className={`w-full h-11 px-4 rounded-xl border text-sm font-medium focus:outline-none transition-all shadow-xs ${
                      personalErrors.name
                        ? 'border-rose-500 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20'
                        : 'bg-white border-slate-300 text-[#1f1b16] placeholder:text-slate-400 focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10'
                    }`}
                  />
                  {personalErrors.name && (
                    <p className="text-[11px] sm:text-xs text-rose-500 font-medium mt-1.5 flex items-center gap-1">
                      <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 20 20" fill="currentColor">
                        <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                      </svg>
                      <span>{personalErrors.name}</span>
                    </p>
                  )}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 sm:gap-4">
                  {/* Email (Readonly) */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Email Address (Registered)
                    </label>
                    <input
                      type="email"
                      disabled
                      value={personalForm.email}
                      className="w-full h-11 px-4 rounded-xl border border-slate-200 bg-slate-100 text-slate-600 text-sm font-medium cursor-not-allowed shadow-xs"
                    />
                  </div>

                  {/* Phone Number */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Phone Number *
                    </label>
                    <div
                      className={`relative flex items-center h-11 rounded-xl border overflow-hidden transition-all shadow-xs ${
                        personalErrors.phone
                          ? 'border-rose-500 focus-within:border-rose-500 focus-within:ring-2 focus-within:ring-rose-500/20'
                          : 'bg-white border-slate-300 focus-within:border-slate-900 focus-within:ring-2 focus-within:ring-slate-900/10'
                      }`}
                    >
                      {/* Left: Country Code Prefix */}
                      <span className="pl-3.5 sm:pl-4 pr-2.5 text-xs sm:text-sm font-semibold text-slate-700 select-none shrink-0 bg-transparent">
                        +91
                      </span>

                      {/* Vertical Divider */}
                      <div className={`h-4 sm:h-5 w-px ${personalErrors.phone ? 'bg-rose-400' : 'bg-slate-300'} shrink-0`} />

                      {/* Right: Phone Input Field */}
                      <input
                        type="tel"
                        required
                        inputMode="numeric"
                        pattern="[0-9]*"
                        maxLength={10}
                        autoComplete="tel-national"
                        value={personalForm.phone}
                        onChange={(e) => {
                          const digits = e.target.value.replace(/\D/g, '');
                          let clean = digits;
                          if ((clean.length === 12 || clean.length === 11) && clean.startsWith('91')) {
                            clean = clean.slice(2);
                          } else if (clean.length === 11 && clean.startsWith('0')) {
                            clean = clean.slice(1);
                          }
                          const updated = clean.slice(0, 10);
                          setPersonalForm((prev) => ({ ...prev, phone: updated }));
                          if (personalErrors.phone) validatePersonalField('phone', updated);
                        }}
                        onBlur={(e) => validatePersonalField('phone', personalForm.phone)}
                        placeholder="Enter 10-digit mobile number"
                        className="w-full flex-1 bg-transparent px-3 py-2 text-sm font-medium text-[#1f1b16] placeholder:text-slate-400 focus:outline-none rounded-r-xl"
                      />
                    </div>
                    {personalErrors.phone && (
                      <p className="text-[11px] sm:text-xs text-rose-500 font-medium mt-1.5 flex items-center gap-1">
                        <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 20 20" fill="currentColor">
                          <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                        </svg>
                        <span>{personalErrors.phone}</span>
                      </p>
                    )}
                  </div>
                </div>

                {/* Saved Aadhar Photo (Users only) */}
                {!isHost && (
                  <div>
                    <label htmlFor={aadharInputId} className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Aadhar Photo <span className="font-normal text-slate-400">(Saved for future bookings)</span>
                    </label>
                    <GuestAadharField
                      inputId={aadharInputId}
                      inputRef={aadhar.inputRef}
                      photoUrl={displayAadharPhoto}
                      isHost={false}
                      isReadOnly={false}
                      isPendingBooking={false}
                      isUserRequestSelection={false}
                      compressing={aadhar.compressing}
                      uploadStatus={aadhar.uploadStatus}
                      isUploadedUrl={aadhar.isUploadedUrl}
                      onFileChange={aadhar.handleFileChange}
                      onRemove={aadhar.removePhoto}
                      onPreview={setPreviewPhotoUrl}
                    />
                  </div>
                )}

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={!canSaveProfile || loading || aadhar.awaitingUpload || aadhar.compressing}
                    className={`w-full h-11 sm:h-12 rounded-xl sm:rounded-2xl font-semibold text-xs sm:text-sm tracking-tight transition-all flex items-center justify-center gap-2 ${
                      !canSaveProfile || loading
                        ? 'bg-slate-200 text-slate-400 cursor-not-allowed opacity-60'
                        : 'bg-[#111827] hover:bg-black text-white shadow-md shadow-black/10 cursor-pointer active:scale-95'
                    }`}
                    title={!canSaveProfile ? 'Please fill your 10-digit phone number to enable saving' : 'Save Profile Changes'}
                  >
                    {loading ? 'Saving Changes...' : 'Save Profile Changes'}
                  </button>
                </div>
              </form>
            </section>
          </motion.div>
          <AadharPhotoLightbox
            previewUrl={previewPhotoUrl}
            errorMessage=""
            onClose={() => setPreviewPhotoUrl('')}
          />
          </>
  );
}
