import { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { useAuth } from '../context/AuthContext';
import { authAPI, adminAPI, managersAPI, warmUpServer } from '../services/api';
import { toast } from '../context/ToastContext';
import { LoginFormTab } from './auth/LoginFormTab';
import { RegisterFormTab } from './auth/RegisterFormTab';
import { InstantDialog } from './common/InstantDialog';

const GOOGLE_CLIENT_ID =
  import.meta.env.VITE_GOOGLE_CLIENT_ID ||
  '206140766993-caova3o2u7mf54osrklq1d31p3ktq9v2.apps.googleusercontent.com';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function validateAuthFields(formData, isReg) {
  const email = String(formData.email || '').trim();
  const password = String(formData.password || '');

  if (isReg) {
    const name = String(formData.name || '').trim();
    const phone = String(formData.phone || '').trim();
    const confirmPassword = String(formData.confirmPassword || '');

    if (!name) return 'Full name is required';
    if (name.length < 2) return 'Full name must be at least 2 characters';
    if (name.length > 50) return 'Name cannot exceed 50 characters';
    if (!/^[a-zA-Z\s]+$/.test(name)) return 'Full name must contain letters and spaces only';

    if (!email) return 'Email is required';
    if (!EMAIL_REGEX.test(email)) return 'Please enter a valid email address';

    if (!phone) return 'Mobile number is required';
    const digits = phone.replace(/\D/g, '');
    if (!(digits.length === 10 || (digits.length === 12 && digits.startsWith('91')))) {
      return 'Please enter a valid 10-digit mobile number';
    }

    if (!password) return 'Password is required';
    if (password.length < 8) return 'Password must be at least 8 characters long';
    if (!confirmPassword) return 'Please confirm your password';
    if (password !== confirmPassword) return 'Passwords do not match';
    return null;
  }

  if (!email) return 'Email is required';
  if (!EMAIL_REGEX.test(email)) return 'Please enter a valid email address';
  if (!password) return 'Password is required';
  if (password.length < 8) return 'Password must be at least 8 characters long';
  return null;
}

export function LoginModal({ isOpen, onClose, initialRole = 'user', promptMessage = '' }) {
  const {
    user,
    isAuthenticated,
    login,
    register,
    loginWithGoogle,
    verifyLoginOtp,
    verifyRegisterOtp,
    resendOtp,
    updateUserSession,
  } = useAuth();

  const navigate = useNavigate();

  const handlePostAuthNavigation = async (authenticatedData, explicitRole) => {
    const effectiveRole = explicitRole || authenticatedData?.role || accountType;
    if (effectiveRole === 'host') {
      const email = authenticatedData?.email || formData.email.trim() || otpEmail.trim();
      let hasProp = Boolean(authenticatedData?.hasProperty);

      if (!hasProp && email) {
        try {
          const check = await adminAPI.getHostByEmail(email, { summary: 'true' });
          if (check?.hasProperty) {
            hasProp = true;
          }
        } catch {
          hasProp = false;
        }
      }

      let savedRedirect = '';
      if (typeof window !== 'undefined' && window.sessionStorage) {
        try {
          savedRedirect = window.sessionStorage.getItem('stayin_post_login_redirect') || '';
          if (savedRedirect) window.sessionStorage.removeItem('stayin_post_login_redirect');
        } catch {
          /* ignore */
        }
      }

      if (savedRedirect && savedRedirect.startsWith('/host')) {
        navigate(savedRedirect);
      } else if (hasProp) {
        navigate('/host/dashboard');
      } else {
        navigate('/host/upload');
      }
    }
  };

  const [accountType, setAccountType] = useState(initialRole);
  const [isRegisterMode, setIsRegisterMode] = useState(false);
  const [isForgotMode, setIsForgotMode] = useState(false);
  const [rememberDevice, setRememberDevice] = useState(true);

  const [managerInviteToken, setManagerInviteToken] = useState('');
  const [managerInviteInfo, setManagerInviteInfo] = useState(null);
  const [managerInviteLoading, setManagerInviteLoading] = useState(false);
  const [managerInviteError, setManagerInviteError] = useState('');
  const [managerInvitePassword, setManagerInvitePassword] = useState('');
  const [managerInviteName, setManagerInviteName] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    try {
      const params = new URLSearchParams(window.location.search || '');
      const tok = params.get('managerInvite');
      if (tok) {
        setManagerInviteToken(tok);
        setAccountType('host');
        setIsRegisterMode(false);
        setIsForgotMode(false);
        setManagerInviteLoading(true);
        setManagerInviteError('');
        managersAPI
          .getInviteInfo(tok)
          .then((res) => {
            if (res?.success) {
              setManagerInviteInfo(res);
              setManagerInviteName(res.managerName || '');
            } else {
              setManagerInviteError(res?.message || 'Invalid or expired manager invitation.');
            }
          })
          .catch((err) => {
            setManagerInviteError(err?.message || 'Invalid or expired manager invitation.');
          })
          .finally(() => setManagerInviteLoading(false));
      } else {
        setManagerInviteToken('');
        setManagerInviteInfo(null);
      }
    } catch {
      /* ignore */
    }
  }, [isOpen]);

  const handleAcceptManagerInvite = async (e) => {
    e.preventDefault();
    if (!managerInviteToken) return;
    setErrorMessage('');
    if (!managerInvitePassword || managerInvitePassword.length < 6) {
      setErrorMessage('Please enter a password (minimum 6 characters).');
      return;
    }
    setIsSubmitting(true);
    try {
      const res = await managersAPI.acceptInvite({
        token: managerInviteToken,
        password: managerInvitePassword,
        name: managerInviteName.trim() || undefined,
      });
      if (!res?.success || !res?.token) {
        setErrorMessage(res?.message || 'Could not accept manager invitation.');
        setIsSubmitting(false);
        return;
      }
      if (typeof updateUserSession === 'function') {
        updateUserSession(res.host || res.user, res.token);
      }
      try {
        const cleanUrl = new URL(window.location.href);
        cleanUrl.searchParams.delete('managerInvite');
        window.history.replaceState({}, '', cleanUrl.pathname + cleanUrl.search);
      } catch {
        /* ignore */
      }
      toast.success('Manager access activated!');
      setIsSubmitting(false);
      onClose();
      let managerRedirect = '';
      if (typeof window !== 'undefined' && window.sessionStorage) {
        try {
          managerRedirect = window.sessionStorage.getItem('stayin_post_login_redirect') || '';
          if (managerRedirect) window.sessionStorage.removeItem('stayin_post_login_redirect');
        } catch {
          /* ignore */
        }
      }
      navigate(managerRedirect && managerRedirect.startsWith('/host') ? managerRedirect : '/host/dashboard');
    } catch (err) {
      setErrorMessage(err?.message || 'Failed to accept invitation.');
      setIsSubmitting(false);
    }
  };

  // If already logged in with the requested role, auto-close the modal
  useEffect(() => {
    if (isOpen && isAuthenticated && user?.role === (initialRole || 'user')) {
      onClose();
    }
  }, [isOpen, isAuthenticated, user, initialRole, onClose]);

  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    confirmPassword: '',
  });

  const [forgotEmail, setForgotEmail] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [successMessage, setSuccessMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [showRegisterPassword, setShowRegisterPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

  // OTP Verification States
  const [isOtpMode, setIsOtpMode] = useState(false);
  const [otpPurpose, setOtpPurpose] = useState('login'); // 'login' | 'register'
  const [otpEmail, setOtpEmail] = useState('');
  const [otpDigits, setOtpDigits] = useState(['', '', '', '', '', '']);
  const [otpCountdown, setOtpCountdown] = useState(45);
  const [isResending, setIsResending] = useState(false);
  const [isVerifyingOtp, setIsVerifyingOtp] = useState(false);
  const otpInputRefs = useRef([]);

  const loginEmailRef = useRef(null);
  const registerNameRef = useRef(null);
  const viewportRef = useRef(null);
  const loginTabRef = useRef(null);
  const registerTabRef = useRef(null);
  const hasMeasuredHeightRef = useRef(false);
  const shouldReduceMotion = useReducedMotion();

  // Reset transient modal state cleanly when opening or switching initialRole
  const [prevModalSync, setPrevModalSync] = useState({ isOpen, initialRole });
  if (prevModalSync.isOpen !== isOpen || prevModalSync.initialRole !== initialRole) {
    setPrevModalSync({ isOpen, initialRole });
    if (isOpen) {
      setAccountType(initialRole || 'user');
      setErrorMessage('');
      setSuccessMessage('');
      setIsForgotMode(false);
      setIsRegisterMode(false);
      setIsOtpMode(false);
      setOtpDigits(['', '', '', '', '', '']);
    }
  }

  // Pre-warm remote backend in background once modal opens
  useEffect(() => {
    if (isOpen) {
      warmUpServer();
    }
  }, [isOpen]);

  // Measure active tab height directly on the viewport element so the shared card fits cleanly without cascading re-renders
  useLayoutEffect(() => {
    if (!isOpen) {
      hasMeasuredHeightRef.current = false;
      return;
    }

    const viewportEl = viewportRef.current;
    const activeEl = isRegisterMode ? registerTabRef.current : loginTabRef.current;
    if (!viewportEl || !activeEl) return;

    const applyHeight = () => {
      const nextHeight = activeEl.offsetHeight;
      if (nextHeight > 0) {
        viewportEl.style.height = `${nextHeight}px`;
      }
    };

    let rafId = null;
    if (!hasMeasuredHeightRef.current) {
      viewportEl.style.transition = 'none';
      applyHeight();
      hasMeasuredHeightRef.current = true;
      rafId = window.requestAnimationFrame(() => {
        if (viewportRef.current) {
          viewportRef.current.style.transition = '';
        }
      });
    } else {
      applyHeight();
    }

    let observer = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        applyHeight();
      });
      observer.observe(activeEl);
    }

    return () => {
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      if (observer) observer.disconnect();
    };
  }, [
    isOpen,
    isRegisterMode,
    isOtpMode,
    isForgotMode,
    accountType,
    errorMessage,
    successMessage,
    promptMessage,
  ]);

  // Escape key handler to close modal cleanly
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape' && isOpen) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, onClose]);

  const validateForm = (isReg = isRegisterMode) => {
    const errorMsg = validateAuthFields(formData, isReg);
    if (errorMsg) {
      toast.error(errorMsg);
      return false;
    }
    return true;
  };

  const handleInputChange = (field, value) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    if (errorMessage) setErrorMessage('');
    if (successMessage) setSuccessMessage('');
  };

  const handleNameChange = (val) => {
    const lettersOnly = val.replace(/[^a-zA-Z\s]/g, '');
    handleInputChange('name', lettersOnly);
  };

  // OTP Countdown timer
  useEffect(() => {
    if (!isOtpMode || otpCountdown <= 0) return;
    const interval = setInterval(() => {
      setOtpCountdown((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(interval);
  }, [isOtpMode, otpCountdown]);

  // Focus first OTP input when entering OTP mode
  useEffect(() => {
    if (isOtpMode) {
      setTimeout(() => {
        otpInputRefs.current[0]?.focus();
      }, 100);
    }
  }, [isOtpMode]);

  const handleOtpDigitChange = (index, value) => {
    const numericChar = value.replace(/\D/g, '').slice(-1);
    const updated = [...otpDigits];
    updated[index] = numericChar;
    setOtpDigits(updated);
    setErrorMessage('');

    if (numericChar && index < 5) {
      otpInputRefs.current[index + 1]?.focus();
    }

    const fullCode = updated.join('');
    if (fullCode.length === 6 && !updated.includes('')) {
      handleVerifyOtp(fullCode);
    }
  };

  const handleOtpKeyDown = (index, e) => {
    if (e.key === 'Backspace' && !otpDigits[index] && index > 0) {
      otpInputRefs.current[index - 1]?.focus();
    }
  };

  const handleOtpPaste = (e) => {
    e.preventDefault();
    const pasteData = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!pasteData) return;
    const updated = ['', '', '', '', '', ''];
    for (let i = 0; i < pasteData.length; i++) {
      updated[i] = pasteData[i];
    }
    setOtpDigits(updated);
    const nextIdx = Math.min(5, pasteData.length);
    otpInputRefs.current[nextIdx]?.focus();

    if (pasteData.length === 6) {
      handleVerifyOtp(pasteData);
    }
  };

  const handleVerifyOtp = async (codeToVerify) => {
    const fullCode = (codeToVerify || otpDigits.join('')).trim();
    if (fullCode.length !== 6) {
      setErrorMessage('Please enter all 6 digits of the verification code.');
      return;
    }

    setErrorMessage('');
    setIsVerifyingOtp(true);

    try {
      if (otpPurpose === 'register') {
        const res = await verifyRegisterOtp({
          email: otpEmail,
          otp: fullCode,
        });
        if (!res.success) {
          setErrorMessage(res.message || 'Verification failed. Please check your code.');
          setIsVerifyingOtp(false);
          return;
        }
        toast.success(`Welcome, ${formData.name.trim() || 'Guest'}!`);
        setIsVerifyingOtp(false);
        setIsOtpMode(false);
        onClose();
        handlePostAuthNavigation(res.data, accountType);
        return;
      }

      const res = await verifyLoginOtp({
        email: otpEmail,
        otp: fullCode,
        requiredRole: accountType,
      });
      if (!res.success) {
        setErrorMessage(res.message || 'Verification failed. Please check your code.');
        setIsVerifyingOtp(false);
        return;
      }
      toast.success(`Welcome, ${res.data?.name || 'User'}!`);
      setIsVerifyingOtp(false);
      setIsOtpMode(false);
      onClose();
      handlePostAuthNavigation(res.data, accountType);
    } catch (err) {
      setErrorMessage(err.message || 'Verification failed.');
      setIsVerifyingOtp(false);
    }
  };

  const handleResendOtp = async () => {
    if (otpCountdown > 0 || isResending) return;
    setIsResending(true);
    setErrorMessage('');

    const res = await resendOtp({
      email: otpEmail,
      purpose: otpPurpose,
      role: accountType,
    });

    setIsResending(false);
    if (!res.success) {
      setErrorMessage(res.message || 'Failed to resend code.');
      return;
    }

    toast.success('New code sent to email');
    setOtpCountdown(45);
    setOtpDigits(['', '', '', '', '', '']);
    otpInputRefs.current[0]?.focus();
  };

  const handleSubmit = async (e, isReg = isRegisterMode) => {
    e.preventDefault();
    setErrorMessage('');
    setSuccessMessage('');

    const isValid = validateForm(isReg);
    if (!isValid) return;

    setIsSubmitting(true);

    try {
      if (isReg) {
        const cleanDigits = formData.phone.replace(/\D/g, '').slice(-10);
        const formattedPhone = cleanDigits ? `+91 ${cleanDigits}` : '';
        const res = await register({
          name: formData.name.trim(),
          email: formData.email.trim(),
          phone: formattedPhone,
          password: formData.password,
          role: accountType,
        });
        if (!res.success) {
          const msg = res.message || 'Registration failed.';
          setErrorMessage(msg);
          setIsSubmitting(false);
          return;
        }
        if (res.requiresOtp) {
          setIsOtpMode(true);
          setOtpPurpose('register');
          setOtpEmail(res.email || formData.email.trim());
          setOtpCountdown(45);
          setOtpDigits(['', '', '', '', '', '']);
          setIsSubmitting(false);
          toast.success('Code sent to email');
          return;
        }
        toast.success(`Welcome, ${formData.name.trim() || 'Guest'}!`);
        setFormData({ name: '', email: '', phone: '', password: '', confirmPassword: '' });
        setIsSubmitting(false);
        onClose();
        handlePostAuthNavigation(res.data, accountType);
        return;
      }

      const res = await login({
        email: formData.email.trim(),
        password: formData.password,
        requiredRole: accountType,
      });
      if (!res.success) {
        let msg = res.message || 'Invalid email or password.';
        if (
          msg.toLowerCase().includes('account not found') ||
          msg.toLowerCase().includes('register first') ||
          msg.toLowerCase().includes('not registered')
        ) {
          msg = 'Account not Found. Register First.';
        }
        setErrorMessage(msg);
        setIsSubmitting(false);
        return;
      }

      if (res.requiresOtp) {
        setIsOtpMode(true);
        setOtpPurpose('login');
        setOtpEmail(res.email || formData.email.trim());
        setOtpCountdown(45);
        setOtpDigits(['', '', '', '', '', '']);
        setIsSubmitting(false);
        toast.success('Security code sent');
        return;
      }

      toast.success(`Welcome, ${res.data?.name || 'User'}!`);
      setFormData({ name: '', email: '', phone: '', password: '', confirmPassword: '' });
      setSuccessMessage('');
      setIsSubmitting(false);
      onClose();
      handlePostAuthNavigation(res.data, accountType);
    } catch (err) {
      let msg = err.message || 'Invalid Credentials';
      if (
        msg.toLowerCase().includes('account not found') ||
        msg.toLowerCase().includes('register first') ||
        msg.toLowerCase().includes('not registered')
      ) {
        msg = 'Account not Found. Register First.';
      } else if (msg === 'Failed to fetch' || msg.includes('Failed to fetch')) {
        msg = 'Server connection error. Please ensure the backend is running.';
      }
      setErrorMessage(msg);
      setIsSubmitting(false);
    }
  };

  const handleGoogleSuccess = async (credentialResponse) => {
    if (!credentialResponse?.credential) {
      toast.error('Google Sign-In failed: No credential received.');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage('');
    try {
      const res = await loginWithGoogle({
        credential: credentialResponse.credential,
        role: accountType,
      });

      if (!res.success) {
        let msg = res.message || 'Google sign-in failed.';
        if (
          msg.toLowerCase().includes('account not found') ||
          msg.toLowerCase().includes('register first') ||
          msg.toLowerCase().includes('not registered')
        ) {
          msg = 'Account not Found. Register First.';
        }
        setErrorMessage(msg);
        setIsSubmitting(false);
        return;
      }

      toast.success(`Welcome, ${res.data?.name || 'User'}!`);
      setFormData({ name: '', email: '', phone: '', password: '', confirmPassword: '' });
      setIsSubmitting(false);
      onClose();
      handlePostAuthNavigation(res.data, accountType);
    } catch (err) {
      const msg = err.message || 'Google sign-in error';
      setErrorMessage(msg);
      setIsSubmitting(false);
    }
  };

  const handleGoogleError = () => {
    toast.error('Google sign-in cancelled');
  };

  const handleForgotPasswordSubmit = async (e) => {
    e.preventDefault();
    if (!forgotEmail.trim()) {
      toast.error('Enter your email address');
      return;
    }

    setIsSubmitting(true);
    setErrorMessage('');
    setSuccessMessage('');

    try {
      const res = await authAPI.forgotPassword({
        email: forgotEmail.trim(),
        role: accountType,
      });

      const successMsg = res.message || `A temporary password has been sent to ${forgotEmail}.`;
      setSuccessMessage(successMsg);
      toast.success(successMsg);
      setIsSubmitting(false);
      setFormData((prev) => ({ ...prev, email: forgotEmail.trim() }));
      setTimeout(() => {
        setIsForgotMode(false);
      }, 2500);
    } catch (err) {
      const msg = err.message || 'Failed to send reset password.';
      setErrorMessage(msg);
      setIsSubmitting(false);
    }
  };

  const switchMode = (toRegister) => {
    setIsForgotMode(false);
    if (toRegister === isRegisterMode) return;
    setIsRegisterMode(toRegister);
    setErrorMessage('');
    setSuccessMessage('');
  };

  if (!isOpen) return null;

  return (
    <InstantDialog
      label={isRegisterMode ? 'Create Account' : 'Sign In'}
      onDismiss={onClose}
      className="w-[calc(100%-1.5rem)] max-w-[420px] max-h-[92dvh] overflow-y-auto overscroll-contain"
      backdrop="backdrop:bg-[#121418]/60 backdrop:backdrop-blur-xs"
    >
      {/* Modal Container */}
      <div
        className="relative w-full flex flex-col items-center z-10 text-slate-800 antialiased select-none py-1"
        data-purpose="mobile-viewport"
        onClick={(e) => e.stopPropagation()}
      >
            {/* Header Capsule Bar */}
            <header className="relative z-30 pb-3 sm:pb-3.5 flex flex-col items-center shrink-0">
              {isOtpMode ? (
                <div className="py-2.5 px-6 sm:py-3 sm:px-8 rounded-full text-base sm:text-lg font-bold bg-white text-[#1f1b16] shadow-xl border-2 border-slate-200 flex items-center gap-2">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse" />
                  <span>Email Verification</span>
                </div>
              ) : !isForgotMode ? (
                <nav
                  aria-label="Portal Mode Selection"
                  className="p-1 rounded-full grid grid-cols-2 items-center shadow-2xl bg-white border-2 border-slate-200/90"
                >
                  {/* Login Pill */}
                  <button
                    type="button"
                    onClick={() => switchMode(false)}
                    className={`relative py-2.5 px-7 sm:py-3 sm:px-9 rounded-full text-[15px] sm:text-base font-bold tracking-tight transition-all duration-200 cursor-pointer z-10 select-none text-center ${
                      !isRegisterMode ? 'text-white' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {!isRegisterMode && (
                      <motion.div
                        layoutId="portalModeActivePill"
                        className="absolute inset-0 rounded-full bg-slate-900 shadow-md z-0 pointer-events-none"
                        transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
                      />
                    )}
                    <span className="relative z-10">Login</span>
                  </button>

                  {/* Register Pill */}
                  <button
                    type="button"
                    onClick={() => switchMode(true)}
                    className={`relative py-2.5 px-7 sm:py-3 sm:px-9 rounded-full text-[15px] sm:text-base font-bold tracking-tight transition-all duration-200 cursor-pointer z-10 select-none text-center ${
                      isRegisterMode ? 'text-white' : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {isRegisterMode && (
                      <motion.div
                        layoutId="portalModeActivePill"
                        className="absolute inset-0 rounded-full bg-slate-900 shadow-md z-0 pointer-events-none"
                        transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
                      />
                    )}
                    <span className="relative z-10">Register</span>
                  </button>
                </nav>
              ) : (
                <div className="py-3 px-8 sm:py-3.5 sm:px-10 rounded-full text-base sm:text-lg font-bold bg-white text-[#1f1b16] shadow-xl border-2 border-slate-200">
                  Password Recovery
                </div>
              )}
            </header>

            {/* Single Unified Card Surface (shadow sits directly on the modal backdrop with zero clipping) */}
            <div className="relative w-full rounded-[30px] sm:rounded-[32px] border border-slate-200/90 bg-white shadow-[0_20px_50px_rgba(0,0,0,0.22)] overflow-hidden">
              {managerInviteToken ? (
                <div className="p-6 sm:p-7 space-y-4">
                  <div className="text-center space-y-1">
                    <span className="inline-flex items-center px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      Property Manager Invitation
                    </span>
                    <h3 className="text-lg font-extrabold text-slate-900">
                      {managerInviteInfo?.propertyName || 'Stay In Property'}
                    </h3>
                    {managerInviteInfo?.hostName && (
                      <p className="text-xs text-slate-500">
                        Invited by <span className="font-semibold text-slate-700">{managerInviteInfo.hostName}</span>
                      </p>
                    )}
                  </div>

                  {managerInviteLoading ? (
                    <p className="text-center text-sm text-slate-500 py-4">Verifying invitation link...</p>
                  ) : managerInviteError ? (
                    <div className="space-y-3 text-center py-2">
                      <p className="text-sm text-rose-600 font-medium">{managerInviteError}</p>
                      <button
                        type="button"
                        onClick={() => {
                          setManagerInviteToken('');
                          try {
                            const cleanUrl = new URL(window.location.href);
                            cleanUrl.searchParams.delete('managerInvite');
                            window.history.replaceState({}, '', cleanUrl.pathname + cleanUrl.search);
                          } catch {
                            /* ignore */
                          }
                        }}
                        className="px-4 py-2 rounded-full text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200 cursor-pointer"
                      >
                        Back to Login
                      </button>
                    </div>
                  ) : (
                    <form onSubmit={handleAcceptManagerInvite} className="space-y-3.5">
                      <div className="rounded-xl bg-slate-50 border border-slate-200 px-3.5 py-2.5 text-xs text-slate-600">
                        <div>
                          <span className="font-semibold text-slate-800">Email:</span>{' '}
                          {managerInviteInfo?.managerEmail}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          {managerInviteInfo?.hasExistingAccount
                            ? 'Enter your existing Host account password to link this property.'
                            : 'Create a password (min 6 chars) to activate your Host/Manager account.'}
                        </div>
                      </div>

                      {!managerInviteInfo?.hasExistingAccount && (
                        <input
                          type="text"
                          value={managerInviteName}
                          onChange={(e) => setManagerInviteName(e.target.value)}
                          placeholder="Your Full Name"
                          className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-slate-900"
                        />
                      )}

                      <input
                        type="password"
                        required
                        minLength={6}
                        value={managerInvitePassword}
                        onChange={(e) => setManagerInvitePassword(e.target.value)}
                        placeholder={managerInviteInfo?.hasExistingAccount ? 'Existing Account Password *' : 'Create Password (min 6 chars) *'}
                        className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 text-sm focus:outline-none focus:border-slate-900"
                      />

                      {errorMessage && (
                        <p className="text-xs text-rose-600 font-medium text-center">{errorMessage}</p>
                      )}

                      <button
                        type="submit"
                        disabled={isSubmitting}
                        className="w-full py-3 rounded-full bg-slate-900 text-white text-sm font-bold hover:bg-black transition-all cursor-pointer disabled:opacity-50"
                      >
                        {isSubmitting ? 'Activating Access...' : 'Verify & Open Dashboard'}
                      </button>
                    </form>
                  )}
                </div>
              ) : (
              <div
                ref={viewportRef}
                className="w-full overflow-hidden transition-[height] duration-[380ms] ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none"
              >
                <motion.div
                  className="flex w-[200%] items-start will-change-transform"
                  animate={{ x: isRegisterMode ? '-50%' : '0%' }}
                  transition={{
                    duration: shouldReduceMotion ? 0 : 0.45,
                    ease: [0.16, 1, 0.3, 1],
                  }}
                >
                  {/* TAB 1: LOGIN */}
                  <LoginFormTab
                    tabRef={loginTabRef}
                    isRegisterMode={isRegisterMode}
                    isOtpMode={isOtpMode}
                    otpPurpose={otpPurpose}
                    isForgotMode={isForgotMode}
                    setIsForgotMode={setIsForgotMode}
                    accountType={accountType}
                    setAccountType={setAccountType}
                    promptMessage={promptMessage}
                    errorMessage={errorMessage}
                    setErrorMessage={setErrorMessage}
                    successMessage={successMessage}
                    setSuccessMessage={setSuccessMessage}
                    forgotEmail={forgotEmail}
                    setForgotEmail={setForgotEmail}
                    formData={formData}
                    handleInputChange={handleInputChange}
                    showLoginPassword={showLoginPassword}
                    setShowLoginPassword={setShowLoginPassword}
                    rememberDevice={rememberDevice}
                    setRememberDevice={setRememberDevice}
                    isSubmitting={isSubmitting}
                    handleSubmit={handleSubmit}
                    handleForgotPasswordSubmit={handleForgotPasswordSubmit}
                    handleGoogleSuccess={handleGoogleSuccess}
                    handleGoogleError={handleGoogleError}
                    GOOGLE_CLIENT_ID={GOOGLE_CLIENT_ID}
                    loginEmailRef={loginEmailRef}
                    otpEmail={otpEmail}
                    otpDigits={otpDigits}
                    otpCountdown={otpCountdown}
                    isResending={isResending}
                    isVerifyingOtp={isVerifyingOtp}
                    handleVerifyOtp={handleVerifyOtp}
                    handleResendOtp={handleResendOtp}
                    handleOtpDigitChange={handleOtpDigitChange}
                    handleOtpKeyDown={handleOtpKeyDown}
                    handleOtpPaste={handleOtpPaste}
                    otpInputRefs={otpInputRefs}
                    setIsOtpMode={setIsOtpMode}
                  />

                  {/* TAB 2: REGISTER */}
                  <RegisterFormTab
                    tabRef={registerTabRef}
                    isRegisterMode={isRegisterMode}
                    isOtpMode={isOtpMode}
                    otpPurpose={otpPurpose}
                    accountType={accountType}
                    setAccountType={setAccountType}
                    errorMessage={errorMessage}
                    setErrorMessage={setErrorMessage}
                    successMessage={successMessage}
                    formData={formData}
                    handleInputChange={handleInputChange}
                    handleNameChange={handleNameChange}
                    showRegisterPassword={showRegisterPassword}
                    setShowRegisterPassword={setShowRegisterPassword}
                    showConfirmPassword={showConfirmPassword}
                    setShowConfirmPassword={setShowConfirmPassword}
                    isSubmitting={isSubmitting}
                    handleSubmit={handleSubmit}
                    handleGoogleSuccess={handleGoogleSuccess}
                    handleGoogleError={handleGoogleError}
                    GOOGLE_CLIENT_ID={GOOGLE_CLIENT_ID}
                    registerNameRef={registerNameRef}
                    otpEmail={otpEmail}
                    otpDigits={otpDigits}
                    otpCountdown={otpCountdown}
                    isResending={isResending}
                    isVerifyingOtp={isVerifyingOtp}
                    handleVerifyOtp={handleVerifyOtp}
                    handleResendOtp={handleResendOtp}
                    handleOtpDigitChange={handleOtpDigitChange}
                    handleOtpKeyDown={handleOtpKeyDown}
                    handleOtpPaste={handleOtpPaste}
                    otpInputRefs={otpInputRefs}
                    setIsOtpMode={setIsOtpMode}
                  />
                </motion.div>
              </div>
              )}
            </div>
      </div>
    </InstantDialog>
  );
}

export default LoginModal;
