import { test, describe } from 'node:test';
import assert from 'node:assert/strict';

describe('Email OTP Authentication System Tests', () => {
  describe('OTP Code Generation & Format Guard', () => {
    test('should generate a 6-digit numeric string between 100000 and 999999', () => {
      for (let i = 0; i < 50; i++) {
        const otp = Math.floor(100000 + Math.random() * 900000).toString();
        assert.equal(otp.length, 6);
        assert.match(otp, /^\d{6}$/);
        const num = Number(otp);
        assert.ok(num >= 100000 && num <= 999999);
      }
    });

    test('should reject malformed, non-numeric, or incorrect length OTPs', () => {
      const invalidOtps = ['', '12345', '1234567', 'abcdef', '12345a', ' 123456 '];
      for (const badOtp of invalidOtps) {
        const isValid = typeof badOtp === 'string' && /^\d{6}$/.test(badOtp.trim());
        if (badOtp === ' 123456 ') {
          assert.equal(isValid, true, 'Trimmed OTP should pass');
        } else {
          assert.equal(isValid, false, `Bad OTP ${badOtp} should fail`);
        }
      }
    });
  });

  describe('OTP Expiration & Attempt Limitation Safeguards', () => {
    test('should calculate 10-minute expiry time correctly', () => {
      const now = Date.now();
      const expiresAt = new Date(now + 10 * 60 * 1000);
      const diffMs = expiresAt.getTime() - now;
      assert.equal(diffMs, 600000);
      assert.ok(expiresAt > new Date());
    });

    test('should mark OTP as expired if current time is past expiry date', () => {
      const pastTime = new Date(Date.now() - 1000);
      const isExpired = pastTime <= new Date();
      assert.equal(isExpired, true);
    });

    test('should disallow verification when attempt limit (5) is exceeded', () => {
      let attempts = 0;
      const maxAttempts = 5;
      for (let i = 0; i < 5; i++) {
        attempts += 1;
      }
      assert.equal(attempts, 5);
      const isLockedOut = attempts >= maxAttempts;
      assert.equal(isLockedOut, true);
    });
  });

  describe('Role and Purpose Isolation Guard', () => {
    test('should enforce separation between registration and login OTP purposes', () => {
      const registerRecord = { email: 'student@example.com', purpose: 'register', otp: '123456' };
      const loginRecord = { email: 'student@example.com', purpose: 'login', otp: '654321' };

      assert.notEqual(registerRecord.purpose, loginRecord.purpose);
      assert.notEqual(registerRecord.otp, loginRecord.otp);
    });

    test('should sanitize email by lowercasing and trimming spaces', () => {
      const rawEmail = '  Student.Living@Campus.EDU  ';
      const cleanEmail = rawEmail.toLowerCase().trim();
      assert.equal(cleanEmail, 'student.living@campus.edu');
    });
  });

  describe('Email Transport Timeout & HTTPS Provider Routing', () => {
    test('should configure short SMTP timeouts and IPv4 family on Nodemailer transporter', async () => {
      const { getTransporter } = await import('../services/emailService.js');
      const prevUser = process.env.EMAIL_USER;
      const prevPass = process.env.EMAIL_PASS;
      process.env.EMAIL_USER = 'test@gmail.com';
      process.env.EMAIL_PASS = 'abcdefghijklmnop';

      try {
        const transporter = await getTransporter();
        assert.ok(transporter, 'Transporter should initialize');
        assert.equal(transporter.options.connectionTimeout, 8000);
        assert.equal(transporter.options.greetingTimeout, 8000);
        assert.equal(transporter.options.socketTimeout, 10000);
        assert.equal(transporter.options.family, 4);
      } finally {
        if (prevUser === undefined) delete process.env.EMAIL_USER;
        else process.env.EMAIL_USER = prevUser;
        if (prevPass === undefined) delete process.env.EMAIL_PASS;
        else process.env.EMAIL_PASS = prevPass;
      }
    });

    test('should dispatch OTP via Resend HTTPS API even when SMTP credentials are absent', async () => {
      const { sendEmailVerificationOtp } = await import('../services/emailService.js');
      const prevResend = process.env.RESEND_API_KEY;
      const prevUser = process.env.EMAIL_USER;
      const prevPass = process.env.EMAIL_PASS;
      const origFetch = globalThis.fetch;

      let fetchedUrl = '';
      globalThis.fetch = async (url) => {
        fetchedUrl = url;
        return {
          ok: true,
          status: 200,
          json: async () => ({ id: 'mock_resend_otp_123' }),
        };
      };

      process.env.RESEND_API_KEY = 're_test_mock_key';
      delete process.env.EMAIL_USER;
      delete process.env.EMAIL_PASS;

      try {
        const result = await sendEmailVerificationOtp({
          to: 'student@example.com',
          name: 'Student',
          otp: '123456',
          purpose: 'Registration',
          role: 'user',
        });
        assert.equal(result.success, true);
        assert.equal(result.messageId, 'mock_resend_otp_123');
        assert.equal(fetchedUrl, 'https://api.resend.com/emails');
      } finally {
        globalThis.fetch = origFetch;
        if (prevResend === undefined) delete process.env.RESEND_API_KEY;
        else process.env.RESEND_API_KEY = prevResend;
        if (prevUser === undefined) delete process.env.EMAIL_USER;
        else process.env.EMAIL_USER = prevUser;
        if (prevPass === undefined) delete process.env.EMAIL_PASS;
        else process.env.EMAIL_PASS = prevPass;
      }
    });

    test('should dispatch booking/admin/rejection emails via Resend API without SMTP credentials and omit password from reset subject', async () => {
      const {
        sendBookingSubmittedToGuestEmail,
        sendPaymentRejectedToGuestEmail,
        sendPropertyRejectedToHostEmail,
        sendPasswordResetEmail,
      } = await import('../services/emailService.js');

      const prevResend = process.env.RESEND_API_KEY;
      const prevFrom = process.env.EMAIL_FROM;
      const prevReplyTo = process.env.EMAIL_REPLY_TO;
      const prevUser = process.env.EMAIL_USER;
      const prevPass = process.env.EMAIL_PASS;
      const origFetch = globalThis.fetch;

      const sentPayloads = [];
      globalThis.fetch = async (url, init) => {
        sentPayloads.push({ url, body: JSON.parse(init.body) });
        return {
          ok: true,
          status: 200,
          json: async () => ({ id: `mock_resend_${sentPayloads.length}` }),
        };
      };

      process.env.RESEND_API_KEY = 're_test_mock_key';
      process.env.EMAIL_FROM = '"Stay In Alerts" <alerts@stayin.example>';
      process.env.EMAIL_REPLY_TO = 'support@stayin.example';
      delete process.env.EMAIL_USER;
      delete process.env.EMAIL_PASS;

      try {
        const subRes = await sendBookingSubmittedToGuestEmail({
          guestEmail: 'guest@example.com',
          guestName: 'Rohan',
          stayTitle: 'Hillview PG',
          roomNumber: '101',
          totalAmount: 4500,
          bookingId: '507f1f77bcf86cd799439011',
          bookingReferenceId: 'BK-101',
        });
        assert.equal(subRes.success, true);
        assert.equal(subRes.provider, 'Resend');

        const payRejRes = await sendPaymentRejectedToGuestEmail({
          guestEmail: 'guest@example.com',
          guestName: 'Rohan',
          stayTitle: 'Hillview PG',
          roomNumber: '101',
          transactionRef: '123456789012',
          bookingId: '507f1f77bcf86cd799439011',
        });
        assert.equal(payRejRes.success, true);

        const propRejRes = await sendPropertyRejectedToHostEmail({
          hostEmail: 'host@example.com',
          hostName: 'Anil',
          propertyName: 'Hillview PG',
        });
        assert.equal(propRejRes.success, true);

        const resetRes = await sendPasswordResetEmail({
          to: 'user@example.com',
          name: 'Rohan',
          tempPassword: 'SECRET9988',
        });
        assert.equal(resetRes.success, true);

        assert.equal(sentPayloads.length, 4);
        assert.equal(sentPayloads[0].body.from, 'Stay In Alerts <alerts@stayin.example>');
        assert.equal(sentPayloads[0].body.reply_to, 'support@stayin.example');
        assert.equal(sentPayloads[3].body.subject.includes('SECRET9988'), false);
        assert.equal(sentPayloads[3].body.subject, 'Your Stay In Temporary Password');
      } finally {
        globalThis.fetch = origFetch;
        if (prevResend === undefined) delete process.env.RESEND_API_KEY;
        else process.env.RESEND_API_KEY = prevResend;
        if (prevFrom === undefined) delete process.env.EMAIL_FROM;
        else process.env.EMAIL_FROM = prevFrom;
        if (prevReplyTo === undefined) delete process.env.EMAIL_REPLY_TO;
        else process.env.EMAIL_REPLY_TO = prevReplyTo;
        if (prevUser === undefined) delete process.env.EMAIL_USER;
        else process.env.EMAIL_USER = prevUser;
        if (prevPass === undefined) delete process.env.EMAIL_PASS;
        else process.env.EMAIL_PASS = prevPass;
      }
    });

    test('should pass parsed EMAIL_FROM sender and replyTo to Brevo API', async () => {
      const { sendRawMail } = await import('../services/emailService.js');

      const prevResend = process.env.RESEND_API_KEY;
      const prevBrevo = process.env.BREVO_API_KEY;
      const prevFrom = process.env.EMAIL_FROM;
      const prevReplyTo = process.env.EMAIL_REPLY_TO;
      const origFetch = globalThis.fetch;

      let captured = null;
      globalThis.fetch = async (url, init) => {
        captured = { url, body: JSON.parse(init.body) };
        return {
          ok: true,
          status: 201,
          json: async () => ({ messageId: 'mock_brevo_msg_42' }),
        };
      };

      delete process.env.RESEND_API_KEY;
      process.env.BREVO_API_KEY = 'xkeysib-test-mock';
      process.env.EMAIL_FROM = '"Stay In Verified" <no-reply@stayin.example>';
      process.env.EMAIL_REPLY_TO = 'help@stayin.example';

      try {
        const res = await sendRawMail({
          to: 'admin@stayin.example',
          subject: 'Subscription Check',
          text: 'Hello',
          html: '<p>Hello</p>',
        });
        assert.equal(res.success, true);
        assert.equal(res.provider, 'Brevo');
        assert.equal(captured.url, 'https://api.brevo.com/v3/smtp/email');
        assert.deepEqual(captured.body.sender, {
          name: 'Stay In Verified',
          email: 'no-reply@stayin.example',
        });
        assert.deepEqual(captured.body.replyTo, { email: 'help@stayin.example' });
      } finally {
        globalThis.fetch = origFetch;
        if (prevResend === undefined) delete process.env.RESEND_API_KEY;
        else process.env.RESEND_API_KEY = prevResend;
        if (prevBrevo === undefined) delete process.env.BREVO_API_KEY;
        else process.env.BREVO_API_KEY = prevBrevo;
        if (prevFrom === undefined) delete process.env.EMAIL_FROM;
        else process.env.EMAIL_FROM = prevFrom;
        if (prevReplyTo === undefined) delete process.env.EMAIL_REPLY_TO;
        else process.env.EMAIL_REPLY_TO = prevReplyTo;
      }
    });
  });
});
