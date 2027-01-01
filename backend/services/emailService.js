import path from 'path';
import os from 'os';
import dns from 'node:dns';
import { fileURLToPath } from 'url';
import nodemailer from 'nodemailer';
import dotenv from 'dotenv';

dns.setDefaultResultOrder?.('ipv4first');

const __dirname = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(__dirname, '../.env') });
dotenv.config();

let cachedTransporter = null;

const SMTP_TRANSPORT_TIMEOUTS = {
  connectionTimeout: 8000,
  greetingTimeout: 8000,
  socketTimeout: 10000,
  dnsTimeout: 5000,
  family: 4,
  lookup: (hostname, opts, cb) => {
    if (typeof opts === 'function') {
      return dns.lookup(hostname, { family: 4 }, opts);
    }
    return dns.lookup(hostname, { ...(opts || {}), family: 4 }, cb);
  },
};

function hasHttpEmailProviderConfigured() {
  return Boolean((process.env.RESEND_API_KEY || '').trim() || (process.env.BREVO_API_KEY || '').trim());
}

function parseSenderAddress(rawFrom, defaultName = 'Stay In') {
  const raw = String(rawFrom || '').trim();
  const match = raw.match(/^\s*"?([^"<]+?)"?\s*<\s*([^>\s]+)\s*>\s*$/);
  if (match) {
    return {
      name: match[1].trim() || defaultName,
      email: match[2].trim(),
    };
  }
  return {
    name: defaultName,
    email: raw || 'noreply@stayin.com',
  };
}

function resolveSenderAddress(fallbackLabel = 'Stay In') {
  const envFrom = (process.env.EMAIL_FROM || '').trim();
  if (envFrom) {
    return envFrom.includes('<') ? envFrom : `"${fallbackLabel}" <${envFrom}>`;
  }
  const emailUser = (process.env.EMAIL_USER || '').trim();
  if (emailUser) {
    return `"${fallbackLabel}" <${emailUser}>`;
  }
  return `"${fallbackLabel}" <noreply@stayin.com>`;
}

function resolveReplyToAddress(explicitReplyTo) {
  const candidate = String(
    explicitReplyTo || process.env.EMAIL_REPLY_TO || process.env.ADMIN_EMAIL || process.env.EMAIL_USER || ''
  ).trim();
  if (!candidate) return '';
  const { email } = parseSenderAddress(candidate);
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : '';
}

async function isEmailTransportReady() {
  if (hasHttpEmailProviderConfigured()) return true;
  return Boolean(await getTransporter());
}

// Initialize or return Nodemailer Transporter
export async function getTransporter() {
  if (cachedTransporter) return cachedTransporter;

  const emailUser = process.env.EMAIL_USER;
  const emailPass = process.env.EMAIL_PASS;
  const emailHost = process.env.EMAIL_HOST || 'smtp.gmail.com';
  const emailPort = Number(process.env.EMAIL_PORT) || 587;

  // 1. If real SMTP credentials are provided in .env
  if (emailUser && emailPass) {
    const isGmail = emailHost.includes('gmail') || emailUser.endsWith('@gmail.com');
    const resolvedHost = isGmail && !process.env.EMAIL_HOST ? 'smtp.gmail.com' : emailHost;
    const cleanPass = isGmail ? emailPass.trim().replace(/\s+/g, '') : emailPass.trim();

    cachedTransporter = nodemailer.createTransport({
      host: resolvedHost,
      port: emailPort,
      secure: emailPort === 465,
      ...SMTP_TRANSPORT_TIMEOUTS,
      auth: {
        user: emailUser.trim(),
        pass: cleanPass,
      },
    });
    console.log(
      `📧 Configured ${isGmail ? 'Gmail' : 'SMTP'} Transporter for [${emailUser}] on ${resolvedHost}:${emailPort} (IPv4)`
    );
    return cachedTransporter;
  }

  // 2. Otherwise create an automatic Ethereal SMTP test account for instant testing (with strict 5s cap)
  try {
    const testAccount = await Promise.race([
      nodemailer.createTestAccount(),
      new Promise((_, reject) => setTimeout(() => reject(new Error('Ethereal test account timeout')), 5000)),
    ]);
    cachedTransporter = nodemailer.createTransport({
      host: 'smtp.ethereal.email',
      port: 587,
      secure: false,
      ...SMTP_TRANSPORT_TIMEOUTS,
      auth: {
        user: testAccount.user,
        pass: testAccount.pass,
      },
    });
    console.log(`📧 Generated Ethereal Test Email Account: [${testAccount.user}]`);
    return cachedTransporter;
  } catch (err) {
    console.warn('Could not initialize ethereal email account:', err.message);
    // Fallback stub transporter
    return null;
  }
}

/**
 * Universal Production Email Dispatcher
 * Seamlessly routes between:
 * 1. Resend API (RESEND_API_KEY)
 * 2. Brevo API (BREVO_API_KEY)
 * 3. Nodemailer SMTP (Gmail / Custom SMTP)
 * 4. Ethereal sandbox / simulator fallback
 */
export async function sendRawMail({ from, to, subject, html, text, replyTo }) {
  const fromAddress = from || resolveSenderAddress('Stay In');
  const parsedSender = parseSenderAddress(fromAddress, 'Stay In');
  const resolvedReplyTo = resolveReplyToAddress(replyTo);

  // 1. Resend API (Direct REST HTTPS)
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  if (resendKey) {
    try {
      const resendPayload = {
        from: `${parsedSender.name} <${parsedSender.email}>`,
        to: Array.isArray(to) ? to : [to],
        subject,
        html,
        text,
        ...(resolvedReplyTo ? { reply_to: resolvedReplyTo } : {}),
      };
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(10000) : undefined,
        body: JSON.stringify(resendPayload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || `Resend error status ${res.status}`);
      }
      console.log(`✅ [Resend API] Real Email dispatched to [${to}] (ID: ${data.id})`);
      return { success: true, messageId: data.id, provider: 'Resend' };
    } catch (resendErr) {
      console.warn('⚠️ Resend API attempt failed, trying fallback transporter:', resendErr.message);
    }
  }

  // 2. Brevo API (Direct REST HTTPS)
  const brevoKey = (process.env.BREVO_API_KEY || '').trim();
  if (brevoKey) {
    try {
      const brevoPayload = {
        sender: { name: parsedSender.name, email: parsedSender.email },
        to: Array.isArray(to) ? to.map((addr) => ({ email: addr })) : [{ email: to }],
        subject,
        htmlContent: html,
        textContent: text,
        ...(resolvedReplyTo ? { replyTo: { email: resolvedReplyTo } } : {}),
      };
      const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
          'api-key': brevoKey,
          'Content-Type': 'application/json',
        },
        signal: typeof AbortSignal !== 'undefined' && AbortSignal.timeout ? AbortSignal.timeout(10000) : undefined,
        body: JSON.stringify(brevoPayload),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || `Brevo error status ${res.status}`);
      }
      console.log(`✅ [Brevo API] Real Email dispatched to [${to}] (ID: ${data.messageId})`);
      return { success: true, messageId: data.messageId, provider: 'Brevo' };
    } catch (brevoErr) {
      console.warn('⚠️ Brevo API attempt failed, trying fallback transporter:', brevoErr.message);
    }
  }

  // 3. Nodemailer SMTP (Gmail / Custom SMTP / Ethereal)
  const transporter = await getTransporter();
  if (!transporter) {
    console.log(`[LOCAL EMAIL SIMULATOR] Email to: ${to} | Subject: ${subject}`);
    return { success: true, simulated: true, messageId: `sim_${Date.now()}` };
  }

  let info;
  try {
    info = await transporter.sendMail({
      from: fromAddress,
      to,
      subject,
      text,
      html,
      ...(resolvedReplyTo ? { replyTo: resolvedReplyTo } : {}),
      headers: {
        'X-Auto-Response-Suppress': 'OOF, AutoReply',
      },
    });
  } catch (smtpErr) {
    cachedTransporter = null;
    if (smtpErr?.code === 'ETIMEDOUT' || /timeout|timed out/i.test(smtpErr?.message || '')) {
      console.warn(
        `⚠️ [SMTP] Connection timed out for [${to}]. On Render/cloud hosts where outbound SMTP is blocked, configure RESEND_API_KEY or BREVO_API_KEY.`
      );
    }
    throw smtpErr;
  }

  const previewUrl = nodemailer.getTestMessageUrl(info);
  console.log(`✅ [SMTP] Email dispatched to [${to}] (Message ID: ${info.messageId})`);
  if (previewUrl) {
    console.log(`🔗 Ethereal Live Email Inbox Preview URL: ${previewUrl}`);
  }

  return {
    success: true,
    messageId: info.messageId,
    previewUrl: previewUrl || null,
    provider: 'SMTP',
  };
}

/**
 * Shared dispatcher ensuring Resend/Brevo HTTP providers work even when SMTP credentials are absent,
 * resolving aligned sender/reply-to headers and reporting clean delivery status.
 */
