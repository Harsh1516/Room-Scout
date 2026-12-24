import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { User } from '../models/User.js';
import { Host } from '../models/Host.js';
import { Stay } from '../models/Stay.js';
import { Booking } from '../models/Booking.js';
import { Payment } from '../models/Payment.js';
import { Wishlist } from '../models/Wishlist.js';
import { generateToken } from '../middleware/authMiddleware.js';
import { sendPasswordResetEmail, testEmailConnection, sendEmailVerificationOtp } from '../services/emailService.js';
import { EmailOtp } from '../models/EmailOtp.js';
import { uploadSecureImage, validateImageString, resolveAuthorizedAadharUrl } from '../utils/imageSecurity.js';

const resolveUserAadharPreview = (rawAadhar) =>
  rawAadhar ? resolveAuthorizedAadharUrl(rawAadhar, { ttlSeconds: 3600 }) : '';
import { invalidateStayCache } from '../utils/stayCache.js';
import { OAuth2Client } from 'google-auth-library';

// Generate random 6-digit OTP for email verification
function generate6DigitOtp() {
  return Math.floor(100000 + Math.random() * 900000).toString();
}

// Generate random 10-character password
function generateRandom10DigitPassword() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$';
  const uppers = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lowers = 'abcdefghijkmnopqrstuvwxyz';
  const digits = '23456789';
  let password = '';
  password += uppers[Math.floor(Math.random() * uppers.length)];
  password += lowers[Math.floor(Math.random() * lowers.length)];
  password += digits[Math.floor(Math.random() * digits.length)];
  for (let i = 3; i < 10; i++) {
    password += chars[Math.floor(Math.random() * chars.length)];
  }
  return password.split('').sort(() => 0.5 - Math.random()).join('');
}

// Atomically check attempt limits and consume a valid EmailOtp record without brute-force races
async function verifyAndConsumeEmailOtp(cleanEmail, cleanOtp, purpose) {
  const now = new Date();
  const otpRecord = await EmailOtp.findOneAndUpdate(
    {
      email: cleanEmail,
      purpose,
      expiresAt: { $gt: now },
      attempts: { $lt: 5 },
    },
    { $inc: { attempts: 1 } },
    { new: false }
  );

  if (!otpRecord) {
    const maxedOut = await EmailOtp.findOneAndDelete({
      email: cleanEmail,
      purpose,
      expiresAt: { $gt: now },
      attempts: { $gte: 5 },
    });
    if (maxedOut) {
      return {
        errorStatus: 429,
        errorMessage: 'Too many incorrect attempts. Please request a new verification code.',
      };
    }
    return {
      errorStatus: 400,
      errorMessage: 'Verification code has expired or is invalid. Please request a new code.',
    };
  }

  if (otpRecord.otp !== cleanOtp) {
    if ((otpRecord.attempts || 0) + 1 >= 5) {
      await EmailOtp.deleteOne({ _id: otpRecord._id });
    }
    return {
      errorStatus: 400,
      errorMessage: 'Incorrect verification code. Please check your email and try again.',
    };
  }

  const consumed = await EmailOtp.findOneAndDelete({ _id: otpRecord._id, otp: cleanOtp });
  if (!consumed) {
    return {
      errorStatus: 400,
      errorMessage: 'Verification code has expired or is invalid. Please request a new code.',
    };
  }

  return { otpRecord: consumed };
}

// Issue httpOnly, Secure cookie
function setAuthCookie(res, token) {
  try {
    const isProduction = process.env.NODE_ENV === 'production';
    res.cookie('stayin_token', token, {
      httpOnly: true,
      secure: isProduction,
      sameSite: isProduction ? 'none' : 'lax',
      maxAge: 7 * 24 * 60 * 60 * 1000,
      path: '/',
    });
  } catch (err) {
    console.warn('Cookie set error:', err.message);
  }
}

