import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useNavigate } from 'react-router-dom';
import { z } from 'zod';
import { useAuth } from '../context/AuthContext';
import { authAPI } from '../services/api';
import { toast } from '../context/ToastContext';
import { Left } from '../components/navbar/Left';
import { Right } from '../components/navbar/Right';
import { AccountDetailsTab } from '../components/account/AccountDetailsTab';
import { AccountPasswordTab } from '../components/account/AccountPasswordTab';
import { AccountDeleteTab } from '../components/account/AccountDeleteTab';

// Helper to extract raw 10-digit phone number without +91 prefix
const extractRawPhoneNumber = (phoneStr = '') => {
 if (!phoneStr) return '';
 const digits = String(phoneStr).replace(/\D/g, '');
 if ((digits.length === 12 || digits.length === 11) && digits.startsWith('91')) {
 return digits.slice(2, 12);
 }
 if (digits.length === 11 && digits.startsWith('0')) {
 return digits.slice(1, 11);
 }
 return digits.slice(-10);
};

// Zod Schema for Personal / Host Profile Details (Enforces Genuine Details)
const profileDetailsSchema = z.object({
 name: z
 .string({ required_error: 'Full name is required' })
 .trim()
 .min(2, 'Full name must be at least 2 characters')
 .max(60, 'Full name cannot exceed 60 characters')
 .regex(/^[a-zA-Z\s.'-]+$/, 'Full name must contain letters and spaces only')
 .refine((val) => val.replace(/[^a-zA-Z]/g, '').length >= 2, {
 message: 'Full name must contain at least 2 alphabetic letters',
 }),
 phone: z
 .string({ required_error: 'Phone number is compulsory' })
 .trim()
 .min(1, 'Phone number is compulsory')
 .refine(
 (val) => {
 if (!val || val.trim() === '') return false;
 const digits = val.replace(/\D/g, '');
 const raw10 = digits.length === 12 && digits.startsWith('91') ? digits.slice(2) : digits;
 if (raw10.length !== 10) return false;
 if (!/^[6-9]/.test(raw10)) return false;
 if (/^(\d)\1{9}$/.test(raw10)) return false;
 if (raw10 === '1234567890' || raw10 === '0123456789') return false;
 return true;
 },
 {
 message: 'Please enter a genuine 10-digit mobile number starting with 6, 7, 8, or 9',
 }
 ),
});

// Zod Schema for Password Change
const passwordChangeSchema = z
 .object({
 oldPassword: z
 .string({ required_error: 'Current password is required' })
 .min(1, 'Current password is required'),
 newPassword: z
 .string({ required_error: 'New password is required' })
 .min(6, 'New password must be at least 6 characters')
 .max(128, 'Password cannot exceed 128 characters'),
 confirmPassword: z
 .string({ required_error: 'Please confirm your new password' })
 .min(1, 'Please confirm your new password'),
 })
 .refine((data) => data.newPassword === data.confirmPassword, {
 message: 'New passwords do not match',
 path: ['confirmPassword'],
 })
 .refine((data) => data.oldPassword !== data.newPassword, {
 message: 'New password must be different from current password',
 path: ['newPassword'],
 });

// Zod Schema for Setting Password (for users who signed up with Google and haven't created a password yet)
const passwordSetSchema = z
 .object({
 newPassword: z
 .string({ required_error: 'New password is required' })
 .min(6, 'New password must be at least 6 characters')
 .max(128, 'Password cannot exceed 128 characters'),
 confirmPassword: z
 .string({ required_error: 'Please confirm your new password' })
 .min(1, 'Please confirm your new password'),
 })
 .refine((data) => data.newPassword === data.confirmPassword, {
 message: 'New passwords do not match',
 path: ['confirmPassword'],
 });

export function AccountPage({ onLoginClick }) {
 const navigate = useNavigate();
 const { user, isHost, updateUserSession, logout } = useAuth();
 
 // Top tabs: 'details' | 'password' | 'delete'
 const [activeTab, setActiveTab] = useState('details');

 // Personal details state
 const [personalForm, setPersonalForm] = useState({
 name: user?.name || '',
 email: user?.email || '',
 phone: extractRawPhoneNumber(user?.phone || ''),
 avatar: user?.avatar || '',
 aadharPhoto: user?.aadharPhoto || '',
 });

 // Validation errors state
 const [personalErrors, setPersonalErrors] = useState({});
 const [passwordErrors, setPasswordErrors] = useState({});

 // Password change state
 const [passwordForm, setPasswordForm] = useState({
 oldPassword: '',
 newPassword: '',
 confirmPassword: '',
 });
 const [showOldPass, setShowOldPass] = useState(false);
 const [showNewPass, setShowNewPass] = useState(false);
 const [showConfirmPass, setShowConfirmPass] = useState(false);

 const [loading, setLoading] = useState(false);
 const [isDeleting, setIsDeleting] = useState(false);
 const [showDeleteModal, setShowDeleteModal] = useState(false);

 // Pre-fill user details on mount or user change
 useEffect(() => {
 if (user) {
 setPersonalForm({
 name: user.name || '',
 email: user.email || '',
 phone: extractRawPhoneNumber(user.phone || ''),
 avatar: user.avatar || '',
 aadharPhoto: user.aadharPhoto || '',
 });
 setPersonalErrors({});
 }
 }, [user]);

 // Real-time / onBlur validation for personal fields
 const validatePersonalField = (field, value) => {
 const dataToValidate = {
 name: field === 'name' ? value : personalForm.name,
 phone: field === 'phone' ? value : personalForm.phone,
 };
 const result = profileDetailsSchema.safeParse(dataToValidate);
 if (!result.success) {
 const issue = result.error.issues.find((err) => err.path[0] === field);
 if (issue) {
 setPersonalErrors((prev) => ({ ...prev, [field]: issue.message }));
 return;
 }
 }
 setPersonalErrors((prev) => {
 const next = { ...prev };
 delete next[field];
 return next;
 });
 };

 // Real-time / onBlur validation for password fields
 const validatePasswordField = (field, value) => {
 const dataToValidate = {
 ...passwordForm,
 [field]: value,
 };
 const schema = user?.hasPassword ? passwordChangeSchema : passwordSetSchema;
 const result = schema.safeParse(dataToValidate);
 if (!result.success) {
 const issue = result.error.issues.find((err) => err.path[0] === field);
 if (issue) {
 setPasswordErrors((prev) => ({ ...prev, [field]: issue.message }));
 return;
 }
 }
 setPasswordErrors((prev) => {
 const next = { ...prev };
 delete next[field];
 return next;
 });
 };

 // Handle updating user/host personal profile
 const handleUpdatePersonal = async (e) => {
 e.preventDefault();

 const result = profileDetailsSchema.safeParse({
 name: personalForm.name.trim(),
 phone: personalForm.phone.trim(),
 });

 if (!result.success) {
 const errors = {};
 result.error.issues.forEach((issue) => {
 const fieldName = issue.path[0];
 if (fieldName && !errors[fieldName]) {
 errors[fieldName] = issue.message;
 }
 });
 setPersonalErrors(errors);
 toast.error('Check form errors');
 return;
 }
 setPersonalErrors({});

 const rawDigits = personalForm.phone ? personalForm.phone.replace(/\D/g, '') : '';
 const formattedPhone = rawDigits ? `+91 ${rawDigits.slice(-10)}` : '';

 setLoading(true);
 try {
 const res = await authAPI.updateProfile({
 name: personalForm.name.trim(),
 phone: formattedPhone,
 ...(!isHost ? { aadharPhoto: personalForm.aadharPhoto || '' } : {}),
 });

 if (res.user) {
 updateUserSession(res.user, res.token);
 }
 toast.success('Profile updated');
 } catch (err) {
 toast.error(err.message || 'Update failed');
 } finally {
 setLoading(false);
 }
 };

 // Phone validation for compulsory state (ensures host enters genuine 10-digit number)
 const rawPhoneDigits = (personalForm.phone || '').replace(/\D/g, '');
 const clean10Phone = rawPhoneDigits.length === 12 && rawPhoneDigits.startsWith('91') ? rawPhoneDigits.slice(2) : rawPhoneDigits;
 const isPhoneValid = clean10Phone.length === 10 && /^[6-9]/.test(clean10Phone) && !/^(\d)\1{9}$/.test(clean10Phone) && clean10Phone !== '1234567890' && clean10Phone !== '0123456789';
 const isNameValid = Boolean(personalForm.name && personalForm.name.trim().length >= 2);
 const canSaveProfile = isNameValid && isPhoneValid && !personalErrors.name && !personalErrors.phone;

 // Handle setting or changing password
 const handleSavePassword = async (e) => {
 e.preventDefault();

 const isSettingPassword = !user?.hasPassword;
 const schema = isSettingPassword ? passwordSetSchema : passwordChangeSchema;

 const result = schema.safeParse(passwordForm);
 if (!result.success) {
 const errors = {};
 result.error.issues.forEach((issue) => {
 const fieldName = issue.path[0];
 if (fieldName && !errors[fieldName]) {
 errors[fieldName] = issue.message;
 }
 });
 setPasswordErrors(errors);
 toast.error('Check password requirements');
 return;
 }
 setPasswordErrors({});

 setLoading(true);
 try {
 if (isSettingPassword) {
 const res = await authAPI.setPassword({
 newPassword: passwordForm.newPassword,
 });

 if (res.user) {
 updateUserSession(res.user, res.token);
 } else {
 updateUserSession((prev) => ({ ...prev, hasPassword: true }), res.token);
 }

 toast.success('Password created');
 setPasswordForm({ oldPassword: '', newPassword: '', confirmPassword: '' });
 setPasswordErrors({});
 } else {
 const res = await authAPI.changePassword({
 oldPassword: passwordForm.oldPassword,
 newPassword: passwordForm.newPassword,
 });

 toast.success('Password updated');
 setPasswordForm({ oldPassword: '', newPassword: '', confirmPassword: '' });
 setPasswordErrors({});
 }
 } catch (err) {
 toast.error(err.message || 'Password update failed');
 } finally {
 setLoading(false);
 }
 };

 // Handle permanent account deletion
 const handleConfirmDeleteAccount = async () => {
 setIsDeleting(true);
 try {
 const res = await authAPI.deleteAccount();
 toast.info('Account deleted');
 setShowDeleteModal(false);
 logout();
 navigate('/');
 } catch (err) {
 toast.error(err.message || 'Delete failed');
 setIsDeleting(false);
 setShowDeleteModal(false);
 }
 };

 const handleBack = () => {
 if (window.history.length > 1) {
 navigate(-1);
 } else {
 navigate(isHost ? '/host/dashboard' : '/explore');
 }
 };

 return (
 <div className="min-h-screen bg-[#ebedf0] text-[#1f1b16] transition-colors duration-300 font-body-md antialiased pb-8 sm:pb-12">
 {/* ── TOP FLOATING NAVIGATION CAPSULES (MATCHING STANDARD SITE LAYOUT: LEFT | CENTER CAPSULE | RIGHT) ── */}
      <header className="relative w-full h-[70px] sm:h-[88px] pointer-events-none select-none z-50 font-body-md antialiased">
        {/* 1. Left Island: Circular Floating Back Button (Identical to Standard Navbar) */}
        <Left
          showBadge={false}
          onBack={handleBack}
          fallbackUrl={isHost ? '/host/dashboard' : '/explore'}
        />

        {/* 2. Hybrid Capsule Dock: Bottom Floating Dock on Mobile (< md), Top Center on Desktop (md+) */}
        <div className="fixed bottom-5 sm:bottom-6 md:bottom-auto md:top-5 left-1/2 -translate-x-1/2 z-50 flex items-center justify-center pointer-events-auto select-none w-max max-w-[calc(100vw-24px)] md:max-w-none h-[54px] sm:h-[56px]">
          <nav className="relative flex items-center gap-1 sm:gap-1.5 p-1 sm:p-1.5 rounded-full bg-white/95 backdrop-blur-md border border-slate-200/90 shadow-[0_8px_30px_rgba(0,0,0,0.12)] md:shadow-sm select-none w-fit">
            {/* Tab 1: Profile Details */}
            <button
              type="button"
              onClick={() => setActiveTab('details')}
              data-no-hover="true"
              className={`relative h-[42px] sm:h-[44px] md:h-[38px] px-3.5 sm:px-5 md:px-5 rounded-full text-[13px] sm:text-sm font-semibold tracking-tight transition-colors duration-150 cursor-pointer flex items-center justify-center gap-1.5 sm:gap-2 select-none shrink-0 whitespace-nowrap active:scale-95 ${
                activeTab === 'details'
                  ? 'text-white'
                  : 'text-slate-700 hover:text-[#1f1b16]'
              }`}
            >
              {activeTab === 'details' && (
                <motion.div
                  layoutId="accountTabActivePill"
                  className="absolute inset-0 bg-[#1f1b16] rounded-full z-0 pointer-events-none shadow-[0_2px_8px_rgba(31,27,22,0.3)]"
                  transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                />
              )}
              <svg className="relative z-10 w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
                <circle cx="12" cy="7" r="4" />
              </svg>
              <span className="relative z-10">Profile<span className="hidden xs:inline"> Details</span></span>
            </button>

            {/* Tab 2: Password */}
            <button
              type="button"
              onClick={() => setActiveTab('password')}
              data-no-hover="true"
              className={`relative h-[42px] sm:h-[44px] md:h-[38px] px-3.5 sm:px-5 md:px-5 rounded-full text-[13px] sm:text-sm font-semibold tracking-tight transition-colors duration-150 cursor-pointer flex items-center justify-center gap-1.5 sm:gap-2 select-none shrink-0 whitespace-nowrap active:scale-95 ${
                activeTab === 'password'
                  ? 'text-white'
                  : 'text-slate-700 hover:text-[#1f1b16]'
              }`}
            >
              {activeTab === 'password' && (
                <motion.div
                  layoutId="accountTabActivePill"
                  className="absolute inset-0 bg-[#1f1b16] rounded-full z-0 pointer-events-none shadow-[0_2px_8px_rgba(31,27,22,0.3)]"
                  transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                />
              )}
              <svg className="relative z-10 w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <rect x="3" y="11" width="18" height="11" rx="2" ry="2" />
                <path d="M7 11V7a5 5 0 0 1 10 0v4" />
              </svg>
              <span className="relative z-10">Password</span>
            </button>

            {/* Tab 3: Delete Account */}
            <button
              type="button"
              onClick={() => setActiveTab('delete')}
              data-no-hover="true"
              className={`relative h-[42px] sm:h-[44px] md:h-[38px] px-3.5 sm:px-5 md:px-5 rounded-full text-[13px] sm:text-sm font-semibold tracking-tight transition-colors duration-150 cursor-pointer flex items-center justify-center gap-1.5 sm:gap-2 select-none shrink-0 whitespace-nowrap active:scale-95 ${
                activeTab === 'delete'
                  ? 'text-white'
                  : 'text-rose-600 hover:text-rose-700'
              }`}
            >
              {activeTab === 'delete' && (
                <motion.div
                  layoutId="accountTabActivePill"
                  className="absolute inset-0 bg-rose-600 rounded-full z-0 pointer-events-none shadow-[0_2px_8px_rgba(225,29,72,0.3)]"
                  transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                />
              )}
              <svg className="relative z-10 w-4 h-4 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M3 6h18" />
                <path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6" />
                <path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2" />
              </svg>
              <span className="relative z-10">Delete<span className="hidden xs:inline"> Account</span></span>
            </button>
          </nav>
        </div>

        {/* 3. Right Island: Standard Navbar Actions (Wishlist, Bookings, Login/Avatar on desktop; circular 2-line menu on mobile) */}
        <Right onLoginClick={onLoginClick} />
      </header>

 {/* Main Container */}
 <main className="max-w-3xl mx-auto px-3 sm:px-6 pt-20 sm:pt-24 lg:pt-28 pb-28 sm:pb-32 md:pb-16 min-h-[calc(100vh-4rem)]">

        {activeTab === 'details' && (
          <AccountDetailsTab
            user={user}
            isHost={isHost}
            personalForm={personalForm}
            setPersonalForm={setPersonalForm}
            personalErrors={personalErrors}
            setPersonalErrors={setPersonalErrors}
            validatePersonalField={validatePersonalField}
            canSaveProfile={canSaveProfile}
            loading={loading}
            handleUpdatePersonal={handleUpdatePersonal}
            navigate={navigate}
          />
        )}
        {activeTab === 'password' && (
          <AccountPasswordTab
            user={user}
            passwordForm={passwordForm}
            setPasswordForm={setPasswordForm}
            passwordErrors={passwordErrors}
            setPasswordErrors={setPasswordErrors}
            validatePasswordField={validatePasswordField}
            showOldPass={showOldPass}
            setShowOldPass={setShowOldPass}
            showNewPass={showNewPass}
            setShowNewPass={setShowNewPass}
            showConfirmPass={showConfirmPass}
            setShowConfirmPass={setShowConfirmPass}
            loading={loading}
            handleSavePassword={handleSavePassword}
          />
        )}
        {activeTab === 'delete' && (
          <AccountDeleteTab
            user={user}
            isHost={isHost}
            showDeleteModal={showDeleteModal}
            setShowDeleteModal={setShowDeleteModal}
            isDeleting={isDeleting}
            handleConfirmDeleteAccount={handleConfirmDeleteAccount}
          />
        )}
      </main>

 </div>
 );
}

export default AccountPage;