async function dispatchBrandedEmail({
  to,
  subject,
  text,
  html,
  senderLabel = 'Stay In',
  simulatorLog,
  successLog,
  errorLog,
  extraResult = {},
}) {
  if (!to) {
    return { success: false, reason: 'No recipient email address provided' };
  }

  try {
    const transportReady = await isEmailTransportReady();
    if (!transportReady) {
      console.log(simulatorLog || `[LOCAL EMAIL SIMULATOR] Email to: ${to} | Subject: ${subject}`);
      return { success: true, simulated: true, ...extraResult };
    }

    const fromAddress = resolveSenderAddress(senderLabel);
    const info = await sendRawMail({
      from: fromAddress,
      to,
      subject,
      text,
      html,
    });

    if (successLog) {
      console.log(`${successLog} (Message ID: ${info.messageId})`);
    }

    return {
      success: true,
      messageId: info.messageId,
      previewUrl: info.previewUrl || null,
      provider: info.provider,
      ...extraResult,
    };
  } catch (err) {
    console.error(`${errorLog || `❌ Failed to send email to [${to}]`}:`, err.message);
    return {
      success: false,
      error: err.message,
    };
  }
}

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatCurrencyInr(amount) {
  return `₹${Number(amount || 0).toLocaleString('en-IN')}`;
}

function formatIstDateTime(dateInput) {
  if (!dateInput) return '';
  const date = new Date(dateInput);
  if (Number.isNaN(date.getTime())) return '';
  const formatted = date.toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
    timeZone: 'Asia/Kolkata',
  });
  return `${formatted} IST`;
}

function formatIstDate(dateInput, fallback = 'N/A') {
  if (!dateInput) return fallback;
  const date = new Date(dateInput);
  if (Number.isNaN(date.getTime())) return fallback;
  return date.toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'Asia/Kolkata',
  });
}