// @desc    Send 6-digit OTP to email for new user/host registration
// @route   POST /api/auth/send-register-otp
// @access  Public
export const sendRegisterOtp = async (req, res, next) => {
  try {
    const { name, email, password, phone, role } = req.body;

    if (!name || !email || !password) {
      return res.status(400).json({ message: 'Name, email, and password are required.' });
    }

    const cleanEmail = email.toLowerCase().trim();
    const cleanRole = role === 'host' ? 'host' : 'user';

    const userExists = await User.findOne({ email: cleanEmail });
    const hostExists = await Host.findOne({ email: cleanEmail });

    if (userExists) {
      return res.status(400).json({
        message: 'An account with this email is already registered as a Guest. Please login.',
      });
    }
    if (hostExists) {
      return res.status(400).json({
        message: 'An account with this email is already registered as a Host. Please login.',
      });
    }

    const otp = generate6DigitOtp();
    const hashedPassword = await bcrypt.hash(password, 10);
    await EmailOtp.deleteMany({ email: cleanEmail, purpose: 'register' });
    await EmailOtp.create({
      email: cleanEmail,
      otp,
      purpose: 'register',
      role: cleanRole,
      tempData: {
        name: name.trim(),
        email: cleanEmail,
        password: hashedPassword,
        phone: phone ? phone.trim() : '',
        role: cleanRole,
      },
      expiresAt: new Date(Date.now() + 10 * 60 * 1000),
    });

    const emailResult = await sendEmailVerificationOtp({
      to: cleanEmail,
      name: name.trim(),
      otp,
      purpose: 'Registration',
      role: cleanRole,
    });

    if (!emailResult?.success) {
      await EmailOtp.deleteMany({ email: cleanEmail, purpose: 'register' });
      return res.status(503).json({
        success: false,
        emailDeliveryFailed: true,
        message: 'Could not send verification email right now. Please try again shortly or use Sign up with Google.',
      });
    }

    return res.status(200).json({
      success: true,
      requiresOtp: true,
      email: cleanEmail,
      message: `A 6-digit verification code has been sent to ${cleanEmail}.`,
    });
  } catch (error) {
    console.error('Send Register OTP Error:', error);
    return next(error);
  }
};

// @desc    Verify 6-digit OTP and complete new user/host registration
// @route   POST /api/auth/verify-register-otp
// @access  Public
export const verifyRegisterOtp = async (req, res, next) => {
  try {
    const { email, otp } = req.body;

    if (!email || !otp) {
      return res.status(400).json({ message: 'Email and 6-digit verification code are required.' });
    }

    const cleanEmail = email.toLowerCase().trim();
    const cleanOtp = otp.toString().trim();

    const { otpRecord, errorStatus, errorMessage } = await verifyAndConsumeEmailOtp(cleanEmail, cleanOtp, 'register');
    if (errorStatus) {
      return res.status(errorStatus).json({ message: errorMessage });
    }

    const { name, password, phone, role } = otpRecord.tempData || {};
    if (!name || !password) {
      return res.status(400).json({
        message: 'Registration session expired. Please re-enter your registration details.',
      });
    }

    const cleanRole = role === 'host' ? 'host' : 'user';
    const avatar = name.trim().slice(0, 2).toUpperCase();

    const userExists = await User.findOne({ email: cleanEmail });
    const hostExists = await Host.findOne({ email: cleanEmail });
    if (userExists || hostExists) {
      await EmailOtp.deleteOne({ _id: otpRecord._id });
      return res.status(400).json({
        message: 'An account with this email was already registered. Please login.',
      });
    }

    let authenticatedAccount = null;
    let token = null;

    if (cleanRole === 'host') {
      const userDoc = await User.create({
        name: name.trim(),
        email: cleanEmail,
        password,
        phone: phone ? phone.trim() : '',
        role: 'host',
        avatar,
        isEmailVerified: true,
      });

      const hostDoc = await Host.create({
        name: name.trim(),
        email: cleanEmail,
        password,
        phone: phone ? phone.trim() : '',
        role: 'host',
        avatar,
        status: 'Pending Approval',
        accountId: userDoc._id,
        isEmailVerified: true,
      });

      userDoc.hostId = hostDoc._id;
      await userDoc.save();

      token = await hostDoc.generateToken();
      authenticatedAccount = {
        _id: hostDoc._id,
        id: hostDoc._id.toString(),
        name: hostDoc.name,
        email: hostDoc.email,
        phone: hostDoc.phone,
        avatar: hostDoc.avatar,
        role: 'host',
        status: hostDoc.status,
        hasPassword: true,
        isEmailVerified: true,
      };
    } else {
      const userDoc = await User.create({
        name: name.trim(),
        email: cleanEmail,
        password,
        phone: phone ? phone.trim() : '',
        role: 'user',
        avatar,
        isEmailVerified: true,
      });

      token = await userDoc.generateToken();
      authenticatedAccount = {
        _id: userDoc._id,
        id: userDoc._id.toString(),
        name: userDoc.name,
        email: userDoc.email,
        phone: userDoc.phone,
        avatar: userDoc.avatar,
        role: 'user',
        hasPassword: true,
        isEmailVerified: true,
      };
    }

    await EmailOtp.deleteOne({ _id: otpRecord._id });
    setAuthCookie(res, token);

    return res.status(201).json({
      ...authenticatedAccount,
      token,
      message: 'Email verified and account registered successfully!',
    });
  } catch (error) {
    console.error('Verify Register OTP Error:', error);
    return next(error);
  }
};

