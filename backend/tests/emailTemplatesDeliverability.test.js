import test, { describe } from 'node:test';
import assert from 'node:assert/strict';

import {
  sendPasswordResetEmail,
  testEmailConnection,
  sendBookingRequestToHostEmail,
  sendBookingSubmittedToGuestEmail,
  sendBookingApprovedToGuestEmail,
  sendBookingRejectedToGuestEmail,
  sendBookingConfirmedEmail,
  sendEmailVerificationOtp,
  sendSubscriptionRequestToAdminEmail,
  sendSubscriptionActivatedToHostEmail,
  sendPropertySubmissionToAdminEmail,
  sendPropertyApprovedToHostEmail,
  sendPropertyRejectedToHostEmail,
  sendSubscriptionRejectedToHostEmail,
  sendPaymentSubmittedToHostEmail,
  sendPaymentRejectedToGuestEmail,
  sendExtendValidityReminderEmail,
  sendManagerInviteEmail,
  sendPropertyUpdatedToManagerEmail,
  sendManagerAssignmentAlertToOwnerEmail,
} from '../services/emailService.js';
import { PropertyManagerAssignment } from '../models/PropertyManagerAssignment.js';
import { resolveOperationalEmailRecipient } from '../utils/propertyManagerService.js';

function withMockResend(fn) {
  return async () => {
    const prevResend = process.env.RESEND_API_KEY;
    const prevBrevo = process.env.BREVO_API_KEY;
    const prevFrom = process.env.EMAIL_FROM;
    const prevReplyTo = process.env.EMAIL_REPLY_TO;
    const prevAdmin = process.env.ADMIN_EMAIL;
    const prevClient = process.env.PUBLIC_CLIENT_URL;
    const origFetch = globalThis.fetch;

    const sent = [];
    globalThis.fetch = async (url, init) => {
      sent.push({ url, body: JSON.parse(init.body) });
      return {
        ok: true,
        status: 200,
        json: async () => ({ id: `mock_msg_${sent.length}` }),
      };
    };

    process.env.RESEND_API_KEY = 're_test_deliverability_key';
    delete process.env.BREVO_API_KEY;
    process.env.EMAIL_FROM = '"Stay In" <noreply@stayin.example>';
    process.env.EMAIL_REPLY_TO = 'support@stayin.example';
    process.env.ADMIN_EMAIL = 'admin@stayin.example';
    process.env.PUBLIC_CLIENT_URL = 'https://stayin.example';

    try {
      await fn(sent);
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
      if (prevAdmin === undefined) delete process.env.ADMIN_EMAIL;
      else process.env.ADMIN_EMAIL = prevAdmin;
      if (prevClient === undefined) delete process.env.PUBLIC_CLIENT_URL;
      else process.env.PUBLIC_CLIENT_URL = prevClient;
    }
  };
}

function assertCommonTransactionalStandards(payload, expectedSubject, expectedRecipient) {
  assert.equal(payload.subject, expectedSubject);
  assert.deepEqual(payload.to, [expectedRecipient]);
  assert.equal(payload.from, 'Stay In <noreply@stayin.example>');
  assert.equal(payload.reply_to, 'support@stayin.example');

  // Neutral subject guardrails
  assert.match(payload.subject, /^Stay In \| [A-Z][A-Za-z ]+$/);
  assert.equal(/\d{4,}/.test(payload.subject), false, `Subject must not expose numbers/tokens: ${payload.subject}`);
  assert.equal(/[₹$!]|URGENT|LAST CHANCE|ACT NOW|IMMEDIATELY/i.test(payload.subject), false);

  // Clean table-based HTML + non-empty plain-text fallback
  assert.ok(typeof payload.html === 'string' && payload.html.includes('Stay <span'));
  assert.equal(payload.html.includes('float: right'), false, 'HTML must avoid float: right for email client compatibility');
  assert.ok(typeof payload.text === 'string' && payload.text.trim().length > 30);
}

