import { motion } from 'framer-motion';

export function AccountPasswordTab({
  user,
  passwordForm,
  setPasswordForm,
  passwordErrors,
  setPasswordErrors,
  validatePasswordField,
  showOldPass,
  setShowOldPass,
  showNewPass,
  setShowNewPass,
  showConfirmPass,
  setShowConfirmPass,
  loading,
  handleSavePassword,
}) {
  return (
          <motion.div
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            className="bg-white rounded-[28px] sm:rounded-3xl border border-slate-200/90 p-5 sm:p-8 shadow-[0_8px_30px_rgb(0,0,0,0.06)] space-y-4 sm:space-y-6 transition-all duration-300"
          >
            {/* Desktop Header */}
            <div className="hidden md:block border-b border-slate-100 pb-4">
              <h2 className="text-2xl lg:text-3xl font-manrope font-bold text-[#1f1b16] tracking-tight">
                {user?.hasPassword ? 'Change Password' : 'Set Account Password'}
              </h2>
            </div>

            {/* Mobile Centered Title */}
            <div className="md:hidden flex flex-col items-center justify-center pt-1 mb-5 sm:mb-6 w-full text-center">
              <h2 className="text-xl sm:text-2xl font-bold text-[#1f1b16] tracking-tight text-center">
                {user?.hasPassword ? 'Change Password' : 'Set Account Password'}
              </h2>
            </div>

            {/* Inner Section Card Covering Password Fields */}
            <section className="rounded-2xl sm:rounded-3xl border border-slate-200/80 bg-slate-50/70 p-4 sm:p-6 shadow-xs space-y-4 relative overflow-hidden">
              {/* If user does not have a password yet (Signed in with Google) */}
              {!user?.hasPassword ? (
                <div className="space-y-4">
                  <div className="p-3.5 rounded-xl bg-white border border-slate-200 flex items-center justify-between gap-3 shadow-2xs">
                    <div className="flex items-center gap-3">
                      <div className="w-9 h-9 rounded-xl bg-white border border-slate-200 flex items-center justify-center shrink-0 shadow-xs">
                        <svg className="w-5 h-5" viewBox="0 0 24 24">
                          <path
                            fill="#4285F4"
                            d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                          />
                          <path
                            fill="#34A853"
                            d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                          />
                          <path
                            fill="#FBBC05"
                            d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                          />
                          <path
                            fill="#EA4335"
                            d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                          />
                        </svg>
                      </div>
                      <div>
                        <h3 className="text-sm font-semibold text-[#1f1b16]">
                          Google Linked Account
                        </h3>
                        <p className="text-xs text-slate-500">
                          {user?.email}
                        </p>
                      </div>
                    </div>
                  </div>

                  <form onSubmit={handleSavePassword} className="space-y-3.5">
                    {/* New Password */}
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Create Password *
                      </label>
                      <div className="relative">
                        <input
                          type={showNewPass ? 'text' : 'password'}
                          required
                          minLength={6}
                          value={passwordForm.newPassword}
                          onChange={(e) => {
                            const val = e.target.value;
                            setPasswordForm((prev) => ({ ...prev, newPassword: val }));
                            if (passwordErrors.newPassword) validatePasswordField('newPassword', val);
                          }}
                          onBlur={(e) => validatePasswordField('newPassword', e.target.value)}
                          placeholder="Minimum 6 characters"
                          className={`w-full h-11 pl-4 pr-12 rounded-xl border text-sm font-medium focus:outline-none transition-all shadow-xs ${
                            passwordErrors.newPassword
                              ? 'border-rose-500 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20'
                              : 'bg-white border-slate-300 text-[#1f1b16] placeholder:text-slate-400 focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowNewPass(!showNewPass)}
                          className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 text-xs font-medium cursor-pointer"
                        >
                          {showNewPass ? 'Hide' : 'Show'}
                        </button>
                      </div>
                      {passwordErrors.newPassword && (
                        <p className="text-[11px] sm:text-xs text-rose-500 font-medium mt-1.5 flex items-center gap-1">
                          <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 20 20" fill="currentColor">
                            <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                          </svg>
                          <span>{passwordErrors.newPassword}</span>
                        </p>
                      )}
                    </div>

                    {/* Confirm Password */}
                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                        Confirm Password *
                      </label>
                      <div className="relative">
                        <input
                          type={showConfirmPass ? 'text' : 'password'}
                          required
                          minLength={6}
                          value={passwordForm.confirmPassword}
                          onChange={(e) => {
                            const val = e.target.value;
                            setPasswordForm((prev) => ({ ...prev, confirmPassword: val }));
                            if (passwordErrors.confirmPassword) validatePasswordField('confirmPassword', val);
                          }}
                          onBlur={(e) => validatePasswordField('confirmPassword', e.target.value)}
                          placeholder="Re-enter your password"
                          className={`w-full h-11 pl-4 pr-12 rounded-xl border text-sm font-medium focus:outline-none transition-all shadow-xs ${
                            passwordErrors.confirmPassword
                              ? 'border-rose-500 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20'
                              : 'bg-white border-slate-300 text-[#1f1b16] placeholder:text-slate-400 focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => setShowConfirmPass(!showConfirmPass)}
                          className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 text-xs font-medium cursor-pointer"
                        >
                          {showConfirmPass ? 'Hide' : 'Show'}
                        </button>
                      </div>
                      {passwordErrors.confirmPassword && (
                        <p className="text-[11px] sm:text-xs text-rose-500 font-medium mt-1.5 flex items-center gap-1">
                          <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 20 20" fill="currentColor">
                            <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                          </svg>
                          <span>{passwordErrors.confirmPassword}</span>
                        </p>
                      )}
                    </div>

                    <div className="pt-2">
                      <button
                        type="submit"
                        disabled={loading}
                        className="w-full h-11 sm:h-12 rounded-xl sm:rounded-2xl bg-[#111827] hover:bg-black text-white font-semibold text-xs sm:text-sm tracking-tight shadow-md shadow-black/10 transition-all cursor-pointer active:scale-95 disabled:opacity-50 flex items-center justify-center gap-2"
                      >
                        {loading ? 'Setting Password...' : 'Set Password'}
                      </button>
                    </div>
                  </form>
                </div>
              ) : (
                <form onSubmit={handleSavePassword} className="space-y-3.5">
                  {(user?.authProvider === 'google' || user?.googleId) && (
                    <div className="flex items-center gap-2.5 p-3 rounded-xl bg-white border border-slate-200 text-xs text-slate-600 shadow-2xs">
                      <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24">
                        <path
                          fill="#4285F4"
                          d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                        />
                        <path
                          fill="#34A853"
                          d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                        />
                        <path
                          fill="#FBBC05"
                          d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z"
                        />
                        <path
                          fill="#EA4335"
                          d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z"
                        />
                      </svg>
                      <span>
                        Google account linked (<strong className="font-semibold text-slate-800">{user?.email}</strong>)
                      </span>
                    </div>
                  )}

                  {/* Old Password */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Current Password *
                    </label>
                    <div className="relative">
                      <input
                        type={showOldPass ? 'text' : 'password'}
                        required
                        value={passwordForm.oldPassword}
                        onChange={(e) => {
                          const val = e.target.value;
                          setPasswordForm((prev) => ({ ...prev, oldPassword: val }));
                          if (passwordErrors.oldPassword) validatePasswordField('oldPassword', val);
                        }}
                        onBlur={(e) => validatePasswordField('oldPassword', e.target.value)}
                        placeholder="Enter your current password"
                        className={`w-full h-11 pl-4 pr-12 rounded-xl border text-sm font-medium focus:outline-none transition-all shadow-xs ${
                          passwordErrors.oldPassword
                            ? 'border-rose-500 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20'
                            : 'bg-white border-slate-300 text-[#1f1b16] placeholder:text-slate-400 focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowOldPass(!showOldPass)}
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 text-xs font-medium cursor-pointer"
                      >
                        {showOldPass ? 'Hide' : 'Show'}
                      </button>
                    </div>
                    {passwordErrors.oldPassword && (
                      <p className="text-[11px] sm:text-xs text-rose-500 font-medium mt-1.5 flex items-center gap-1">
                        <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 20 20" fill="currentColor">
                          <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                        </svg>
                        <span>{passwordErrors.oldPassword}</span>
                      </p>
                    )}
                  </div>

                  {/* New Password */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      New Password *
                    </label>
                    <div className="relative">
                      <input
                        type={showNewPass ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={passwordForm.newPassword}
                        onChange={(e) => {
                          const val = e.target.value;
                          setPasswordForm((prev) => ({ ...prev, newPassword: val }));
                          if (passwordErrors.newPassword) validatePasswordField('newPassword', val);
                        }}
                        onBlur={(e) => validatePasswordField('newPassword', e.target.value)}
                        placeholder="Minimum 6 characters"
                        className={`w-full h-11 pl-4 pr-12 rounded-xl border text-sm font-medium focus:outline-none transition-all shadow-xs ${
                          passwordErrors.newPassword
                            ? 'border-rose-500 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20'
                            : 'bg-white border-slate-300 text-[#1f1b16] placeholder:text-slate-400 focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowNewPass(!showNewPass)}
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 text-xs font-medium cursor-pointer"
                      >
                        {showNewPass ? 'Hide' : 'Show'}
                      </button>
                    </div>
                    {passwordErrors.newPassword && (
                      <p className="text-[11px] sm:text-xs text-rose-500 font-medium mt-1.5 flex items-center gap-1">
                        <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 20 20" fill="currentColor">
                          <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                        </svg>
                        <span>{passwordErrors.newPassword}</span>
                      </p>
                    )}
                  </div>

                  {/* Confirm Password */}
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                      Confirm New Password *
                    </label>
                    <div className="relative">
                      <input
                        type={showConfirmPass ? 'text' : 'password'}
                        required
                        minLength={6}
                        value={passwordForm.confirmPassword}
                        onChange={(e) => {
                          const val = e.target.value;
                          setPasswordForm((prev) => ({ ...prev, confirmPassword: val }));
                          if (passwordErrors.confirmPassword) validatePasswordField('confirmPassword', val);
                        }}
                        onBlur={(e) => validatePasswordField('confirmPassword', e.target.value)}
                        placeholder="Re-enter your new password"
                        className={`w-full h-11 pl-4 pr-12 rounded-xl border text-sm font-medium focus:outline-none transition-all shadow-xs ${
                          passwordErrors.confirmPassword
                            ? 'border-rose-500 focus:border-rose-500 focus:ring-2 focus:ring-rose-500/20'
                            : 'bg-white border-slate-300 text-[#1f1b16] placeholder:text-slate-400 focus:border-slate-900 focus:ring-2 focus:ring-slate-900/10'
                        }`}
                      />
                      <button
                        type="button"
                        onClick={() => setShowConfirmPass(!showConfirmPass)}
                        className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 text-xs font-medium cursor-pointer"
                      >
                        {showConfirmPass ? 'Hide' : 'Show'}
                      </button>
                    </div>
                    {passwordErrors.confirmPassword && (
                      <p className="text-[11px] sm:text-xs text-rose-500 font-medium mt-1.5 flex items-center gap-1">
                        <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 20 20" fill="currentColor">
                          <path fillRule="evenodd" d="M18 10a8 8 0 11-16 0 8 8 0 0116 0zm-7 4a1 1 0 11-2 0 1 1 0 012 0zm-1-9a1 1 0 00-1 1v4a1 1 0 102 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
                        </svg>
                        <span>{passwordErrors.confirmPassword}</span>
                      </p>
                    )}
                  </div>

                  <div className="pt-2">
                    <button
                      type="submit"
                      disabled={loading}
                      className="w-full h-11 sm:h-12 rounded-xl sm:rounded-2xl bg-[#111827] hover:bg-black text-white font-semibold text-xs sm:text-sm tracking-tight shadow-md shadow-black/10 transition-all cursor-pointer active:scale-95 disabled:opacity-50 flex items-center justify-center gap-2"
                    >
                      {loading ? 'Updating Password...' : 'Change Password'}
                    </button>
                  </div>
                </form>
              )}
            </section>
          </motion.div>
  );
}