// @desc    Register a new user or host (Strict collection separation & OTP integration)
// @route   POST /api/auth/register
// @access  Public
export const registerUser = async (req, res, next) => {
  if (req.body && req.body.otp) {
    return verifyRegisterOtp(req, res, next);
  }
  return sendRegisterOtp(req, res, next);
};

async function buildLoginSessionPayload(account, resolvedRole) {
  const isHost = resolvedRole === 'host' || account.role === 'host';
  let hasProperty = false;
  if (isHost) {
    try {
      const stayExists = await Stay.findOne({ hostId: account._id }).select('_id').lean();
      hasProperty = Boolean(stayExists);
    } catch {
      hasProperty = false;
    }
  }

  const token = await account.generateToken();
  const authenticatedAccount = {
    _id: account._id.toString(),
    id: account._id.toString(),
    name: account.name,
    email: account.email,
    phone: account.phone || '',
    avatar: account.avatar || (isHost ? 'HO' : 'US'),
    ...(isHost ? {} : { aadharPhoto: resolveUserAadharPreview(account.aadharPhoto) }),
    role: isHost ? 'host' : (account.role || 'user'),
    ...(isHost ? { status: account.status, hasProperty } : {}),
    authProvider: account.authProvider || 'local',
    hasPassword: true,
    isEmailVerified: Boolean(account.isEmailVerified ?? true),
  };

  return { token, authenticatedAccount };
}

// @desc    Authenticate user/host directly with email and password (OTP is verified at registration)
// @route   POST /api/auth/login
// @access  Public
export const loginUser = async (req, res, next) => {
  try {
    const { email, password, requiredRole, role, otp } = req.body;
    const targetRole = requiredRole || role || null;
    const cleanEmail = (email || '').toLowerCase().trim();

    if (!cleanEmail || !password) {
      return res.status(400).json({ message: 'Email and password are required.' });
    }

    let account = null;
    let detectedRole = 'user';

    if (targetRole === 'host') {
      account = await Host.findOne({ email: cleanEmail }).select('+password');
      detectedRole = 'host';
      if (!account) {
        const isUserAccount = await User.findOne({ email: cleanEmail });
        if (isUserAccount) {
          return res.status(403).json({
            message: 'This email belongs to a Student/Guest account. Guests must log in through the Search tab only.',
          });
        }
        return res.status(404).json({ message: 'Account not Found. Register First.' });
      }
    } else if (targetRole === 'user') {
      account = await User.findOne({ email: cleanEmail }).select('+password');
      detectedRole = 'user';
      if (!account) {
        const isHostAccount = await Host.findOne({ email: cleanEmail });
        if (isHostAccount) {
          return res.status(403).json({
            message: 'This email belongs to a Property Host account. Hosts must log in through the Upload tab only.',
          });
        }
        return res.status(404).json({ message: 'Account not Found. Register First.' });
      }
    } else {
      account = await User.findOne({ email: cleanEmail }).select('+password');
      detectedRole = 'user';
      if (!account) {
        account = await Host.findOne({ email: cleanEmail }).select('+password');
        detectedRole = 'host';
      }
      if (!account) {
        return res.status(404).json({ message: 'Account not Found. Register First.' });
      }
    }

    if (!account.password) {
      return res.status(400).json({
        message: 'This account was registered through Google Sign-In and has no password yet. Please log in with Google, or set a password in your account settings.',
      });
    }

    const isMatch = await account.matchPassword(password);
    if (!isMatch) {
      return res.status(401).json({ message: 'Invalid password' });
    }

    // If OTP was explicitly provided in the login body, verify it directly
    if (otp) {
      return verifyLoginOtp(req, res, next);
    }

    const loginRole = targetRole || account.role || detectedRole;
    const { token, authenticatedAccount } = await buildLoginSessionPayload(account, loginRole);
    setAuthCookie(res, token);

    return res.status(200).json({
      ...authenticatedAccount,
      token,
      message: 'Login successful!',
    });
  } catch (error) {
    console.error('Login Error:', error);
    return next(error);
  }
};