describe('Transactional Email Templates & Deliverability Audit', () => {
  test(
    'dispatches all booking lifecycle emails with neutral subjects, IST deadlines, no leaked secrets, and matching plain text',
    withMockResend(async (sent) => {
      const bookingId = '67890abcdef1234567890abc';
      const refId = 'BK-9041-XZ';
      // Explicit UTC instant -> 2027-01-15T14:30:00.000Z = 15 Jan 2027, 08:00 pm IST
      const paymentDeadline = '2027-01-15T14:30:00.000Z';

      await sendBookingRequestToHostEmail({
        hostEmail: 'manager-or-host@example.com',
        hostName: 'Anil Sharma',
        guestName: 'Rohan <script>Verma',
        guestPhone: '9876543210',
        guestEmail: 'guest@example.com',
        stayTitle: 'Cedar Grove Residency',
        roomNumber: '204',
        roomType: 'Twin Sharing',
        totalAmount: 8500,
        durationDisplay: '1 Month',
        bookingId,
        bookingReferenceId: refId,
      });

      await sendBookingSubmittedToGuestEmail({
        guestEmail: 'guest@example.com',
        guestName: 'Rohan Verma',
        stayTitle: 'Cedar Grove Residency',
        roomNumber: '204',
        totalAmount: 8500,
        bookingId,
        bookingReferenceId: refId,
      });

      await sendBookingApprovedToGuestEmail({
        guestEmail: 'guest@example.com',
        guestName: 'Rohan Verma',
        stayTitle: 'Cedar Grove Residency',
        roomNumber: '204',
        totalAmount: 8500,
        paymentDeadline,
        bookingId,
        bookingReferenceId: refId,
      });

      await sendBookingRejectedToGuestEmail({
        guestEmail: 'guest@example.com',
        guestName: 'Rohan Verma',
        stayTitle: 'Cedar Grove Residency',
        roomNumber: '204',
        bookingReferenceId: refId,
      });

      await sendBookingConfirmedEmail({
        guestEmail: 'guest@example.com',
        guestName: 'Rohan Verma',
        stayTitle: 'Cedar Grove Residency',
        roomNumber: '204',
        totalAmount: 8500,
        checkInCode: '84721930',
        bookingId,
        bookingReferenceId: refId,
      });

      assert.equal(sent.length, 5);

      // 1. Booking request to host
      assertCommonTransactionalStandards(sent[0].body, 'Stay In | New Booking Request', 'manager-or-host@example.com');
      assert.equal(sent[0].body.html.includes('<script>'), false);
      assert.ok(sent[0].body.html.includes('Rohan &lt;script&gt;Verma'));
      assert.ok(sent[0].body.text.includes('https://stayin.example/host/dashboard?tab=users&subtab=requests'));

      // 2. Booking submitted to guest
      assertCommonTransactionalStandards(sent[1].body, 'Stay In | Booking Request Submitted', 'guest@example.com');
      assert.ok(sent[1].body.text.includes(`https://stayin.example/booking/${bookingId}`));

      // 3. Booking approved -> IST deadline & 10-minute window without repetition
      assertCommonTransactionalStandards(sent[2].body, 'Stay In | Booking Request Accepted', 'guest@example.com');
      assert.equal(sent[2].body.subject.includes('10 Minutes'), false);
      assert.ok(sent[2].body.html.includes('15 Jan 2027'));
      assert.ok(sent[2].body.html.includes('08:00 pm IST'));
      assert.ok(sent[2].body.html.includes('10-minute window'));
      assert.equal((sent[2].body.html.match(/8,500/g) || []).length, 1, 'Amount should appear once without repetition');
      assert.ok(sent[2].body.text.includes('08:00 pm IST'));
      assert.ok(sent[2].body.text.includes(`https://stayin.example/booking/${bookingId}`));

      // 4. Booking rejected
      assertCommonTransactionalStandards(sent[3].body, 'Stay In | Booking Request Update', 'guest@example.com');
      assert.ok(sent[3].body.text.includes('https://stayin.example'));

      // 5. Booking confirmed -> must NOT expose pass code in subject
      assertCommonTransactionalStandards(sent[4].body, 'Stay In | Booking Confirmed', 'guest@example.com');
      assert.equal(sent[4].body.subject.includes('8472'), false);
      assert.ok(sent[4].body.html.includes('8472 1930'));
      assert.ok(sent[4].body.text.includes('8472 1930'));
    })
  );

  test(
    'dispatches payment submission, rejection, and monthly renewal reminders without exposing UTRs or urgency in subjects',
    withMockResend(async (sent) => {
      const bookingId = '67890abcdef1234567890abd';
      const utr = '918273645501';

      await sendPaymentSubmittedToHostEmail({
        hostEmail: 'host@example.com',
        hostName: 'Meera',
        guestName: 'Kabir',
        roomCategory: 'Deluxe Single',
        roomNumber: '102',
        durationDisplay: '1 Month',
        rateUnit: '/month',
        bookedMonths: ['2027-02'],
        amount: 6000,
        transactionRef: utr,
        bookingId,
        isExtension: false,
      });

      await sendPaymentSubmittedToHostEmail({
        hostEmail: 'host@example.com',
        hostName: 'Meera',
        guestName: 'Kabir',
        roomCategory: 'Deluxe Single',
        roomNumber: '102',
        rateUnit: '/month',
        amount: 6000,
        transactionRef: utr,
        bookingId,
        isExtension: true,
        targetMonthLabel: 'March 2027',
      });

      await sendPaymentRejectedToGuestEmail({
        guestEmail: 'guest@example.com',
        guestName: 'Kabir',
        stayTitle: 'Cedar Grove Residency',
        roomNumber: '102',
        transactionRef: utr,
        rejectionReason: 'UTR did not match bank statement',
        canResubmit: true,
        bookingId,
        bookingReferenceId: 'BK-102',
      });

      await sendExtendValidityReminderEmail({
        guestEmail: 'guest@example.com',
        guestName: 'Kabir',
        stayTitle: 'Cedar Grove Residency',
        roomNumber: '102',
        roomType: 'Deluxe Single',
        nextMonthLabel: 'March 2027',
        amount: 6000,
        bookingId,
        type: 'LAST_DAY',
        daysLeft: 1,
      });

      assert.equal(sent.length, 4);

      assertCommonTransactionalStandards(sent[0].body, 'Stay In | Booking Payment Submitted', 'host@example.com');
      assert.equal(sent[0].body.subject.includes('9182'), false);
      assert.ok(sent[0].body.html.includes('9182 7364 5501'));
      assert.ok(sent[0].body.text.includes('9182 7364 5501'));

      assertCommonTransactionalStandards(sent[1].body, 'Stay In | Booking Payment Submitted', 'host@example.com');
      assert.ok(sent[1].body.html.includes('Stay Extension Payment Submitted'));
      assert.ok(sent[1].body.text.includes('March 2027'));

      assertCommonTransactionalStandards(sent[2].body, 'Stay In | Payment Verification Update', 'guest@example.com');
      assert.ok(sent[2].body.html.includes('Resubmit 12-Digit UTR'));
      assert.ok(sent[2].body.text.includes(`https://stayin.example/booking/${bookingId}`));

      assertCommonTransactionalStandards(sent[3].body, 'Stay In | Monthly Billing Update', 'guest@example.com');
      assert.equal(sent[3].body.subject.toLowerCase().includes('last day'), false);
      assert.ok(sent[3].body.html.includes('March 2027'));
      assert.ok(sent[3].body.text.includes('6,000'));
    })
  );

  test(
    'dispatches subscription, property approval, auth OTP/reset, manager invites, and diagnostic emails safely',
    withMockResend(async (sent) => {
      await sendSubscriptionRequestToAdminEmail({
        hostName: 'Anil',
        hostEmail: 'anil@example.com',
        hostPhone: '9988776655',
        stayTitle: 'Cedar Grove Residency',
        planLabel: 'Quarterly Plan',
        durationMonths: 3,
        amount: 1499,
        transactionRef: '445566778899',
        startMonthLabel: 'Feb 2027',
      });

      // Manual activation passes amount: 0 — must omit Amount Paid row
      await sendSubscriptionActivatedToHostEmail({
        hostEmail: 'anil@example.com',
        hostName: 'Anil',
        planLabel: 'Annual Plan',
        durationMonths: 12,
        amount: 0,
        transactionRef: 'Admin Verified',
        validUntil: '31 Dec 2027',
        isApprovedHost: true,
      });

      await sendSubscriptionRejectedToHostEmail({
        hostEmail: 'anil@example.com',
        hostName: 'Anil',
        planLabel: 'Quarterly Plan',
        amount: 1499,
        transactionRef: '445566778899',
        rejectionReason: 'UTR mismatch',
      });

      await sendPropertySubmissionToAdminEmail({
        hostName: 'Anil',
        hostEmail: 'anil@example.com',
        hostPhone: '9988776655',
        propertyName: 'Cedar Grove Residency',
        propertyType: 'PG',
        location: 'Nainital',
        roomCount: 12,
      });

      await sendPropertyApprovedToHostEmail({
        hostEmail: 'anil@example.com',
        hostName: 'Anil',
        propertyName: 'Cedar Grove Residency',
        propertyType: 'PG',
        isLive: true,
      });

      await sendPropertyRejectedToHostEmail({
        hostEmail: 'anil@example.com',
        hostName: 'Anil',
        propertyName: 'Cedar Grove Residency',
        propertyType: 'PG',
        rejectionReason: 'Upload clearer room photos',
      });

      await sendEmailVerificationOtp({
        to: 'user@example.com',
        name: 'Asha',
        otp: '482910',
        purpose: 'Registration',
        role: 'user',
      });

      await sendPasswordResetEmail({
        to: 'user@example.com',
        name: 'Asha',
        tempPassword: 'TMPPASS99',
        role: 'user',
      });

      await sendManagerInviteEmail({
        managerEmail: 'manager@example.com',
        managerName: 'Suresh',
        ownerName: 'Anil',
        stayTitle: 'Cedar Grove Residency',
        expiresAt: '2027-01-20T12:00:00.000Z',
      });

      await sendPropertyUpdatedToManagerEmail({
        managerEmail: 'manager@example.com',
        managerName: 'Suresh',
        ownerName: 'Anil',
        stayTitle: 'Cedar Grove Residency',
      });

      await sendManagerAssignmentAlertToOwnerEmail({
        ownerEmail: 'anil@example.com',
        ownerName: 'Anil',
        stayTitle: 'Cedar Grove Residency',
        actionLabel: 'Assigned',
        managerName: 'Suresh',
        managerEmail: 'manager@example.com',
      });

      const diagRes = await testEmailConnection('diag@example.com');
      assert.equal(diagRes.success, true);

      assert.equal(sent.length, 12);

      assertCommonTransactionalStandards(sent[0].body, 'Stay In | Subscription Update', 'admin@stayin.example');
      assert.equal(sent[0].body.subject.includes('445566778899'), false);

      assertCommonTransactionalStandards(sent[1].body, 'Stay In | Subscription Update', 'anil@example.com');
      assert.equal(sent[1].body.html.includes('Amount Paid'), false, 'Zero-rupee manual activation must omit Amount Paid');
      assert.equal(sent[1].body.html.includes('₹0'), false);

      assertCommonTransactionalStandards(sent[2].body, 'Stay In | Subscription Update', 'anil@example.com');
      assertCommonTransactionalStandards(sent[3].body, 'Stay In | New Property Submission', 'admin@stayin.example');
      assertCommonTransactionalStandards(sent[4].body, 'Stay In | Property Approval Update', 'anil@example.com');
      assertCommonTransactionalStandards(sent[5].body, 'Stay In | Property Review Update', 'anil@example.com');

      assertCommonTransactionalStandards(sent[6].body, 'Stay In | Account Verification Code', 'user@example.com');
      assert.equal(sent[6].body.subject.includes('482910'), false);
      assert.ok(sent[6].body.html.includes('482910'));
      assert.ok(sent[6].body.text.includes('482910'));

      assertCommonTransactionalStandards(sent[7].body, 'Stay In | Temporary Password', 'user@example.com');
      assert.equal(sent[7].body.subject.includes('TMPPASS99'), false);
      assert.ok(sent[7].body.html.includes('TMPPASS99'));
      assert.ok(sent[7].body.text.includes('TMPPASS99'));

      assertCommonTransactionalStandards(sent[8].body, 'Stay In | Manager Invitation', 'manager@example.com');
      assert.ok(sent[8].body.text.includes('https://stayin.example/?managerRequests=1'));
      assert.ok(sent[8].body.html.includes('20 Jan 2027'));
      assert.ok(sent[8].body.html.includes('IST'));

      assertCommonTransactionalStandards(sent[9].body, 'Stay In | Property Details Update', 'manager@example.com');
      assert.ok(sent[9].body.text.includes('https://stayin.example/?managerRequests=1'));

      assertCommonTransactionalStandards(sent[10].body, 'Stay In | Manager Access Update', 'anil@example.com');
      assert.ok(sent[10].body.text.includes('https://stayin.example/host/dashboard'));

      assertCommonTransactionalStandards(sent[11].body, 'Stay In | Delivery Diagnostic', 'diag@example.com');
    })
  );

  test('routes operational emails exclusively to active Property Manager or Host Owner fallback without duplication', async () => {
    const stayId = '67890abcdef1234567890abc';
    const owner = { name: 'Owner Host', email: 'owner@example.com' };
    const origFindOne = PropertyManagerAssignment.findOne;

    try {
      // 1. Active Property Manager exists -> must route ONLY to active manager
      PropertyManagerAssignment.findOne = () => ({
        lean: async () => ({
          _id: 'mgr_assign_1',
          status: 'ACTIVE',
          managerEmail: 'active-mgr@example.com',
          managerName: 'Active Manager',
        }),
      });

      const withActiveManager = await resolveOperationalEmailRecipient(stayId, owner);
      assert.equal(withActiveManager.to, 'active-mgr@example.com');
      assert.equal(withActiveManager.name, 'Active Manager');
      assert.equal(withActiveManager.recipientRole, 'PROPERTY_MANAGER');
      assert.equal(withActiveManager.assignmentId, 'mgr_assign_1');

      // 2. No active manager -> must fall back cleanly to Host Owner
      PropertyManagerAssignment.findOne = () => ({
        lean: async () => null,
      });

      const withOwnerFallback = await resolveOperationalEmailRecipient(stayId, owner);
      assert.equal(withOwnerFallback.to, 'owner@example.com');
      assert.equal(withOwnerFallback.name, 'Owner Host');
      assert.equal(withOwnerFallback.recipientRole, 'HOST_OWNER');
      assert.equal(withOwnerFallback.assignmentId, null);
    } finally {
      PropertyManagerAssignment.findOne = origFindOne;
    }
  });
});