function sanitizeUrl(url) {
  const raw = String(url || '').trim();
  if (!raw) return '#';
  if (/^https?:\/\//i.test(raw)) return raw;
  return '#';
}

/**
 * Send Password Reset Email with Fresh 10-Character Password
 * @param {Object} options
 * @param {string} options.to - Recipient email address
 * @param {string} options.name - User/Host name
 * @param {string} options.tempPassword - Generated 10-character password
 * @param {string} options.role - 'user' | 'host'
 */
export async function sendPasswordResetEmail({ to, name, tempPassword, role = 'user', clientUrl: customClientUrl }) {
  const clientUrl = customClientUrl || getPublicClientBaseUrl();
  const roleLabel = role === 'host' ? 'Host Partner' : 'Guest Member';
  const greetingName = escapeHtml(name || 'there');

  const htmlContent = buildBrandedEmailHtml({
    preheader: 'Your temporary password for signing in to Stay In.',
    badgeText: `${roleLabel} • Password Recovery`,
    title: 'Temporary Password Issued',
    subtitle: `Hello ${greetingName}, we received a password recovery request for <strong>${escapeHtml(to)}</strong>. Use the temporary password below to sign in, then update it under <strong>Account Settings &gt; Password</strong>.`,
    highlightBox: {
      label: 'Temporary Access Password',
      code: tempPassword || '',
      note: 'Update your password after signing in.',
    },
    ctaText: 'Sign In to Stay In',
    ctaUrl: clientUrl,
    footerNote: 'If you did not request this password reset, you can safely ignore this message or contact support if you have concerns.',
  });

  return dispatchBrandedEmail({
    to,
    subject: 'Stay In | Temporary Password',
    text: `Hello ${name || 'there'},\n\nWe received a password recovery request for ${to}.\n\nTemporary Password: ${tempPassword}\nSign in at: ${clientUrl}\n\nPlease change this password under Account Settings > Password after signing in.\n\nStay In`,
    html: htmlContent,
    senderLabel: 'Stay In',
    simulatorLog: `[LOCAL EMAIL SIMULATOR] Password reset email to: ${to}`,
    successLog: `✅ Real Email dispatched successfully to [${to}]`,
    errorLog: `❌ Failed to dispatch password reset email to [${to}]`,
  });
}

/**
 * Diagnostic SMTP / HTTP API Tester: Verifies credentials & connection
 * @param {string} testEmail - Optional target email address to test delivery
 */
export async function testEmailConnection(testEmail = 'test@stayin.com') {
  try {
    const emailUser = process.env.EMAIL_USER;
    const emailPass = process.env.EMAIL_PASS;
    const emailHost = process.env.EMAIL_HOST || 'smtp.gmail.com';
    const hasHttpProvider = hasHttpEmailProviderConfigured();
    const isCustomSmtpConfigured = Boolean(emailUser && emailPass);
    const transportReady = hasHttpProvider ? true : Boolean(await getTransporter());

    if (!transportReady) {
      return {
        success: false,
        configured: false,
        message: 'No HTTP mail key (RESEND_API_KEY/BREVO_API_KEY) or SMTP transporter could be initialized.',
      };
    }

    const resendKey = (process.env.RESEND_API_KEY || '').trim();
    const brevoKey = (process.env.BREVO_API_KEY || '').trim();

    let activeProvider = 'Ethereal Sandbox';
    if (resendKey) activeProvider = 'Resend API';
    else if (brevoKey) activeProvider = 'Brevo API';
    else if (isCustomSmtpConfigured) activeProvider = emailHost.includes('gmail') ? 'Gmail SMTP' : 'Custom SMTP';

    const dispatchedAtIst = formatIstDateTime(new Date());
    const senderAccount = process.env.EMAIL_FROM || emailUser || 'system-default';

    const htmlContent = buildBrandedEmailHtml({
      preheader: `Transactional email delivery test via ${activeProvider}.`,
      badgeText: 'System Diagnostic',
      title: 'Email Delivery Connected',
      subtitle: 'Your Stay In transactional email configuration is active and able to dispatch messages.',
      detailsRows: [
        { label: 'Active Provider', value: activeProvider },
        { label: 'Sender Account', value: senderAccount },
        { label: 'Dispatched At', value: dispatchedAtIst },
      ],
    });

    const info = await sendRawMail({
      from: resolveSenderAddress('Stay In'),
      to: testEmail,
      subject: 'Stay In | Delivery Diagnostic',
      text: `Stay In email delivery test succeeded.\n\nProvider: ${activeProvider}\nSender: ${senderAccount}\nDispatched At: ${dispatchedAtIst}\n\nStay In`,
      html: htmlContent,
    });

    return {
      success: true,
      configured: activeProvider !== 'Ethereal Sandbox',
      transporterType: activeProvider,
      messageId: info.messageId,
      previewUrl: info.previewUrl || null,
      message: `${activeProvider} connected successfully! Test email dispatched to ${testEmail}.`,
    };
  } catch (error) {
    return {
      success: false,
      configured: Boolean(hasHttpEmailProviderConfigured() || (process.env.EMAIL_USER && process.env.EMAIL_PASS)),
      error: error.message,
      message: `Email connection failed: ${error.message}. Verify your RESEND_API_KEY / BREVO_API_KEY / EMAIL_FROM or SMTP credentials.`,
    };
  }
}

/**
 * Executive HTML email wrapper for Stay In transactional messages
 */
function buildBrandedEmailHtml({ preheader = '', badgeText, title, subtitle, highlightBox = null, detailsRows = [], ctaText, ctaUrl, footerNote }) {
  const cleanBadge = escapeHtml((badgeText || '').replace(/^[^\w\s]+/, '').trim());
  const safeTitle = escapeHtml(title || '');
  const safePreheader = escapeHtml(preheader || '');
  const renderedRows = detailsRows
    .filter((row) => row && row.label && row.value !== undefined && row.value !== null && row.value !== '')
    .map(
      (row) => `
      <tr>
        <td style="padding: 10px 0; font-size: 13px; font-weight: 500; color: #64748b; border-bottom: 1px solid #f1f5f9;">${escapeHtml(row.label)}</td>
        <td style="padding: 10px 0; font-size: 13.5px; font-weight: 600; color: #0f172a; text-align: right; border-bottom: 1px solid #f1f5f9;">${escapeHtml(row.value)}</td>
      </tr>
    `
    )
    .join('');

  const highlightMarkup =
    highlightBox && highlightBox.code
      ? `
        <div style="background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 18px 20px; text-align: center; margin: 20px 0;">
          ${highlightBox.label ? `<div style="font-size: 11px; font-weight: 600; text-transform: uppercase; color: #64748b; letter-spacing: 0.06em; margin-bottom: 8px;">${escapeHtml(highlightBox.label)}</div>` : ''}
          <div style="font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 28px; font-weight: 700; color: #0f172a; letter-spacing: 6px;">${escapeHtml(highlightBox.code)}</div>
          ${highlightBox.note ? `<div style="font-size: 12px; color: #64748b; margin-top: 8px;">${escapeHtml(highlightBox.note)}</div>` : ''}
        </div>
      `
      : '';

  const safeHref = sanitizeUrl(ctaUrl);

  return `
  <!DOCTYPE html>
  <html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
  </head>
  <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #f8fafc; margin: 0; padding: 28px 16px; color: #0f172a; -webkit-font-smoothing: antialiased;">
    ${safePreheader ? `<div style="display:none;font-size:1px;color:#f8fafc;line-height:1px;max-height:0px;max-width:0px;opacity:0;overflow:hidden;">${safePreheader}</div>` : ''}
    <div style="max-width: 560px; margin: 0 auto; background-color: #ffffff; border-radius: 12px; overflow: hidden; border: 1px solid #e2e8f0;">
      <div style="padding: 22px 28px; border-bottom: 1px solid #f1f5f9;">
        <table role="presentation" style="width: 100%; border-collapse: collapse;">
          <tr>
            <td style="font-size: 19px; font-weight: 800; letter-spacing: -0.03em; color: #0f172a; text-align: left;">
              Stay <span style="color: #059669;">In</span>
            </td>
            <td style="text-align: right;">
              ${cleanBadge ? `<span style="display: inline-block; background-color: #f1f5f9; color: #475569; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.04em; padding: 4px 10px; border-radius: 6px;">${cleanBadge}</span>` : ''}
            </td>
          </tr>
        </table>
      </div>
      <div style="padding: 28px;">
        <div style="font-size: 20px; font-weight: 700; color: #0f172a; letter-spacing: -0.02em; line-height: 1.35; margin: 0 0 10px 0;">${safeTitle}</div>
        <div style="font-size: 14.5px; line-height: 1.65; color: #475569; margin: 0 0 22px 0;">${subtitle || ''}</div>

        ${highlightMarkup}

        ${
          renderedRows
            ? `
          <div style="background-color: #fcfcfd; border: 1px solid #f1f5f9; border-radius: 10px; padding: 4px 18px; margin: 20px 0;">
            <table role="presentation" style="width: 100%; border-collapse: collapse;">
              ${renderedRows}
            </table>
          </div>
        `
            : ''
        }

        ${
          ctaText && ctaUrl
            ? `
          <div style="text-align: left; margin: 24px 0 18px 0;">
            <a href="${escapeHtml(safeHref)}" style="display: inline-block; background-color: #0f172a; color: #ffffff; padding: 12px 24px; border-radius: 8px; font-size: 13.5px; font-weight: 600; text-decoration: none;" target="_blank" rel="noopener noreferrer">${escapeHtml(ctaText)}</a>
          </div>
        `
            : ''
        }

        ${footerNote ? `<div style="font-size: 12px; color: #64748b; line-height: 1.55; background-color: #f8fafc; border: 1px solid #f1f5f9; border-radius: 8px; padding: 12px 16px; margin-top: 20px;">${escapeHtml(footerNote)}</div>` : ''}
      </div>
      <div style="background-color: #fcfcfd; padding: 18px 28px; text-align: center; font-size: 11.5px; color: #94a3b8; border-top: 1px solid #f1f5f9; line-height: 1.6;">
        &copy; ${new Date().getFullYear()} Stay In &bull; Transactional Notification
      </div>
    </div>
  </body>
  </html>
  `;
}

/**
 * 1. Send Booking Request Email to Host (Fired when user clicks 'Confirm & Book')
 */
export async function sendBookingRequestToHostEmail({
  hostEmail,
  hostName = 'Host Partner',
  guestName,
  guestPhone,
  guestEmail,
  stayTitle,
  roomNumber,
  roomType = 'Standard',
  totalAmount,
  durationDisplay,
  checkIn,
  checkOut,
  bookingId,
  bookingReferenceId,
  dashboardUrl: customDashboardUrl,
}) {
  const hostDashboardUrl = customDashboardUrl || `${getPublicClientBaseUrl()}/host/dashboard?tab=users&subtab=requests`;
  const durationValue = durationDisplay || `${formatIstDate(checkIn)} - ${formatIstDate(checkOut)}`;
  const refValue = bookingReferenceId || bookingId;
  const formattedAmount = formatCurrencyInr(totalAmount);

  const htmlContent = buildBrandedEmailHtml({
    preheader: `New booking request from ${guestName || 'a guest'} for Room ${roomNumber} at ${stayTitle}.`,
    badgeText: 'Booking Request',
    title: 'New Booking Request',
    subtitle: `Hello ${escapeHtml(hostName)}, <strong>${escapeHtml(guestName || 'Guest')}</strong> has requested <strong>Room ${escapeHtml(roomNumber)} (${escapeHtml(roomType)})</strong> at <strong>${escapeHtml(stayTitle)}</strong>. Review the details and approve or decline the request in your dashboard.`,
    detailsRows: [
      { label: 'Booking Reference', value: refValue },
      { label: 'Guest Name', value: guestName || 'Guest' },
      { label: 'Guest Phone', value: guestPhone || 'Not provided' },
      { label: 'Guest Email', value: guestEmail || 'Not provided' },
      { label: 'Property', value: stayTitle },
      { label: 'Room', value: `Room ${roomNumber} (${roomType})` },
      { label: 'Stay Duration', value: durationValue },
      { label: 'Total Amount', value: formattedAmount },
      { label: 'Status', value: 'Pending Approval' },
    ],
    ctaText: 'Review Request',
    ctaUrl: hostDashboardUrl,
    footerNote: 'Approving this request opens a 10-minute payment window for the guest to submit their UPI transaction reference (UTR).',
  });

  return dispatchBrandedEmail({
    to: hostEmail,
    subject: 'Stay In | New Booking Request',
    text: `Hello ${hostName},\n\nYou have received a new booking request.\n\nBooking Reference: ${refValue}\nGuest: ${guestName || 'Guest'}\nPhone: ${guestPhone || 'Not provided'}\nEmail: ${guestEmail || 'Not provided'}\nProperty: ${stayTitle}\nRoom: Room ${roomNumber} (${roomType})\nDuration: ${durationValue}\nTotal Amount: ${formattedAmount}\nStatus: Pending Approval\n\nNext Action: Review and approve or decline this request in your dashboard:\n${hostDashboardUrl}\n\nStay In`,
    html: htmlContent,
    senderLabel: 'Stay In',
    simulatorLog: `[LOCAL EMAIL SIMULATOR] Host booking request alert dispatched to: ${hostEmail}`,
    successLog: `✅ Real Host Booking Alert dispatched to [${hostEmail}]`,
    errorLog: `❌ Failed to send host booking alert to [${hostEmail}]`,
  });
}

/**
 * 2. Send Booking Submitted Confirmation Email to Guest (Fired when user clicks 'Confirm & Book')
 */
export async function sendBookingSubmittedToGuestEmail({
  guestEmail,
  guestName = 'Guest',
  stayTitle,
  roomNumber,
  totalAmount,
  bookingId,
  bookingReferenceId,
  bookingUrl: customBookingUrl,
}) {
  const bookingUrl = customBookingUrl || `${getPublicClientBaseUrl()}/booking/${bookingId}`;
  const refValue = bookingReferenceId || bookingId;
  const formattedAmount = formatCurrencyInr(totalAmount);

  const htmlContent = buildBrandedEmailHtml({
    preheader: `Your booking request for Room ${roomNumber} at ${stayTitle} is pending host review.`,
    badgeText: 'Request Submitted',
    title: 'Booking Request Submitted',
    subtitle: `Hello ${escapeHtml(guestName)}, your booking request for <strong>Room ${escapeHtml(roomNumber)}</strong> at <strong>${escapeHtml(stayTitle)}</strong> has been sent to the host. You will receive an email once your request is reviewed.`,
    detailsRows: [
      { label: 'Booking Reference', value: refValue },
      { label: 'Property', value: stayTitle },
      { label: 'Room', value: `Room ${roomNumber}` },
      { label: 'Total Amount', value: formattedAmount },
      { label: 'Status', value: 'Pending Host Approval' },
    ],
    ctaText: 'View Booking Status',
    ctaUrl: bookingUrl,
    footerNote: 'No payment is required until the host approves your slot.',
  });

  return dispatchBrandedEmail({
    to: guestEmail,
    subject: 'Stay In | Booking Request Submitted',
    text: `Hello ${guestName},\n\nYour booking request has been submitted.\n\nBooking Reference: ${refValue}\nProperty: ${stayTitle}\nRoom: Room ${roomNumber}\nTotal Amount: ${formattedAmount}\nStatus: Pending Host Approval\n\nNext Action: Wait for host approval. Track your status here:\n${bookingUrl}\n\nStay In`,
    html: htmlContent,
    senderLabel: 'Stay In',
    simulatorLog: `[LOCAL EMAIL SIMULATOR] Guest booking submitted alert to: ${guestEmail}`,
    successLog: `✅ Real Guest Submission Alert dispatched to [${guestEmail}]`,
    errorLog: `❌ Failed to send guest booking submitted alert to [${guestEmail}]`,
  });
}

/**
 * 3. Send Booking Approved Email to Guest (Fired when host clicks 'Approve')
 */
export async function sendBookingApprovedToGuestEmail({
  guestEmail,
  guestName = 'Guest',
  stayTitle,
  roomNumber,
  totalAmount,
  paymentDeadline,
  bookingId,
  bookingReferenceId,
  bookingUrl: customBookingUrl,
}) {
  const bookingUrl = customBookingUrl || `${getPublicClientBaseUrl()}/booking/${bookingId}`;
  const refValue = bookingReferenceId || bookingId;
  const formattedAmount = formatCurrencyInr(totalAmount);
  const istDeadline = formatIstDateTime(paymentDeadline);
  const deadlineDisplay = istDeadline ? `${istDeadline} (10-minute window)` : 'Within 10 minutes of approval';

  const htmlContent = buildBrandedEmailHtml({
    preheader: `Your booking request at ${stayTitle} was accepted. Complete payment before the expiry time.`,
    badgeText: 'Request Accepted',
    title: 'Booking Request Accepted',
    subtitle: `Hello ${escapeHtml(guestName)}, the host has accepted your booking request for <strong>Room ${escapeHtml(roomNumber)}</strong> at <strong>${escapeHtml(stayTitle)}</strong>. Complete your UPI payment and submit the 12-digit UTR before the deadline below to hold your room.`,
    detailsRows: [
      { label: 'Booking Reference', value: refValue },
      { label: 'Property', value: stayTitle },
      { label: 'Room', value: `Room ${roomNumber}` },
      { label: 'Amount Due', value: formattedAmount },
      { label: 'Payment Deadline', value: deadlineDisplay },
      { label: 'Status', value: 'Awaiting Payment' },
    ],
    ctaText: 'Complete Payment',
    ctaUrl: bookingUrl,
    footerNote: 'Unpaid reservations automatically release after the payment deadline expires.',
  });

  return dispatchBrandedEmail({
    to: guestEmail,
    subject: 'Stay In | Booking Request Accepted',
    text: `Hello ${guestName},\n\nYour booking request has been accepted by the host.\n\nBooking Reference: ${refValue}\nProperty: ${stayTitle}\nRoom: Room ${roomNumber}\nAmount Due: ${formattedAmount}\nPayment Deadline: ${deadlineDisplay}\nStatus: Awaiting Payment\n\nNext Action: Pay via UPI and submit your 12-digit UTR before the deadline:\n${bookingUrl}\n\nStay In`,
    html: htmlContent,
    senderLabel: 'Stay In',
    simulatorLog: `[LOCAL EMAIL SIMULATOR] Guest booking approved alert to: ${guestEmail}`,
    successLog: `✅ Real Guest Approval Alert dispatched to [${guestEmail}]`,
    errorLog: `❌ Failed to send guest booking approved alert to [${guestEmail}]`,
  });
}

/**
 * 4. Send Booking Rejected Email to Guest (Fired when host clicks 'Reject')
 */
export async function sendBookingRejectedToGuestEmail({
  guestEmail,
  guestName = 'Guest',
  stayTitle,
  roomNumber,
  bookingReferenceId,
  exploreUrl: customExploreUrl,
}) {
  const clientUrl = customExploreUrl || getPublicClientBaseUrl();
  const refValue = bookingReferenceId || 'N/A';

  const htmlContent = buildBrandedEmailHtml({
    preheader: `Update on your booking request for ${stayTitle}.`,
    badgeText: 'Booking Update',
    title: 'Booking Request Not Accepted',
    subtitle: `Hello ${escapeHtml(guestName)}, the host was unable to accommodate your request for <strong>Room ${escapeHtml(roomNumber)}</strong> at <strong>${escapeHtml(stayTitle)}</strong> for your selected dates.`,
    detailsRows: [
      { label: 'Booking Reference', value: refValue },
      { label: 'Property', value: stayTitle },
      { label: 'Room', value: `Room ${roomNumber}` },
      { label: 'Status', value: 'Declined by Host' },
    ],
    ctaText: 'Browse Available Stays',
    ctaUrl: clientUrl,
    footerNote: 'No payment was collected for this request. You can submit a request for another room or property anytime.',
  });

  return dispatchBrandedEmail({
    to: guestEmail,
    subject: 'Stay In | Booking Request Update',
    text: `Hello ${guestName},\n\nThe host could not accept your booking request.\n\nBooking Reference: ${refValue}\nProperty: ${stayTitle}\nRoom: Room ${roomNumber}\nStatus: Declined by Host\n\nNext Action: No charge was made. Browse other available stays at:\n${clientUrl}\n\nStay In`,
    html: htmlContent,
    senderLabel: 'Stay In',
    simulatorLog: `[LOCAL EMAIL SIMULATOR] Guest booking declined alert to: ${guestEmail}`,
    successLog: `✅ Real Guest Rejection Alert dispatched to [${guestEmail}]`,
    errorLog: `❌ Failed to send guest booking rejected alert to [${guestEmail}]`,
  });
}

/**
 * 5. Send Booking Confirmed Email to Guest (Fired when payment is verified and confirmed)
 */
export async function sendBookingConfirmedEmail({
  guestEmail,
  guestName = 'Guest',
  stayTitle,
  roomNumber,
  totalAmount,
  checkInCode,
  bookingId,
  bookingReferenceId,
  bookingUrl: customBookingUrl,
}) {
  const bookingUrl = customBookingUrl || `${getPublicClientBaseUrl()}/booking/${bookingId}`;
  const refValue = bookingReferenceId || bookingId;
  const formattedAmount = formatCurrencyInr(totalAmount);

  const cleanPassDigits = String(checkInCode || '').replace(/\s+/g, '');
  const formattedPassCode = /^\d{8}$/.test(cleanPassDigits)
    ? `${cleanPassDigits.slice(0, 4)} ${cleanPassDigits.slice(4)}`
    : (checkInCode || '');

  const htmlContent = buildBrandedEmailHtml({
    preheader: `Your reservation for Room ${roomNumber} at ${stayTitle} is confirmed.`,
    badgeText: 'Confirmed',
    title: 'Booking Confirmed',
    subtitle: `Hello ${escapeHtml(guestName)}, your payment has been verified and your reservation for <strong>Room ${escapeHtml(roomNumber)}</strong> at <strong>${escapeHtml(stayTitle)}</strong> is confirmed.`,
    detailsRows: [
      { label: 'Booking Reference', value: refValue },
      { label: 'Property', value: stayTitle },
      { label: 'Room', value: `Room ${roomNumber}` },
      { label: 'Amount Paid', value: formattedAmount },
      { label: 'Check-In Pass Code', value: formattedPassCode || 'Available on Resident Pass' },
      { label: 'Status', value: 'Confirmed' },
    ],
    ctaText: 'View Resident ID Pass',
    ctaUrl: bookingUrl,
    footerNote: 'Present your Resident ID Pass or Check-In Pass Code when checking in at the property.',
  });

  return dispatchBrandedEmail({
    to: guestEmail,
    subject: 'Stay In | Booking Confirmed',
    text: `Hello ${guestName},\n\nYour payment is verified and your booking is confirmed.\n\nBooking Reference: ${refValue}\nProperty: ${stayTitle}\nRoom: Room ${roomNumber}\nAmount Paid: ${formattedAmount}\nCheck-In Pass Code: ${formattedPassCode || 'Available on Resident Pass'}\nStatus: Confirmed\n\nNext Action: Present your Resident ID Pass at check-in:\n${bookingUrl}\n\nStay In`,
    html: htmlContent,
    senderLabel: 'Stay In',
    simulatorLog: `[LOCAL EMAIL SIMULATOR] Guest booking confirmed alert to: ${guestEmail}`,
    successLog: `✅ Real Guest Confirmation Alert dispatched to [${guestEmail}]`,
    errorLog: `❌ Failed to send guest booking confirmed alert to [${guestEmail}]`,
  });
}

/**
 * Send 6-Digit Email Verification OTP for Registration / Login
 * @param {Object} options
 * @param {string} options.to - Recipient email address
 * @param {string} options.name - User/Host name
 * @param {string} options.otp - 6-digit verification code
 * @param {string} options.purpose - 'Registration' | 'Login'
 * @param {string} options.role - 'user' | 'host'
 */
export async function sendEmailVerificationOtp({ to, name, otp, purpose = 'Verification', role = 'user' }) {
  const roleLabel = role === 'host' ? 'Host Partner' : 'Guest Member';
  const greetingName = escapeHtml(name || 'there');

  const htmlContent = buildBrandedEmailHtml({
    preheader: `Your 6-digit verification code for ${purpose} on Stay In (valid for 10 minutes).`,
    badgeText: `${roleLabel} • Verification`,
    title: 'Account Verification Code',
    subtitle: `Hello ${greetingName}, enter the 6-digit code below to verify <strong>${escapeHtml(to)}</strong> for <strong>${escapeHtml(purpose)}</strong> on Stay In.`,
    highlightBox: {
      label: 'Verification Code',
      code: otp || '',
      note: 'Valid for 10 minutes',
    },
    footerNote: 'Do not share this verification code with anyone. Stay In staff will never ask for this code.',
  });

  return dispatchBrandedEmail({
    to,
    subject: 'Stay In | Account Verification Code',
    text: `Hello ${name || 'there'},\n\nYour 6-digit verification code for Stay In (${purpose}) is: ${otp}\n\nAccount: ${to}\nValidity: 10 minutes\n\nDo not share this code with anyone.\n\nStay In`,
    html: htmlContent,
    senderLabel: 'Stay In',
    simulatorLog: `[LOCAL EMAIL SIMULATOR] Email OTP for [${to}] (${purpose}): ${otp}`,
    successLog: `✅ Real OTP Email dispatched to [${to}]`,
    errorLog: `❌ Failed to send OTP email to [${to}]`,
    extraResult: { otp },
  });
}

/**
 * 6. Send Subscription Request Email to Admin (Fired when host submits plan payment)
 */
export async function sendSubscriptionRequestToAdminEmail({
  hostName,
  hostEmail,
  hostPhone,
  stayTitle,
  planLabel,
  durationMonths,
  amount,
  transactionRef,
  startMonthLabel,
  adminUrl: customAdminUrl,
}) {
  const adminEmail = process.env.ADMIN_EMAIL || process.env.EMAIL_USER;
  if (!adminEmail) return { success: false, reason: 'No admin email configured' };

  const adminUrl = customAdminUrl || `${getPublicClientBaseUrl()}/enter`;
  const formattedAmount = formatCurrencyInr(amount);
  const resolvedPlan = planLabel || `${durationMonths} Month(s)`;

  const htmlContent = buildBrandedEmailHtml({
    preheader: `Host ${hostName} submitted a subscription payment for verification.`,
    badgeText: 'Admin Action',
    title: 'Subscription Payment Submitted',
    subtitle: `Host <strong>${escapeHtml(hostName)}</strong> submitted a UPI subscription payment for <strong>${escapeHtml(stayTitle || 'Listing')}</strong>. Verify the 12-digit UTR in the admin panel.`,
    detailsRows: [
      { label: 'Host Name', value: hostName },
      { label: 'Host Email', value: hostEmail || 'N/A' },
      { label: 'Host Phone', value: hostPhone || 'N/A' },
      { label: 'Property / Stay', value: stayTitle || 'General Host Account' },
      { label: 'Subscription Plan', value: resolvedPlan },
      { label: 'Plan Duration', value: `${durationMonths} Month(s)` },
      { label: 'Amount Paid', value: formattedAmount },
      { label: '12-Digit UTR', value: transactionRef },
      { label: 'Validity Schedule', value: startMonthLabel || 'Immediate' },
      { label: 'Status', value: 'Pending Admin Verification' },
    ],
    ctaText: 'Review Subscription Payment',
    ctaUrl: adminUrl,
    footerNote: 'Verify the UTR against your bank statement in Admin > Subscriptions.',
  });

  return dispatchBrandedEmail({
    to: adminEmail,
    subject: 'Stay In | Subscription Update',
    text: `Hello Admin,\n\nHost ${hostName} submitted a subscription payment for verification.\n\nProperty: ${stayTitle || 'General Host Account'}\nPlan: ${resolvedPlan}\nDuration: ${durationMonths} Month(s)\nAmount: ${formattedAmount}\nUTR: ${transactionRef}\nSchedule: ${startMonthLabel || 'Immediate'}\n\nNext Action: Verify the UTR in the Admin panel:\n${adminUrl}\n\nStay In`,
    html: htmlContent,
    senderLabel: 'Stay In',
    simulatorLog: `[LOCAL EMAIL SIMULATOR] Subscription request alert to admin: ${adminEmail}`,
    successLog: `✅ Real Admin Subscription Alert dispatched to [${adminEmail}]`,
    errorLog: `❌ Failed to send subscription alert to admin [${adminEmail}]`,
  });
}

/**
 * 7. Send Subscription Activated Email to Host (Fired when admin approves plan)
 */
export async function sendSubscriptionActivatedToHostEmail({
  hostEmail,
  hostName,
  planLabel,
  durationMonths,
  amount,
  transactionRef,
  validUntil,
  isApprovedHost = true,
  dashboardUrl: customDashboardUrl,
}) {
  const hostDashboardUrl = customDashboardUrl || `${getPublicClientBaseUrl()}/host/dashboard`;
  const resolvedPlan = planLabel || `${durationMonths} Month(s)`;
  const numericAmount = Number(amount || 0);
  const formattedAmount = formatCurrencyInr(numericAmount);
  const listingStatus = isApprovedHost ? 'Live & Accepting Bookings' : 'Active Subscription (Pending Final Review)';

  const detailsRows = [
    { label: 'Host Partner', value: hostName },
    { label: 'Activated Plan', value: resolvedPlan },
    { label: 'Plan Duration', value: `${durationMonths} Month(s)` },
    ...(numericAmount > 0 ? [{ label: 'Amount Paid', value: formattedAmount }] : []),
    { label: 'Payment Reference', value: transactionRef || 'Verified' },
    { label: 'Valid Until', value: validUntil },
    { label: 'Listing Status', value: listingStatus },
  ];

  const htmlContent = buildBrandedEmailHtml({
    preheader: `Your Stay In subscription (${resolvedPlan}) is active until ${validUntil}.`,
    badgeText: 'Subscription Active',
    title: 'Subscription Activated',
    subtitle: `Hello ${escapeHtml(hostName || 'Host Partner')}, your subscription has been activated. ${
      isApprovedHost
        ? 'Your property listing is now live and visible to guests.'
        : 'Your property listing will go live once final review is completed.'
    }`,
    detailsRows,
    ctaText: 'Open Host Dashboard',
    ctaUrl: hostDashboardUrl,
    footerNote: 'Manage rooms, availability, and incoming guest requests from your Host Dashboard.',
  });

  return dispatchBrandedEmail({
    to: hostEmail,
    subject: 'Stay In | Subscription Update',
    text: `Hello ${hostName || 'Host Partner'},\n\nYour Stay In subscription is active.\n\nPlan: ${resolvedPlan}\nDuration: ${durationMonths} Month(s)${numericAmount > 0 ? `\nAmount Paid: ${formattedAmount}` : ''}\nPayment Reference: ${transactionRef || 'Verified'}\nValid Until: ${validUntil}\nStatus: ${listingStatus}\n\nNext Action: Manage your property in the Host Dashboard:\n${hostDashboardUrl}\n\nStay In`,
    html: htmlContent,
    senderLabel: 'Stay In',
    simulatorLog: `[LOCAL EMAIL SIMULATOR] Subscription activated email to: ${hostEmail}`,
    successLog: `✅ Real Host Subscription Activated email dispatched to [${hostEmail}]`,
    errorLog: `❌ Failed to send subscription activated email to [${hostEmail}]`,
  });
}

/**
 * 7b. Send New Property Submission Alert to Admin (Fired when host submits property for approval)
 */
export async function sendPropertySubmissionToAdminEmail({
  hostName,
  hostEmail,
  hostPhone,
  propertyName,
  propertyType,
  location,
  roomCount = 0,
  adminUrl: customAdminUrl,
}) {
  const adminEmail = process.env.ADMIN_EMAIL || process.env.EMAIL_USER;
  if (!adminEmail) return { success: false, reason: 'No admin email configured' };

  const adminUrl = customAdminUrl || `${getPublicClientBaseUrl()}/enter`;

  const htmlContent = buildBrandedEmailHtml({
    preheader: `New property submission from ${hostName || 'a host'} awaits review.`,
    badgeText: 'Property Submission',
    title: 'New Property Submitted for Review',
    subtitle: `Host <strong>${escapeHtml(hostName || 'Partner')}</strong> submitted <strong>${escapeHtml(propertyName || 'a new property')}</strong> for admin verification.`,
    detailsRows: [
      { label: 'Host Name', value: hostName || 'N/A' },
      { label: 'Host Email', value: hostEmail || 'N/A' },
      { label: 'Host Phone', value: hostPhone || 'N/A' },
      { label: 'Property Name', value: propertyName || 'Untitled Property' },
      { label: 'Property Type', value: propertyType || 'Stay' },
      { label: 'Location', value: location || 'N/A' },
      { label: 'Total Rooms', value: String(roomCount || 0) },
      { label: 'Status', value: 'Pending Approval' },
    ],
    ctaText: 'Review in Admin Panel',
    ctaUrl: adminUrl,
    footerNote: 'Approve or reject this property listing from the Admin Dashboard.',
  });

  return dispatchBrandedEmail({
    to: adminEmail,
    subject: 'Stay In | New Property Submission',
    text: `Hello Admin,\n\nA new property listing has been submitted for approval.\n\nHost: ${hostName || 'Partner'} (${hostEmail || 'N/A'})\nProperty: ${propertyName || 'Listing'} (${propertyType || 'Stay'})\nLocation: ${location || 'N/A'}\nTotal Rooms: ${roomCount || 0}\nStatus: Pending Approval\n\nNext Action: Review the property in the Admin Panel:\n${adminUrl}\n\nStay In`,
    html: htmlContent,
    senderLabel: 'Stay In',
    simulatorLog: `[LOCAL EMAIL SIMULATOR] Property submission alert to admin: ${adminEmail}`,
    successLog: `✅ Real Admin Property Submission Alert dispatched to [${adminEmail}]`,
    errorLog: `❌ Failed to send property submission alert to admin [${adminEmail}]`,
  });
}

/**
 * 7c. Send Property Approved Email to Host (Fired when admin approves property)
 */
export async function sendPropertyApprovedToHostEmail({
  hostEmail,
  hostName,
  propertyName,
  propertyType,
  isLive = false,
  dashboardUrl: customDashboardUrl,
}) {
  const hostDashboardUrl = customDashboardUrl || `${getPublicClientBaseUrl()}/host/dashboard`;

  const htmlContent = buildBrandedEmailHtml({
    preheader: `Your property ${propertyName || 'listing'} has been approved on Stay In.`,
    badgeText: 'Property Approved',
    title: 'Property Approved',
    subtitle: `Hello ${escapeHtml(hostName || 'Host')}, your property <strong>${escapeHtml(propertyName || 'listing')}</strong> has been approved by the Stay In administration. ${
      isLive
        ? 'Your listing is now live and visible to guests.'
        : 'Activate a subscription plan from your Host Dashboard to publish your listing to guests.'
    }`,
    detailsRows: [
      { label: 'Host Partner', value: hostName || 'N/A' },
      { label: 'Property Name', value: propertyName || 'Your Property' },
      { label: 'Property Type', value: propertyType || 'Stay' },
      { label: 'Approval Status', value: 'Approved' },
      { label: 'Listing Visibility', value: isLive ? 'Live & Accepting Bookings' : 'Awaiting Active Plan' },
    ],
    ctaText: 'Open Host Dashboard',
    ctaUrl: hostDashboardUrl,
    footerNote: 'Manage your rooms, pricing, and bookings anytime from your Host Dashboard.',
  });

  return dispatchBrandedEmail({
    to: hostEmail,
    subject: 'Stay In | Property Approval Update',
    text: `Hello ${hostName || 'Host'},\n\nYour property "${propertyName || 'Listing'}" has been approved.\n\nStatus: Approved\nVisibility: ${isLive ? 'Live & Accepting Bookings' : 'Awaiting Active Plan'}\n\nNext Action: ${isLive ? 'Manage bookings in your Host Dashboard' : 'Activate a subscription plan to go live'}:\n${hostDashboardUrl}\n\nStay In`,
    html: htmlContent,
    senderLabel: 'Stay In',
    simulatorLog: `[LOCAL EMAIL SIMULATOR] Property approved email to host: ${hostEmail}`,
    successLog: `✅ Real Host Property Approved email dispatched to [${hostEmail}]`,
    errorLog: `❌ Failed to send property approved email to host [${hostEmail}]`,
  });
}

/**
 * 7d. Send Property Rejected Email to Host (Fired when admin rejects host/property application)
 */
export async function sendPropertyRejectedToHostEmail({
  hostEmail,
  hostName = 'Host',
  propertyName = 'Your Property',
  propertyType = 'Stay',
  rejectionReason = 'Please review your property details and re-submit for verification.',
  dashboardUrl: customDashboardUrl,
}) {
  const hostDashboardUrl = customDashboardUrl || `${getPublicClientBaseUrl()}/host/dashboard`;

  const htmlContent = buildBrandedEmailHtml({
    preheader: `Verification update for your property ${propertyName}.`,
    badgeText: 'Property Review',
    title: 'Property Review Update',
    subtitle: `Hello ${escapeHtml(hostName)}, our review team evaluated <strong>${escapeHtml(propertyName)}</strong> and could not approve it in its current state.`,
    detailsRows: [
      { label: 'Host Partner', value: hostName },
      { label: 'Property Name', value: propertyName },
      { label: 'Property Type', value: propertyType },
      { label: 'Status', value: 'Not Approved' },
      { label: 'Reason', value: rejectionReason },
    ],
    ctaText: 'Update & Resubmit',
    ctaUrl: hostDashboardUrl,
    footerNote: 'Update the requested details or verification documents from your Host Dashboard and resubmit.',
  });

  return dispatchBrandedEmail({
    to: hostEmail,
    subject: 'Stay In | Property Review Update',
    text: `Hello ${hostName},\n\nYour property "${propertyName}" could not be approved.\n\nStatus: Not Approved\nReason: ${rejectionReason}\n\nNext Action: Update and resubmit your listing in the Host Dashboard:\n${hostDashboardUrl}\n\nStay In`,
    html: htmlContent,
    senderLabel: 'Stay In',
    simulatorLog: `[LOCAL EMAIL SIMULATOR] Property rejected email to host: ${hostEmail}`,
    successLog: `✅ Real Host Property Rejected email dispatched to [${hostEmail}]`,
    errorLog: `❌ Failed to send property rejected email to host [${hostEmail}]`,
  });
}

/**
 * 8. Send Subscription Rejected Email to Host (Fired when admin rejects plan payment)
 */
export async function sendSubscriptionRejectedToHostEmail({
  hostEmail,
  hostName,
  planLabel,
  amount,
  transactionRef,
  rejectionReason,
  retryUrl: customRetryUrl,
}) {
  const retryUrl = customRetryUrl || `${getPublicClientBaseUrl()}/host/subscription`;
  const formattedAmount = formatCurrencyInr(amount);
  const resolvedReason = rejectionReason || 'UTR did not match bank statement records';

  const htmlContent = buildBrandedEmailHtml({
    preheader: `Verification update for your ${planLabel} subscription payment.`,
    badgeText: 'Subscription Update',
    title: 'Subscription Payment Could Not Be Verified',
    subtitle: `Hello ${escapeHtml(hostName || 'Host Partner')}, the administration could not verify your submitted payment for <strong>${escapeHtml(planLabel)}</strong>.`,
    detailsRows: [
      { label: 'Host Partner', value: hostName || 'Host Partner' },
      { label: 'Plan', value: planLabel },
      ...(Number(amount || 0) > 0 ? [{ label: 'Amount', value: formattedAmount }] : []),
      { label: 'Submitted UTR', value: transactionRef || 'N/A' },
      { label: 'Status', value: 'Verification Unsuccessful' },
      { label: 'Reason', value: resolvedReason },
    ],
    ctaText: 'Resubmit Subscription Payment',
    ctaUrl: retryUrl,
    footerNote: 'Confirm the 12-digit UTR from your UPI transaction receipt before submitting again.',
  });

  return dispatchBrandedEmail({
    to: hostEmail,
    subject: 'Stay In | Subscription Update',
    text: `Hello ${hostName || 'Host Partner'},\n\nYour subscription payment could not be verified.\n\nPlan: ${planLabel}${Number(amount || 0) > 0 ? `\nAmount: ${formattedAmount}` : ''}\nSubmitted UTR: ${transactionRef || 'N/A'}\nReason: ${resolvedReason}\n\nNext Action: Verify your 12-digit UTR and resubmit at:\n${retryUrl}\n\nStay In`,
    html: htmlContent,
    senderLabel: 'Stay In',
    simulatorLog: `[LOCAL EMAIL SIMULATOR] Subscription rejected email to: ${hostEmail}`,
    successLog: `✅ Real Host Subscription Rejected email dispatched to [${hostEmail}]`,
    errorLog: `❌ Failed to send subscription rejected email to [${hostEmail}]`,
  });
}

/**
 * Helper to resolve the accessible frontend website base URL
 * Prioritizes:
 * 1. Explicit PUBLIC_CLIENT_URL or WEBSITE_URL (e.g. production domain)
 * 2. Request origin if not localhost
 * 3. Configured CLIENT_URL or FRONTEND_URL if not localhost
 * 4. Local network IPv4 address (e.g. http://192.168.1.6:5173) so phones on local Wi-Fi can open links
 * 5. Fallback to CLIENT_URL
 */
export function getPublicClientBaseUrl(req) {
  if (process.env.PUBLIC_CLIENT_URL && !process.env.PUBLIC_CLIENT_URL.includes('localhost') && !process.env.PUBLIC_CLIENT_URL.includes('127.0.0.1')) {
    return process.env.PUBLIC_CLIENT_URL.replace(/\/+$/, '');
  }
  if (process.env.WEBSITE_URL && !process.env.WEBSITE_URL.includes('localhost') && !process.env.WEBSITE_URL.includes('127.0.0.1')) {
    return process.env.WEBSITE_URL.replace(/\/+$/, '');
  }

  let reqOrigin = '';
  try {
    reqOrigin = req?.get ? (req.get('origin') || (req.headers?.referer ? new URL(req.headers.referer).origin : '')) : '';
  } catch {
    reqOrigin = '';
  }
  if (reqOrigin && !reqOrigin.includes('localhost') && !reqOrigin.includes('127.0.0.1')) {
    return reqOrigin.replace(/\/+$/, '');
  }

  if (process.env.CLIENT_URL && !process.env.CLIENT_URL.includes('localhost') && !process.env.CLIENT_URL.includes('127.0.0.1')) {
    return process.env.CLIENT_URL.replace(/\/+$/, '');
  }
  if (process.env.FRONTEND_URL && !process.env.FRONTEND_URL.includes('localhost') && !process.env.FRONTEND_URL.includes('127.0.0.1')) {
    return process.env.FRONTEND_URL.replace(/\/+$/, '');
  }

  if (reqOrigin && (reqOrigin.includes('192.168.') || reqOrigin.includes('10.') || reqOrigin.includes('172.'))) {
    return reqOrigin.replace(/\/+$/, '');
  }

  try {
    const interfaces = os.networkInterfaces();
    for (const name of Object.keys(interfaces)) {
      for (const net of interfaces[name] || []) {
        if (net.family === 'IPv4' && !net.internal && net.address.startsWith('192.168.')) {
          return `http://${net.address}:5173`;
        }
      }
    }
    for (const name of Object.keys(interfaces)) {
      for (const net of interfaces[name] || []) {
        if (net.family === 'IPv4' && !net.internal) {
          return `http://${net.address}:5173`;
        }
      }
    }
  } catch (_) {}

  return (process.env.CLIENT_URL || 'http://localhost:5173').replace(/\/+$/, '');
}

/**
 * 9. Send Guest Payment Submitted Email to Host (Fired when guest submits UTR)
 */
export async function sendPaymentSubmittedToHostEmail({
  hostEmail,
  hostName = 'Host Partner',
  guestName,
  roomCategory,
  roomType,
  roomNumber,
  durationDisplay,
  rateUnit,
  bookedMonths,
  checkIn,
  checkOut,
  amount,
  transactionRef,
  bookingId,
  dashboardUrl: customDashboardUrl,
  isExtension = false,
  targetMonthLabel = '',
}) {
  const hostDashboardUrl = customDashboardUrl || `${getPublicClientBaseUrl()}/host/dashboard?tab=users&subtab=requests`;

  const isMonthly = rateUnit === '/month' || (Array.isArray(bookedMonths) && bookedMonths.length > 0);
  const accommodationTimingLabel = isMonthly ? 'Booked Months' : 'Booked Dates';
  let accommodationTimingValue = '';

  if (isMonthly) {
    if (Array.isArray(bookedMonths) && bookedMonths.length > 0) {
      accommodationTimingValue = bookedMonths
        .map((m) => {
          if (/^\d{4}-\d{2}$/.test(m)) {
            const [y, mon] = m.split('-');
            return new Date(Number(y), Number(mon) - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric', timeZone: 'Asia/Kolkata' });
          }
          return m;
        })
        .join(', ');
    } else if (checkIn && checkOut) {
      const start = new Date(checkIn).toLocaleDateString('en-IN', { month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
      const end = new Date(checkOut).toLocaleDateString('en-IN', { month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' });
      accommodationTimingValue = start === end ? start : `${start} – ${end}`;
    } else {
      accommodationTimingValue = durationDisplay || 'Monthly Stay';
    }
  } else {
    if (checkIn && checkOut) {
      const start = formatIstDate(checkIn);
      const end = formatIstDate(checkOut);
      accommodationTimingValue = `${start} to ${end}`;
    } else {
      accommodationTimingValue = durationDisplay || 'Short Stay';
    }
  }

  const resolvedCategory = roomCategory || roomType || 'Standard';
  const cleanUtr = String(transactionRef || '').replace(/\s+/g, '').trim();
  const formattedUtr = /^[a-zA-Z0-9]{12}$/.test(cleanUtr)
    ? `${cleanUtr.slice(0, 4)} ${cleanUtr.slice(4, 8)} ${cleanUtr.slice(8, 12)}`
    : (transactionRef || '');
  const formattedAmount = formatCurrencyInr(amount);
  const timingValue = targetMonthLabel || accommodationTimingValue;
  const resolvedDuration = isExtension ? targetMonthLabel || 'Next Month' : (durationDisplay || (isMonthly ? '1 Month' : '1 Night'));

  const htmlContent = buildBrandedEmailHtml({
    preheader: `${guestName || 'Guest'} submitted a UPI payment for Room ${roomNumber}. Verify the UTR in your dashboard.`,
    badgeText: isExtension ? 'Extension Payment' : 'Payment Submitted',
    title: isExtension
      ? 'Stay Extension Payment Submitted'
      : 'Booking Payment Submitted',
    subtitle: isExtension
      ? `Hello ${escapeHtml(hostName)}, resident <strong>${escapeHtml(guestName || 'Guest')}</strong> submitted a UPI extension payment for <strong>Room ${escapeHtml(roomNumber)} (${escapeHtml(resolvedCategory)})</strong>${targetMonthLabel ? ` for <strong>${escapeHtml(targetMonthLabel)}</strong>` : ''}. Match the UTR against your bank statement to confirm the extension.`
      : `Hello ${escapeHtml(hostName)}, guest <strong>${escapeHtml(guestName || 'Guest')}</strong> submitted a UPI payment for <strong>Room ${escapeHtml(roomNumber)} (${escapeHtml(resolvedCategory)})</strong>. Verify the UTR against your bank statement to issue their check-in pass.`,
    detailsRows: [
      { label: 'Guest Name', value: guestName || 'Guest' },
      { label: 'Room', value: `Room ${roomNumber} (${resolvedCategory})` },
      { label: 'Duration', value: resolvedDuration },
      { label: accommodationTimingLabel, value: timingValue },
      { label: 'Amount Paid', value: formattedAmount },
      { label: 'UPI Reference (UTR)', value: formattedUtr || 'N/A' },
      { label: 'Status', value: isExtension ? 'Pending Extension Verification' : 'Pending Payment Verification' },
    ],
    ctaText: isExtension ? 'Verify Extension Payment' : 'Verify Payment',
    ctaUrl: hostDashboardUrl,
    footerNote: isExtension
      ? 'Verifying this UTR extends the resident pass for the next billing period.'
      : 'Verifying this UTR confirms the booking and issues the guest check-in pass code.',
  });

  return dispatchBrandedEmail({
    to: hostEmail,
    subject: 'Stay In | Booking Payment Submitted',
    text: `Hello ${hostName},\n\n${isExtension ? 'A stay extension payment' : 'A booking payment'} has been submitted for verification.\n\nGuest: ${guestName || 'Guest'}\nRoom: Room ${roomNumber} (${resolvedCategory})\nDuration: ${resolvedDuration}\n${accommodationTimingLabel}: ${timingValue}\nAmount Paid: ${formattedAmount}\nUPI Reference (UTR): ${formattedUtr || 'N/A'}\nStatus: ${isExtension ? 'Pending Extension Verification' : 'Pending Payment Verification'}\n\nNext Action: Verify the UTR in your Host Dashboard:\n${hostDashboardUrl}\n\nStay In`,
    html: htmlContent,
    senderLabel: 'Stay In',
    simulatorLog: `[LOCAL EMAIL SIMULATOR] Guest payment submitted alert to host: ${hostEmail}`,
    successLog: `✅ Real Host Payment Submission Alert dispatched to [${hostEmail}]`,
    errorLog: `❌ Failed to send host payment submission alert to [${hostEmail}]`,
  });
}

/**
 * 9b. Send Payment Rejected / Recheck Request Email to Guest (Fired when host rejects or asks to recheck UTR)
 */
export async function sendPaymentRejectedToGuestEmail({
  guestEmail,
  guestName = 'Guest',
  stayTitle,
  roomNumber,
  transactionRef,
  rejectionReason = 'UTR did not match host bank statement records.',
  canResubmit = true,
  bookingId,
  bookingReferenceId,
  isExtension = false,
  bookingUrl: customBookingUrl,
}) {
  const bookingUrl =
    customBookingUrl ||
    `${getPublicClientBaseUrl()}/booking/${bookingId}`;
  const refValue = bookingReferenceId || bookingId || 'N/A';

  const htmlContent = buildBrandedEmailHtml({
    preheader: `Payment verification update for Room ${roomNumber} at ${stayTitle || 'your stay'}.`,
    badgeText: canResubmit ? 'Resubmission Needed' : 'Payment Update',
    title: 'Payment Verification Update',
    subtitle: `Hello ${escapeHtml(guestName)}, the host for <strong>${escapeHtml(stayTitle || 'your stay')}</strong> (Room ${escapeHtml(roomNumber)}) could not verify your ${isExtension ? 'extension ' : ''}payment reference.${
      canResubmit ? ' Check your UPI receipt and resubmit the 12-digit UTR using the link below.' : ''
    }`,
    detailsRows: [
      { label: 'Booking Reference', value: refValue },
      { label: 'Property', value: stayTitle || 'Stay In Property' },
      { label: 'Room', value: `Room ${roomNumber}` },
      { label: 'Submitted UTR', value: transactionRef || 'N/A' },
      { label: 'Reason', value: rejectionReason },
      { label: 'Next Action', value: canResubmit ? 'Resubmit 12-Digit UTR' : 'Contact Host or Support' },
    ],
    ctaText: canResubmit ? 'Resubmit Payment UTR' : 'View Booking Details',
    ctaUrl: bookingUrl,
    footerNote: canResubmit
      ? 'Verify the exact 12-digit UTR in your UPI app before resubmitting.'
      : 'Maximum UTR verification attempts reached for this reservation.',
  });

  return dispatchBrandedEmail({
    to: guestEmail,
    subject: 'Stay In | Payment Verification Update',
    text: `Hello ${guestName},\n\nThe host could not verify your submitted payment UTR.\n\nBooking Reference: ${refValue}\nProperty: ${stayTitle || 'Stay In Property'}\nRoom: Room ${roomNumber}\nSubmitted UTR: ${transactionRef || 'N/A'}\nReason: ${rejectionReason}\nNext Action: ${canResubmit ? 'Resubmit your 12-digit UTR' : 'View your booking details'} at:\n${bookingUrl}\n\nStay In`,
    html: htmlContent,
    senderLabel: 'Stay In',
    simulatorLog: `[LOCAL EMAIL SIMULATOR] Payment rejected alert to guest: ${guestEmail}`,
    successLog: `✅ Real Guest Payment Rejection Alert dispatched to [${guestEmail}]`,
    errorLog: `❌ Failed to send guest payment rejection alert to [${guestEmail}]`,
  });
}

/**
 * 10. Send Extend Validity Reminder Email to Resident
 * Supports PRE_5_DAY (sent once 5 days before checkout), POST_DAILY (days 1-6), and LAST_DAY (day 7).
 */
export async function sendExtendValidityReminderEmail({
  guestEmail,
  guestName = 'Guest',
  stayTitle,
  roomNumber,
  roomType = 'Room',
  nextMonthLabel,
  amount = 0,
  bookingId,
  type = 'PRE_5_DAY',
  daysLeft = 7,
  daysUntilEnd = 5,
  dashboardUrl: customUrl,
}) {
  const targetUrl = customUrl || `${getPublicClientBaseUrl()}/booking/${bookingId}`;
  const formattedAmount = formatCurrencyInr(amount);

  let badgeText = 'Renewal Reminder';
  let title = `Stay Extension Available for ${nextMonthLabel || 'Next Month'}`;
  let subtitle = '';
  let timeRemainingText = '';

  if (type === 'PRE_5_DAY') {
    badgeText = 'Renewal Upcoming';
    title = `Stay Extension Reminder for ${nextMonthLabel || 'Next Month'}`;
    timeRemainingText = daysUntilEnd <= 1 ? '1 day left in current term' : `${daysUntilEnd} days left in current term`;
    subtitle = `Hello ${escapeHtml(guestName)}, your monthly stay in <strong>Room ${escapeHtml(roomNumber)} (${escapeHtml(roomType)})</strong> at <strong>${escapeHtml(stayTitle)}</strong> is nearing the end of its current billing period. You can extend for <strong>${escapeHtml(nextMonthLabel || 'next month')}</strong> by submitting your UPI rent payment and 12-digit UTR.`;
  } else if (type === 'LAST_DAY') {
    badgeText = 'Final Day Window';
    title = `Final Day of Extension Window for Room ${roomNumber}`;
    timeRemainingText = 'Final day of current extension window';
    subtitle = `Hello ${escapeHtml(guestName)}, today is the final day of the renewal window to extend <strong>Room ${escapeHtml(roomNumber)}</strong> at <strong>${escapeHtml(stayTitle)}</strong> for <strong>${escapeHtml(nextMonthLabel || 'next month')}</strong> using your existing Resident ID Pass.`;
  } else {
    badgeText = 'Extension Window Open';
    title = `Extend Your Stay at ${stayTitle}`;
    timeRemainingText = `${daysLeft} day${daysLeft === 1 ? '' : 's'} remaining in extension window`;
    subtitle = `Hello ${escapeHtml(guestName)}, your previous billing term in <strong>Room ${escapeHtml(roomNumber)}</strong> at <strong>${escapeHtml(stayTitle)}</strong> has ended. You can extend your stay for <strong>${escapeHtml(nextMonthLabel || 'next month')}</strong> by submitting your UPI payment and 12-digit UTR.`;
  }

  const subject = 'Stay In | Monthly Billing Update';

  const htmlContent = buildBrandedEmailHtml({
    preheader: `Monthly stay renewal reminder for Room ${roomNumber} at ${stayTitle}.`,
    badgeText,
    title,
    subtitle,
    detailsRows: [
      { label: 'Property', value: stayTitle || 'Stay In Property' },
      { label: 'Room', value: `Room ${roomNumber} (${roomType})` },
      { label: 'Renewal Period', value: nextMonthLabel || 'Next Month' },
      { label: 'Monthly Rent', value: formattedAmount },
      { label: 'Renewal Status', value: timeRemainingText },
    ],
    ctaText: 'Extend Stay',
    ctaUrl: targetUrl,
    footerNote: 'Submit your UPI payment and 12-digit UTR in your booking page; no duplicate Aadhaar or form submission is needed.',
  });

  return dispatchBrandedEmail({
    to: guestEmail,
    subject,
    text: `Hello ${guestName},\n\nMonthly renewal update for your stay at ${stayTitle}.\n\nProperty: ${stayTitle || 'Stay In Property'}\nRoom: Room ${roomNumber} (${roomType})\nRenewal Period: ${nextMonthLabel || 'Next Month'}\nMonthly Rent: ${formattedAmount}\nRenewal Status: ${timeRemainingText}\n\nNext Action: Pay via UPI and submit your 12-digit UTR to extend your stay:\n${targetUrl}\n\nStay In`,
    html: htmlContent,
    senderLabel: 'Stay In',
    simulatorLog: `[LOCAL EMAIL SIMULATOR] Extend Validity (${type}) email to: ${guestEmail} | Subject: ${subject}`,
    successLog: `✅ Extend Validity Email (${type}) sent to [${guestEmail}]`,
    errorLog: `❌ Failed to send extend validity email to [${guestEmail}]`,
  });
}

export async function sendManagerInviteEmail({
  managerEmail,
  managerName,
  ownerName,
  hostName,
  stayTitle,
  propertyName,
  inviteUrl,
  expiresHours = 72,
  expiresAt = null,
}) {
  if (!managerEmail) return null;
  const resolvedOwner = ownerName || hostName || 'Property Owner';
  const resolvedTitle = stayTitle || propertyName || 'Stay In Property';
  const targetUrl = inviteUrl || `${getPublicClientBaseUrl()}/?managerRequests=1`;
  const istExpiry = expiresAt ? formatIstDateTime(expiresAt) : '';
  const validityDisplay = istExpiry ? `Until ${istExpiry} (Single-use)` : `${expiresHours} Hours (Single-use)`;
  const subject = 'Stay In | Manager Invitation';

  const htmlContent = buildBrandedEmailHtml({
    preheader: `${resolvedOwner} invited you to manage ${resolvedTitle} on Stay In.`,
    badgeText: 'Manager Invitation',
    title: `Property Manager Invitation for ${resolvedTitle}`,
    subtitle: `Hello ${escapeHtml(managerName || 'Partner')}, <strong>${escapeHtml(resolvedOwner)}</strong> has invited you to serve as the Property Manager for <strong>${escapeHtml(resolvedTitle)}</strong> on Stay In. Open the single-use invitation link below to activate your manager access.`,
    detailsRows: [
      { label: 'Property', value: resolvedTitle },
      { label: 'Invited By', value: resolvedOwner },
      { label: 'Assigned Role', value: 'Property Manager (Rooms, Guests & Payments)' },
      { label: 'Invitation Validity', value: validityDisplay },
    ],
    ctaText: 'Accept Invitation',
    ctaUrl: targetUrl,
    footerNote: 'Do not share this invitation link. Sign in or set your credentials in the Stay In Host portal.',
  });

  return dispatchBrandedEmail({
    to: managerEmail,
    subject,
    text: `Hello ${managerName || 'Partner'},\n\n${resolvedOwner} invited you to act as the Property Manager for ${resolvedTitle} on Stay In.\n\nProperty: ${resolvedTitle}\nInvited By: ${resolvedOwner}\nAssigned Role: Property Manager (Rooms, Guests & Payments)\nInvitation Validity: ${validityDisplay}\n\nNext Action: Accept your single-use invitation:\n${targetUrl}\n\nStay In`,
    html: htmlContent,
    senderLabel: 'Stay In',
    simulatorLog: `[LOCAL EMAIL SIMULATOR] Manager Invite email to: ${managerEmail} | URL: ${targetUrl}`,
    successLog: `✅ Manager Invitation email sent to [${managerEmail}]`,
    errorLog: `❌ Failed to send Manager Invitation email to [${managerEmail}]`,
  });
}

export async function sendPropertyUpdatedToManagerEmail({
  managerEmail,
  managerName,
  ownerName,
  stayTitle,
  dashboardUrl,
}) {
  if (!managerEmail) return null;
  const resolvedOwner = ownerName || 'Property Owner';
  const resolvedTitle = stayTitle || 'Stay In Property';
  const targetUrl = dashboardUrl || `${getPublicClientBaseUrl()}/?managerRequests=1`;
  const subject = 'Stay In | Property Details Update';

  const htmlContent = buildBrandedEmailHtml({
    preheader: `${resolvedOwner} updated property details for ${resolvedTitle}.`,
    badgeText: 'Property Update',
    title: `Property Details Updated: ${resolvedTitle}`,
    subtitle: `Hello ${escapeHtml(managerName || 'Partner')}, <strong>${escapeHtml(resolvedOwner)}</strong> updated the listing details for <strong>${escapeHtml(resolvedTitle)}</strong>. Open your Property Manager dashboard to review the updated rooms, pricing, and bookings.`,
    detailsRows: [
      { label: 'Property', value: resolvedTitle },
      { label: 'Updated By', value: `${resolvedOwner} (Owner)` },
      { label: 'Your Role', value: 'Property Manager (Rooms, Guests & Payments)' },
    ],
    ctaText: 'Open Manager Dashboard',
    ctaUrl: targetUrl,
    footerNote: 'Sign in with your Stay In host credentials if prompted.',
  });

  return dispatchBrandedEmail({
    to: managerEmail,
    subject,
    text: `Hello ${managerName || 'Partner'},\n\n${resolvedOwner} updated property details for ${resolvedTitle} on Stay In.\n\nProperty: ${resolvedTitle}\nUpdated By: ${resolvedOwner} (Owner)\n\nNext Action: Review the updates in your Manager Dashboard:\n${targetUrl}\n\nStay In`,
    html: htmlContent,
    senderLabel: 'Stay In',
    simulatorLog: `[LOCAL EMAIL SIMULATOR] Property Updated email to manager: ${managerEmail} | URL: ${targetUrl}`,
    successLog: `✅ Property Updated email sent to manager [${managerEmail}]`,
    errorLog: `❌ Failed to send Property Updated email to manager [${managerEmail}]`,
  });
}

export async function sendManagerAssignmentAlertToOwnerEmail({
  ownerEmail,
  ownerName,
  stayTitle,
  actionLabel,
  managerName,
  managerEmail,
  dashboardUrl,
}) {
  if (!ownerEmail) return null;
  const resolvedTitle = stayTitle || 'Stay In Property';
  const targetUrl = dashboardUrl || `${getPublicClientBaseUrl()}/host/dashboard`;
  const subject = 'Stay In | Manager Access Update';

  const htmlContent = buildBrandedEmailHtml({
    preheader: `Property manager assignment update for ${resolvedTitle}.`,
    badgeText: 'Owner Security Notice',
    title: `Property Manager ${actionLabel}`,
    subtitle: `Hello ${escapeHtml(ownerName || 'Host Partner')}, this confirmation notifies you that the Property Manager access for <strong>${escapeHtml(resolvedTitle)}</strong> was updated.`,
    detailsRows: [
      { label: 'Property', value: resolvedTitle },
      { label: 'Action', value: actionLabel },
      ...(managerName ? [{ label: 'Manager Name', value: managerName }] : []),
      ...(managerEmail ? [{ label: 'Manager Email', value: managerEmail }] : []),
    ],
    ctaText: 'Open Host Dashboard',
    ctaUrl: targetUrl,
    footerNote: 'If you did not authorize this change, remove the manager from your Property tab and update your password.',
  });

  return dispatchBrandedEmail({
    to: ownerEmail,
    subject,
    text: `Hello ${ownerName || 'Host Partner'},\n\nProperty Manager access for ${resolvedTitle} was updated.\n\nProperty: ${resolvedTitle}\nAction: ${actionLabel}\nManager: ${managerName || 'N/A'} (${managerEmail || 'N/A'})\n\nManage access in your Host Dashboard:\n${targetUrl}\n\nStay In`,
    html: htmlContent,
    senderLabel: 'Stay In',
    simulatorLog: `[LOCAL EMAIL SIMULATOR] Owner Manager Alert (${actionLabel}) to: ${ownerEmail}`,
    successLog: `✅ Owner Manager Alert (${actionLabel}) sent to [${ownerEmail}]`,
    errorLog: `❌ Failed to send Owner Manager Alert to [${ownerEmail}]`,
  });
}