// @desc    Verify 6-digit OTP for login and issue token
// @route   POST /api/auth/verify-login-otp
// @access  Public
export const verifyLoginOtp = async (req, res, next) => {
  try {
    const { email, otp, requiredRole, role } = req.body;
    const targetRole = requiredRole || role || null;
    const cleanEmail = (email || '').toLowerCase().trim();
    const cleanOtp = (otp || '').toString().trim();

    if (!cleanEmail || !cleanOtp) {
      return res.status(400).json({ message: 'Email and 6-digit verification code are required.' });
    }

    const { otpRecord, errorStatus, errorMessage } = await verifyAndConsumeEmailOtp(cleanEmail, cleanOtp, 'login');
    if (errorStatus) {
      return res.status(errorStatus).json({ message: errorMessage });
    }

    let authenticatedAccount = null;
    let token = null;

    if (targetRole === 'host' || otpRecord.role === 'host') {
      const host = await Host.findOne({ email: cleanEmail });
      if (!host) {
        return res.status(404).json({ message: 'Host account not found.' });
      }
      host.isEmailVerified = true;
      await host.save();

      let hasProperty = false;
      try {
        const stayExists = await Stay.findOne({ hostId: host._id }).select('_id').lean();
        hasProperty = Boolean(stayExists);
      } catch {
        hasProperty = false;
      }

      token = await host.generateToken();
      authenticatedAccount = {
        _id: host._id.toString(),
        id: host._id.toString(),
        name: host.name,
        email: host.email,
        phone: host.phone || '',
        avatar: host.avatar || 'HO',
        role: 'host',
        status: host.status,
        hasProperty,
        hasPassword: true,
        isEmailVerified: true,
      };
    } else if (targetRole === 'user' || otpRecord.role === 'user') {
      const user = await User.findOne({ email: cleanEmail });
      if (!user) {
        return res.status(404).json({ message: 'User account not found.' });
      }
      user.isEmailVerified = true;
      await user.save();

      token = await user.generateToken();
      authenticatedAccount = {
        _id: user._id.toString(),
        id: user._id.toString(),
        name: user.name,
        email: user.email,
        phone: user.phone || '',
        avatar: user.avatar || 'US',
        aadharPhoto: resolveUserAadharPreview(user.aadharPhoto),
        role: user.role || 'user',
        hasPassword: true,
        isEmailVerified: true,
      };
    } else {
      let account = await User.findOne({ email: cleanEmail });
      let detectedRole = 'user';
      if (!account) {
        account = await Host.findOne({ email: cleanEmail });
        detectedRole = 'host';
      }
      if (!account) {
        return res.status(404).json({ message: 'Account not found.' });
      }
      account.isEmailVerified = true;
      await account.save();

      token = await account.generateToken();
      authenticatedAccount = {
        _id: account._id.toString(),
        id: account._id.toString(),
        name: account.name,
        email: account.email,
        phone: account.phone || '',
        avatar: account.avatar || (detectedRole === 'host' ? 'HO' : 'US'),
        ...(detectedRole === 'user' ? { aadharPhoto: resolveUserAadharPreview(account.aadharPhoto) } : {}),
        role: account.role || detectedRole,
        status: account.status,
        authProvider: account.authProvider || 'local',
        hasPassword: true,
        isEmailVerified: true,
      };
    }

    await EmailOtp.deleteOne({ _id: otpRecord._id });
    setAuthCookie(res, token);

    return res.json({
      ...authenticatedAccount,
      token,
      message: 'Login successful!',
    });
  } catch (error) {
    console.error('Verify Login OTP Error:', error);
    return next(error);
  }
};

// @desc    Resend fresh 6-digit OTP code to email
// @route   POST /api/auth/resend-otp
// @access  Public
export const resendOtp = async (req, res, next) => {
  try {
    const { email, purpose, role } = req.body;
    const cleanEmail = (email || '').toLowerCase().trim();

    if (!cleanEmail || !purpose) {
      return res.status(400).json({ message: 'Email and purpose are required.' });
    }

    const otp = generate6DigitOtp();

    if (purpose === 'register') {
      const existingRecord = await EmailOtp.findOne({ email: cleanEmail, purpose: 'register' });
      if (!existingRecord) {
        return res.status(400).json({
          message: 'No pending registration found for this email. Please fill out the registration form again.',
        });
      }

      existingRecord.otp = otp;
      existingRecord.attempts = 0;
      existingRecord.expiresAt = new Date(Date.now() + 10 * 60 * 1000);
      await existingRecord.save();

      const emailResult = await sendEmailVerificationOtp({
        to: cleanEmail,
        name: existingRecord.tempData?.name || 'Guest',
        otp,
        purpose: 'Registration',
        role: existingRecord.tempData?.role || 'user',
      });

      if (!emailResult?.success) {
        return res.status(503).json({
          success: false,
          emailDeliveryFailed: true,
          message: 'Could not resend verification email right now. Please try again shortly.',
        });
      }

      return res.json({
        success: true,
        message: `A fresh 6-digit verification code has been sent to ${cleanEmail}.`,
      });
    }

    if (purpose === 'login') {
      let account = await User.findOne({ email: cleanEmail });
      let detectedRole = 'user';
      if (!account) {
        account = await Host.findOne({ email: cleanEmail });
        detectedRole = 'host';
      }
      if (!account) {
        return res.status(404).json({ message: 'Account not found. Please register first.' });
      }

      await EmailOtp.deleteMany({ email: cleanEmail, purpose: 'login' });
      await EmailOtp.create({
        email: cleanEmail,
        otp,
        purpose: 'login',
        userId: account._id,
        role: role || account.role || detectedRole,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000),
      });

      const emailResult = await sendEmailVerificationOtp({
        to: cleanEmail,
        name: account.name,
        otp,
        purpose: 'Login',
        role: role || account.role || detectedRole,
      });

      if (!emailResult?.success) {
        await EmailOtp.deleteMany({ email: cleanEmail, purpose: 'login' });
        return res.status(503).json({
          success: false,
          emailDeliveryFailed: true,
          message: 'Could not resend login verification email right now. Please try again shortly.',
        });
      }

      return res.json({
        success: true,
        message: `A fresh 6-digit verification code has been sent to ${cleanEmail}.`,
      });
    }

    return res.status(400).json({ message: 'Invalid OTP purpose specified.' });
  } catch (error) {
    console.error('Resend OTP Error:', error);
    return next(error);
  }
};

const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

// @desc    Authenticate with Google OAuth ID Token
// @route   POST /api/auth/google
// @access  Public
export const googleAuth = async (req, res, next) => {
  try {
    const { credential, accessToken, role } = req.body;
    const targetRole = role === 'host' ? 'host' : 'user';

    if (!credential && !accessToken) {
      return res.status(400).json({ message: 'Google credential or access token is required.' });
    }

    const clientId = process.env.GOOGLE_CLIENT_ID;
    if (!clientId) {
      return res.status(500).json({ message: 'GOOGLE_CLIENT_ID environment variable is missing on server.' });
    }

    // Verify Google ID Token or Access Token
    let payload;
    try {
      if (credential) {
        const ticket = await googleClient.verifyIdToken({
          idToken: credential,
          audience: clientId,
        });
        payload = ticket.getPayload();
      } else {
        const userInfoRes = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        if (!userInfoRes.ok) {
          return res.status(401).json({ message: 'Invalid or expired Google access token.' });
        }
        payload = await userInfoRes.json();
      }
    } catch (err) {
      console.error('Google token verification error:', err.message);
      return res.status(401).json({ message: 'Invalid or expired Google token.' });
    }

    if (!payload || !payload.email) {
      return res.status(400).json({ message: 'Unable to retrieve verified email from Google.' });
    }

    if (payload.email_verified !== true && payload.verified_email !== true) {
      return res.status(403).json({ message: 'Google account email must be verified before signing in.' });
    }

    const googleEmail = payload.email.toLowerCase().trim();
    const googleId = payload.sub;
    const name = payload.name || payload.given_name || 'Stay In User';
    const avatar = payload.picture || (targetRole === 'host' ? 'HO' : 'US');

    let authenticatedAccount = null;
    let token = null;

    if (targetRole === 'host') {
      // Prevent cross-role collision: Guest accounts cannot login as Host
      const existingUser = await User.findOne({ email: googleEmail });
      if (existingUser) {
        return res.status(403).json({
          message: 'This Google account is already registered as a Student/Guest account. Hosts must use a separate host email.',
        });
      }

      let host = await Host.findOne({ $or: [{ googleId }, { email: googleEmail }] }).select('+password');
      if (!host) {
        // Register new Host with Google
        host = await Host.create({
          name,
          email: googleEmail,
          googleId,
          authProvider: 'google',
          avatar,
          role: 'host',
          status: 'Pending Approval',
          isEmailVerified: true,
        });
      } else {
        let changed = false;
        if (!host.googleId) {
          host.googleId = googleId;
          changed = true;
        }
        if (payload.picture && (!host.avatar || host.avatar === 'HO')) {
          host.avatar = payload.picture;
          changed = true;
        }
        if (!host.isEmailVerified) {
          host.isEmailVerified = true;
          changed = true;
        }
        if (changed) {
          await host.save();
        }
      }

      let hasProperty = false;
      try {
        const stayExists = await Stay.findOne({ hostId: host._id }).select('_id').lean();
        hasProperty = Boolean(stayExists);
      } catch {
        hasProperty = false;
      }

      token = await host.generateToken();
      authenticatedAccount = {
        _id: host._id.toString(),
        id: host._id.toString(),
        name: host.name,
        email: host.email,
        phone: host.phone || '',
        avatar: host.avatar || 'HO',
        role: 'host',
        status: host.status,
        hasProperty,
        authProvider: host.authProvider || 'google',
        hasPassword: Boolean(host.password),
      };
    } else {
      // Regular user / student / guest
      // Prevent cross-role collision: Host accounts cannot login as Guest
      const existingHost = await Host.findOne({ email: googleEmail });
      if (existingHost) {
        return res.status(403).json({
          message: 'This Google account is registered as a Property Host. Guests must log in with a student/guest email.',
        });
      }

      let user = await User.findOne({ $or: [{ googleId }, { email: googleEmail }] }).select('+password');
      if (!user) {
        // Register new User with Google
        user = await User.create({
          name,
          email: googleEmail,
          googleId,
          authProvider: 'google',
          avatar,
          role: 'user',
          isEmailVerified: true,
        });
      } else {
        let changed = false;
        if (!user.googleId) {
          user.googleId = googleId;
          changed = true;
        }
        if (payload.picture && (!user.avatar || user.avatar === 'US')) {
          user.avatar = payload.picture;
          changed = true;
        }
        if (!user.isEmailVerified) {
          user.isEmailVerified = true;
          changed = true;
        }
        if (changed) {
          await user.save();
        }
      }

      token = await user.generateToken();
      authenticatedAccount = {
        _id: user._id.toString(),
        id: user._id.toString(),
        name: user.name,
        email: user.email,
        phone: user.phone || '',
        avatar: user.avatar || 'US',
        aadharPhoto: resolveUserAadharPreview(user.aadharPhoto),
        role: user.role || 'user',
        isAdmin: user.role === 'admin',
        authProvider: user.authProvider || 'google',
        hasPassword: Boolean(user.password),
      };
    }

    setAuthCookie(res, token);

    return res.json({
      _id: authenticatedAccount._id,
      id: authenticatedAccount._id,
      name: authenticatedAccount.name,
      email: authenticatedAccount.email,
      phone: authenticatedAccount.phone,
      avatar: authenticatedAccount.avatar,
      aadharPhoto: authenticatedAccount.aadharPhoto || '',
      role: authenticatedAccount.role,
      status: authenticatedAccount.status,
      authProvider: authenticatedAccount.authProvider,
      hasPassword: authenticatedAccount.hasPassword,
      token,
    });
  } catch (error) {
    console.error('Google Auth Error:', error);
    return next(error);
  }
};

// @desc    Forgot Password - Dispatches secure reset password
// @route   POST /api/auth/forgot-password
// @access  Public
export const forgotPassword = async (req, res, next) => {
  try {
    const { email, role } = req.body;
    if (!email) {
      return res.status(400).json({ message: 'Please provide your registered email address.' });
    }

    const cleanEmail = email.toLowerCase().trim();
    const isHostTarget = role === 'host';

    let account = null;
    let userName = 'User';

    if (isHostTarget) {
      account = await Host.findOne({ email: cleanEmail });
      if (account) userName = account.name || 'Host';
    } else {
      account = await User.findOne({ email: cleanEmail });
      if (account) userName = account.name || 'Guest';
    }

    if (!account) {
      return res.status(404).json({ message: 'Account not found with this email address.' });
    }

    const newPassword = generateRandom10DigitPassword();
    let emailSent = false;
    let deliveryError = null;

    try {
      const emailResult = await sendPasswordResetEmail({
        to: cleanEmail,
        name: userName,
        tempPassword: newPassword,
        role: role || 'user',
      });
      if (emailResult?.success) {
        emailSent = true;
      } else {
        deliveryError = emailResult?.error || 'Email delivery failed';
      }
    } catch (svcErr) {
      deliveryError = svcErr.message;
    }

    if (!emailSent) {
      return res.status(503).json({
        success: false,
        emailDeliveryFailed: true,
        message: deliveryError
          ? `Could not deliver password reset email (${deliveryError}).`
          : 'Email service unavailable. Please try again shortly.',
      });
    }

    account.password = newPassword;
    await account.save();

    return res.json({
      success: true,
      message: `A fresh password has been sent to ${cleanEmail}.`,
      email: cleanEmail,
    });
  } catch (error) {
    console.error('Forgot Password Error:', error);
    return next(error);
  }
};

// @desc    Update authenticated user or host profile
// @route   PUT /api/auth/profile
// @access  Private
export const updateUserProfile = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const { name, phone, avatar, aadharPhoto } = req.body;

    if (!name || !name.trim()) {
      return res.status(400).json({ message: 'Name is required' });
    }

    const cleanName = name.trim();
    const cleanPhone = phone ? phone.trim() : '';

    let cleanAvatar = cleanName.slice(0, 2).toUpperCase();
    if (avatar && typeof avatar === 'string' && avatar.trim()) {
      const trimmedAv = avatar.trim();
      if (trimmedAv.startsWith('data:image/') || trimmedAv.startsWith('http://') || trimmedAv.startsWith('https://')) {
        cleanAvatar = await uploadSecureImage(trimmedAv, 'stayin/avatars');
      } else if (trimmedAv.length <= 4) {
        cleanAvatar = trimmedAv.toUpperCase();
      }
    }
    const isHostRole = req.user.role === 'host';

    let updatedAccount = null;

    if (isHostRole) {
      const host = await Host.findById(userId).select('+password');
      if (host) {
        host.name = cleanName;
        host.phone = cleanPhone;
        host.avatar = cleanAvatar;
        await host.save();

        updatedAccount = {
          _id: host._id.toString(),
          id: host._id.toString(),
          name: host.name,
          email: host.email,
          phone: host.phone,
          avatar: host.avatar,
          role: 'host',
          status: host.status,
          authProvider: host.authProvider || 'local',
          hasPassword: Boolean(host.password),
        };
      }
    } else {
      const user = await User.findById(userId).select('+password');
      if (user) {
        user.name = cleanName;
        user.phone = cleanPhone;
        user.avatar = cleanAvatar;
        if (aadharPhoto !== undefined) {
          const trimmedAadhar = typeof aadharPhoto === 'string' ? aadharPhoto.trim() : '';
          if (!trimmedAadhar) {
            user.aadharPhoto = '';
          } else if (/^https:\/\/api\.cloudinary\.com\//i.test(trimmedAadhar)) {
            user.aadharPhoto = trimmedAadhar;
          } else {
            const validation = validateImageString(trimmedAadhar, { fieldName: 'Aadhar card photo' });
            if (!validation.valid) {
              return res.status(400).json({ message: validation.error || 'Invalid Aadhar card photo format.' });
            }
            user.aadharPhoto = await uploadSecureImage(trimmedAadhar, 'stayin/aadhar');
          }
        }
        await user.save();

        updatedAccount = {
          _id: user._id.toString(),
          id: user._id.toString(),
          name: user.name,
          email: user.email,
          phone: user.phone,
          avatar: user.avatar,
          aadharPhoto: resolveUserAadharPreview(user.aadharPhoto),
          role: 'user',
          authProvider: user.authProvider || 'local',
          hasPassword: Boolean(user.password),
        };
      }
    }

    if (!updatedAccount) {
      return res.status(404).json({ message: 'Account not found' });
    }

    const token = generateToken(updatedAccount);

    return res.json({
      success: true,
      message: 'Profile details updated successfully!',
      user: updatedAccount,
      token,
    });
  } catch (error) {
    console.error('Update Profile Error:', error);
    return next(error);
  }
};

// @desc    Change Password
// @route   PUT /api/auth/change-password
// @access  Private
export const changePassword = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const isHostRole = req.user.role === 'host';
    const { oldPassword, newPassword } = req.body;

    if (!oldPassword || !newPassword) {
      return res.status(400).json({ message: 'Please provide both your old and new password.' });
    }

    if (newPassword.length < 6) {
      return res.status(400).json({ message: 'New password must be at least 6 characters long.' });
    }

    const account = isHostRole
      ? await Host.findById(userId).select('+password')
      : await User.findById(userId).select('+password');

    if (!account) {
      return res.status(404).json({ message: 'Account not found.' });
    }

    if (!account.password) {
      return res.status(400).json({
        message: 'This account does not have a password set yet. Please use the Set Password option.',
      });
    }

    const isMatch = await account.matchPassword(oldPassword);
    if (!isMatch) {
      return res.status(400).json({ message: 'Incorrect current password.' });
    }

    account.password = newPassword;
    await account.save();

    return res.json({
      success: true,
      message: 'Password updated successfully!',
      hasPassword: true,
    });
  } catch (error) {
    console.error('Change Password Error:', error);
    return next(error);
  }
};

// @desc    Set Password for accounts with no password (e.g., Google-authenticated)
// @route   POST /api/auth/set-password
// @access  Private
export const setPassword = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const isHostRole = req.user.role === 'host';
    const { newPassword } = req.body;

    if (!newPassword || typeof newPassword !== 'string' || newPassword.length < 6) {
      return res.status(400).json({ message: 'New password must be at least 6 characters long.' });
    }

    const account = isHostRole
      ? await Host.findById(userId).select('+password')
      : await User.findById(userId).select('+password');

    if (!account) {
      return res.status(404).json({ message: 'Account not found.' });
    }

    if (account.password) {
      return res.status(400).json({
        message: 'A password is already set for this account. Please use the Change Password form instead.',
      });
    }

    account.password = newPassword;
    await account.save();

    const updatedAccount = {
      _id: account._id.toString(),
      id: account._id.toString(),
      name: account.name,
      email: account.email,
      phone: account.phone || '',
      avatar: account.avatar || (isHostRole ? 'HO' : 'US'),
      role: account.role || (isHostRole ? 'host' : 'user'),
      status: account.status,
      authProvider: account.authProvider || 'google',
      hasPassword: true,
      hasProperty: Boolean(account.hasProperty),
    };

    const token = await account.generateToken();
    setAuthCookie(res, token);

    return res.json({
      success: true,
      message: 'Password created successfully! You can now log in using either Google or your email and password.',
      user: updatedAccount,
      token,
      hasPassword: true,
    });
  } catch (error) {
    console.error('Set Password Error:', error);
    return next(error);
  }
};

// @desc    Delete Account permanently from Database
// @route   DELETE /api/auth/delete-account
// @access  Private
export const deleteAccount = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const isHostRole = req.user.role === 'host';

    if (isHostRole) {
      const stays = await Stay.find({ hostId: userId }).select('_id');
      const stayIds = stays.map((s) => s._id);

      await Host.findByIdAndDelete(userId);
      await Stay.deleteMany({ hostId: userId });
      invalidateStayCache();
      await Booking.deleteMany({ hostId: userId });
      await Payment.deleteMany({ hostId: userId });
      if (stayIds.length > 0) {
        await Wishlist.deleteMany({ stayId: { $in: stayIds } });
      }
    } else {
      await User.findByIdAndDelete(userId);
      await Booking.deleteMany({ userId });
      await Payment.deleteMany({ userId });
      await Wishlist.deleteMany({ userId });
    }

    return res.json({
      success: true,
      message: 'Your account and associated records have been permanently deleted.',
    });
  } catch (error) {
    console.error('Delete Account Error:', error);
    return next(error);
  }
};

// @desc    Get authenticated user profile
// @route   GET /api/auth/me
// @access  Private
export const getUserProfile = async (req, res, next) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: 'Account not found or deleted from database.' });
    }

    const userId = req.user._id;

    if (req.user.role === 'host') {
      const host = await Host.findById(userId).select('+password');
      if (host) {
        const hostObj = host.toObject();
        hostObj.hasPassword = Boolean(host.password);
        delete hostObj.password;
        try {
          const stayExists = await Stay.findOne({ hostId: host._id }).select('_id').lean();
          hostObj.hasProperty = Boolean(stayExists);
        } catch {
          hostObj.hasProperty = false;
        }
        return res.json(hostObj);
      }
    } else {
      const user = await User.findById(userId).select('+password');
      if (user) {
        const userObj = user.toObject();
        userObj.hasPassword = Boolean(user.password);
        userObj.aadharPhoto = resolveUserAadharPreview(userObj.aadharPhoto);
        delete userObj.password;
        return res.json(userObj);
      }
    }

    // Secondary fallback in case of role mismatch
    const fallbackHost = await Host.findById(userId).select('+password');
    if (fallbackHost) {
      const hostObj = fallbackHost.toObject();
      hostObj.hasPassword = Boolean(fallbackHost.password);
      delete hostObj.password;
      return res.json(hostObj);
    }

    const fallbackUser = await User.findById(userId).select('+password');
    if (fallbackUser) {
      const userObj = fallbackUser.toObject();
      userObj.hasPassword = Boolean(fallbackUser.password);
      userObj.aadharPhoto = resolveUserAadharPreview(userObj.aadharPhoto);
      delete userObj.password;
      return res.json(userObj);
    }

    return res.status(401).json({ message: 'Account not found or deleted from database.' });
  } catch (error) {
    return next(error);
  }
};

// @desc    Diagnostic test for SMTP email connectivity
// @route   POST /api/auth/test-email
// @access  Public / Admin
export const testEmailService = async (req, res, next) => {
  try {
    const { email } = req.body || {};
    const targetEmail = email ? email.trim().toLowerCase() : process.env.EMAIL_USER;

    if (!targetEmail) {
      return res.status(400).json({ success: false, message: 'No target email provided.' });
    }

    if (typeof testEmailConnection === 'function') {
      const result = await testEmailConnection(targetEmail);
      return res.json(result);
    }

    return res.status(400).json({
      success: false,
      message: 'Email service is not available.',
    });
  } catch (error) {
    console.error('Diagnostic Email Test Error:', error);
    return next(error);
  }
};

// @desc    Logout user and clear auth cookie
// @route   POST /api/auth/logout
// @access  Public
export const logoutUser = async (req, res) => {
  try {
    const isProduction = process.env.NODE_ENV === 'production';
    res.clearCookie('stayin_token', {
      httpOnly: true,
      secure: isProduction,
      sameSite: isProduction ? 'none' : 'lax',
      path: '/',
    });
    return res.status(200).json({ success: true, message: 'Logged out successfully.' });
  } catch (err) {
    return res.status(200).json({ success: true, message: 'Logged out.' });
  }
};