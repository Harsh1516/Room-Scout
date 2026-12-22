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

  const htmlContent = `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #f8fafc; margin: 0; padding: 32px 16px; color: #0f172a; -webkit-font-smoothing: antialiased; }
        .container { max-width: 540px; margin: 0 auto; background-color: #ffffff; border-radius: 12px; overflow: hidden; border: 1px solid #e2e8f0; }
        .header { padding: 24px 32px; border-bottom: 1px solid #f1f5f9; }
        .brand { font-size: 19px; font-weight: 800; letter-spacing: -0.03em; color: #0f172a; text-decoration: none; }
        .brand-accent { color: #059669; }
        .badge { float: right; background-color: #f1f5f9; color: #475569; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; padding: 4px 10px; border-radius: 6px; }
        .content { padding: 32px; }
        .greeting { font-size: 20px; font-weight: 700; color: #0f172a; letter-spacing: -0.02em; margin-bottom: 10px; }
        .text { font-size: 14.5px; line-height: 1.65; color: #475569; margin-bottom: 22px; }
        .password-card { background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 20px; text-align: center; margin: 24px 0; }
        .pass-label { font-size: 11.5px; font-weight: 600; text-transform: uppercase; color: #64748b; letter-spacing: 0.06em; margin-bottom: 8px; }
        .password { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 28px; font-weight: 700; color: #0f172a; letter-spacing: 4px; }
        .btn-container { text-align: left; margin: 28px 0 20px 0; }
        .btn { display: inline-block; background-color: #0f172a; color: #ffffff !important; padding: 13px 28px; border-radius: 8px; font-size: 13.5px; font-weight: 600; text-decoration: none; letter-spacing: -0.01em; }
        .notice { font-size: 12px; color: #64748b; line-height: 1.55; background-color: #f8fafc; border: 1px solid #f1f5f9; border-radius: 8px; padding: 14px 16px; margin-top: 24px; }
        .footer { background-color: #fcfcfd; padding: 22px 32px; text-align: center; font-size: 11.5px; color: #94a3b8; border-top: 1px solid #f1f5f9; line-height: 1.6; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <span class="brand">Stay <span class="brand-accent">In</span></span>
          <span class="badge">${roleLabel} • Password Recovery</span>
        </div>
        <div class="content">
          <div class="greeting">Hello ${name || 'there'},</div>
          <div class="text">
            We received a request to recover your account password for <strong>${to}</strong>. Your temporary password is provided below:
          </div>
          
          <div class="password-card">
            <div class="pass-label">Temporary Access Password</div>
            <div class="password">${tempPassword}</div>
          </div>
          
          <div class="text" style="font-size: 13.5px; color: #64748b;">
            Use this temporary password to sign in immediately. For optimal security, update your password under <strong>Account Settings &gt; Password</strong> after logging in.
          </div>

          <div class="btn-container">
            <a href="${clientUrl}" class="btn" target="_blank">Sign In to Stay In</a>
          </div>

          <div class="notice">
            If you did not request this password recovery, please ignore this email or reach out to our team if you have security concerns.
          </div>
        </div>
        <div class="footer">
          &copy; ${new Date().getFullYear()} Stay In Student Living & PG Portals • Direct Account Notification
        </div>
      </div>
    </body>
    </html>
    `;

  return dispatchBrandedEmail({
    to,
    subject: 'Your Stay In Temporary Password',
    text: `Hello ${name || 'there'},\n\nYour temporary password for Stay In is: ${tempPassword}\n\nLogin at: ${clientUrl}\n\nPlease change this password after signing in.\n\nThank you,\nStay In Team`,
    html: htmlContent,
    senderLabel: 'Stay In Support',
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

    const info = await sendRawMail({
      from: resolveSenderAddress('Stay In Diagnostic'),
      to: testEmail,
      subject: `Stay In Delivery Diagnostic (${activeProvider})`,
      text: `Your Stay In email delivery system is functioning properly!\n\nProvider: ${activeProvider}\nTimestamp: ${new Date().toISOString()}`,
      html: `
        <!DOCTYPE html>
        <html lang="en">
        <head>
          <meta charset="utf-8">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <style>
            body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #f8fafc; margin: 0; padding: 32px 16px; color: #0f172a; -webkit-font-smoothing: antialiased; }
            .container { max-width: 540px; margin: 0 auto; background-color: #ffffff; border-radius: 12px; border: 1px solid #e2e8f0; overflow: hidden; }
            .header { padding: 24px 32px; border-bottom: 1px solid #f1f5f9; }
            .brand { font-size: 19px; font-weight: 800; letter-spacing: -0.03em; color: #0f172a; text-decoration: none; }
            .brand-accent { color: #059669; }
            .badge { float: right; background-color: #ecfdf5; color: #047857; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; padding: 4px 10px; border-radius: 6px; }
            .content { padding: 32px; }
            .title { font-size: 20px; font-weight: 700; color: #0f172a; letter-spacing: -0.02em; margin: 0 0 10px 0; }
            .subtitle { font-size: 14.5px; line-height: 1.65; color: #475569; margin: 0 0 24px 0; }
            .card { background-color: #fcfcfd; border: 1px solid #f1f5f9; border-radius: 10px; padding: 8px 18px; margin: 20px 0; }
            .footer { background-color: #fcfcfd; padding: 20px 32px; text-align: center; font-size: 11.5px; color: #94a3b8; border-top: 1px solid #f1f5f9; }
          </style>
        </head>
        <body>
          <div class="container">
            <div class="header">
              <span class="brand">Stay <span class="brand-accent">In</span></span>
              <span class="badge">Diagnostic Verified</span>
            </div>
            <div class="content">
              <div class="title">Email System Connected</div>
              <div class="subtitle">Your transactional email delivery pipeline is verified and delivering in real time.</div>
              <div class="card">
                <table style="width: 100%; border-collapse: collapse;">
                  <tr>
                    <td style="padding: 10px 0; font-size: 12.5px; color: #64748b; border-bottom: 1px solid #f1f5f9;">Active Provider</td>
                    <td style="padding: 10px 0; font-size: 13.5px; font-weight: 600; color: #0f172a; text-align: right; border-bottom: 1px solid #f1f5f9;">${activeProvider}</td>
                  </tr>
                  <tr>
                    <td style="padding: 10px 0; font-size: 12.5px; color: #64748b; border-bottom: 1px solid #f1f5f9;">Sender Account</td>
                    <td style="padding: 10px 0; font-size: 13.5px; font-weight: 600; color: #0f172a; text-align: right; border-bottom: 1px solid #f1f5f9;">${process.env.EMAIL_FROM || emailUser || 'system-default'}</td>
                  </tr>
                  <tr>
                    <td style="padding: 10px 0; font-size: 12.5px; color: #64748b;">Dispatched At</td>
                    <td style="padding: 10px 0; font-size: 13.5px; font-weight: 600; color: #0f172a; text-align: right;">${new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit', timeZone: 'Asia/Kolkata' })}, ${new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' })}</td>
                  </tr>
                </table>
              </div>
            </div>
            <div class="footer">
              &copy; ${new Date().getFullYear()} Stay In System Diagnostics
            </div>
          </div>
        </body>
        </html>
      `,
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
function buildBrandedEmailHtml({ badgeText, title, subtitle, detailsRows = [], ctaText, ctaUrl, footerNote }) {
  const cleanBadge = (badgeText || '').replace(/^[^\w\s]+/, '').trim();
  const renderedRows = detailsRows
    .map(
      (row) => `
      <tr>
        <td style="padding: 10px 0; font-size: 12.5px; font-weight: 500; color: #64748b; border-bottom: 1px solid #f1f5f9; letter-spacing: 0.01em;">${row.label}</td>
        <td style="padding: 10px 0; font-size: 13.5px; font-weight: 600; color: #0f172a; text-align: right; border-bottom: 1px solid #f1f5f9;">${row.value}</td>
      </tr>
    `
    )
    .join('');

  return `
  <!DOCTYPE html>
  <html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <style>
      body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #f8fafc; margin: 0; padding: 32px 16px; color: #0f172a; -webkit-font-smoothing: antialiased; }
      .container { max-width: 560px; margin: 0 auto; background-color: #ffffff; border-radius: 12px; overflow: hidden; border: 1px solid #e2e8f0; }
      .header { padding: 24px 32px; border-bottom: 1px solid #f1f5f9; }
      .brand { font-size: 19px; font-weight: 800; letter-spacing: -0.03em; color: #0f172a; text-decoration: none; }
      .brand-accent { color: #059669; }
      .badge { float: right; background-color: #f1f5f9; color: #475569; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; padding: 4px 10px; border-radius: 6px; }
      .content { padding: 32px; }
      .title { font-size: 21px; font-weight: 700; color: #0f172a; letter-spacing: -0.02em; line-height: 1.35; margin: 0 0 10px 0; }
      .subtitle { font-size: 14.5px; line-height: 1.65; color: #475569; margin: 0 0 24px 0; }
      .table-card { background-color: #fcfcfd; border: 1px solid #f1f5f9; border-radius: 10px; padding: 6px 18px; margin: 20px 0; }
      .btn-container { text-align: left; margin: 28px 0 20px 0; }
      .btn { display: inline-block; background-color: #0f172a; color: #ffffff !important; padding: 13px 28px; border-radius: 8px; font-size: 13.5px; font-weight: 600; text-decoration: none; letter-spacing: -0.01em; }
      .footer-note { font-size: 12px; color: #64748b; line-height: 1.55; background-color: #f8fafc; border: 1px solid #f1f5f9; border-radius: 8px; padding: 12px 16px; margin-top: 24px; }
      .footer { background-color: #fcfcfd; padding: 22px 32px; text-align: center; font-size: 11.5px; color: #94a3b8; border-top: 1px solid #f1f5f9; line-height: 1.6; }
    </style>
  </head>
  <body>
    <div class="container">
      <div class="header">
        <span class="brand">Stay <span class="brand-accent">In</span></span>
        ${cleanBadge ? `<span class="badge">${cleanBadge}</span>` : ''}
      </div>
      <div class="content">
        <div class="title">${title}</div>
        <div class="subtitle">${subtitle}</div>
        
        ${
          detailsRows.length > 0
            ? `
          <div class="table-card">
            <table style="width: 100%; border-collapse: collapse;">
              ${renderedRows}
            </table>
          </div>
        `
            : ''
        }

        ${
          ctaText && ctaUrl
            ? `
          <div class="btn-container">
            <a href="${ctaUrl}" class="btn" target="_blank">${ctaText}</a>
          </div>
        `
            : ''
        }

        ${footerNote ? `<div class="footer-note">${footerNote}</div>` : ''}
      </div>
      <div class="footer">
        &copy; ${new Date().getFullYear()} Stay In Student Living & PG Portals • Direct Verified Notification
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
  const formatD = (d) => (d ? new Date(d).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Kolkata' }) : 'N/A');

  const htmlContent = buildBrandedEmailHtml({
    badgeText: 'Action Required: New Booking Request',
    title: `Hello ${hostName}, you have a new booking request!`,
    subtitle: `Guest <strong>${guestName}</strong> has requested to book <strong>Room ${roomNumber} (${roomType})</strong> at <strong>${stayTitle}</strong>. Please review their details and approve or decline the reservation.`,
    detailsRows: [
      { label: 'Booking Reference', value: bookingReferenceId || bookingId },
      { label: 'Guest Name', value: guestName },
      { label: 'Guest Phone', value: guestPhone || 'Not provided' },
      { label: 'Guest Email', value: guestEmail || 'Not provided' },
      { label: 'Stay / Property', value: stayTitle },
      { label: 'Room', value: `Room ${roomNumber} (${roomType})` },
      { label: 'Stay Duration', value: durationDisplay || `${formatD(checkIn)} - ${formatD(checkOut)}` },
      { label: 'Total Amount', value: `₹${Number(totalAmount || 0).toLocaleString('en-IN')}` },
    ],
    ctaText: 'Review & Approve Request',
    ctaUrl: hostDashboardUrl,
    footerNote: 'Approving this request will notify the guest to complete payment within their allotted window.',
  });

  return dispatchBrandedEmail({
    to: hostEmail,
    subject: `New Booking Request: Room ${roomNumber} at ${stayTitle} (${bookingReferenceId || bookingId})`,
    text: `Hello ${hostName},\n\nYou have received a new booking request for Room ${roomNumber} at ${stayTitle} from ${guestName}.\nTotal: ₹${totalAmount}\n\nReview & Approve at: ${hostDashboardUrl}\n\nStay In Team`,
    html: htmlContent,
    senderLabel: 'Stay In Support',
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

  const htmlContent = buildBrandedEmailHtml({
    badgeText: 'Request Received: Pending Host Review',
    title: `Booking Request Submitted, ${guestName}!`,
    subtitle: `Your booking request for <strong>Room ${roomNumber}</strong> at <strong>${stayTitle}</strong> has been sent to the property host. We will notify you by email the moment the host approves your slot so you can proceed to payment.`,
    detailsRows: [
      { label: 'Booking Reference', value: bookingReferenceId || bookingId },
      { label: 'Property', value: stayTitle },
      { label: 'Room Number', value: `Room ${roomNumber}` },
      { label: 'Total Amount', value: `₹${Number(totalAmount || 0).toLocaleString('en-IN')}` },
      { label: 'Current Status', value: 'Pending Host Approval' },
    ],
    ctaText: 'View Booking Status',
    ctaUrl: bookingUrl,
    footerNote: 'You will receive a direct notification link as soon as your slot is approved by the host.',
  });

  return dispatchBrandedEmail({
    to: guestEmail,
    subject: `Booking Request Received: ${stayTitle} (${bookingReferenceId || bookingId})`,
    text: `Hello ${guestName},\n\nYour booking request for Room ${roomNumber} at ${stayTitle} is pending host approval.\n\nTrack status: ${bookingUrl}\n\nStay In Team`,
    html: htmlContent,
    senderLabel: 'Stay In Support',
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

  const deadlineTime = paymentDeadline
    ? new Date(paymentDeadline).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Kolkata' })
    : null;
  const deadlineText = deadlineTime ? `10 minutes (before ${deadlineTime} IST)` : '10 minutes';

  const htmlContent = buildBrandedEmailHtml({
    badgeText: 'Slot Accepted: Payment Required',
    title: `Slot Accepted: Complete Payment for Room ${roomNumber}`,
    subtitle: `Great news, ${guestName}! The host has accepted your slot request for <strong>Room ${roomNumber}</strong> at <strong>${stayTitle}</strong>. Please complete your direct payment of <strong>₹${Number(totalAmount || 0).toLocaleString('en-IN')}</strong> within <strong>10 minutes</strong> (${deadlineText}) to secure your booking.`,
    detailsRows: [
      { label: 'Booking Reference', value: bookingReferenceId || bookingId },
      { label: 'Property', value: stayTitle },
      { label: 'Room', value: `Room ${roomNumber}` },
      { label: 'Amount Due', value: `₹${Number(totalAmount || 0).toLocaleString('en-IN')}` },
      { label: 'Time Limit', value: '10 Minutes' },
      { label: 'Payment Deadline', value: deadlineText },
    ],
    ctaText: 'Complete Payment via UPI QR Code',
    ctaUrl: bookingUrl,
    footerNote: 'Please complete payment and submit your 12-digit UPI transaction reference (UTR) within the 10-minute window before the slot expires.',
  });

  return dispatchBrandedEmail({
    to: guestEmail,
    subject: `Slot Accepted: Pay within 10 Minutes for ${stayTitle} (Room ${roomNumber})`,
    text: `Hello ${guestName},\n\nYour room slot request for Room ${roomNumber} at ${stayTitle} has been accepted by the host!\nPlease complete payment (₹${totalAmount}) within 10 minutes (${deadlineText}).\n\nInstant Payment Link: ${bookingUrl}\n\nStay In Team`,
    html: htmlContent,
    senderLabel: 'Stay In Support',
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

  const htmlContent = buildBrandedEmailHtml({
    badgeText: 'Booking Declined',
    title: 'Booking Request Declined',
    subtitle: `Hello ${guestName}, the host was unable to accept your booking request for <strong>Room ${roomNumber}</strong> at <strong>${stayTitle}</strong> for your selected dates.`,
    detailsRows: [
      { label: 'Booking Reference', value: bookingReferenceId || 'N/A' },
      { label: 'Property', value: stayTitle },
      { label: 'Room', value: `Room ${roomNumber}` },
      { label: 'Status', value: 'Declined by Host' },
    ],
    ctaText: 'Explore Other Available Stays',
    ctaUrl: clientUrl,
    footerNote: 'You have not been charged. Browse verified student PGs and apartments on Stay In.',
  });

  return dispatchBrandedEmail({
    to: guestEmail,
    subject: `Booking Request Declined: ${stayTitle} (${bookingReferenceId || 'Update'})`,
    text: `Hello ${guestName},\n\nThe host was unable to accept your booking for Room ${roomNumber} at ${stayTitle}.\n\nExplore other stays: ${clientUrl}\n\nStay In Team`,
    html: htmlContent,
    senderLabel: 'Stay In Support',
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

  const cleanPassDigits = String(checkInCode || '').replace(/\s+/g, '');
  const formattedPassCode = /^\d{8}$/.test(cleanPassDigits)
    ? `${cleanPassDigits.slice(0, 4)} ${cleanPassDigits.slice(4)}`
    : (checkInCode || '');

  const htmlContent = buildBrandedEmailHtml({
    badgeText: 'Booking Confirmed',
    title: `Reservation Confirmed, ${guestName}!`,
    subtitle: `Your payment has been verified by the host. Your reservation for <strong>Room ${roomNumber}</strong> at <strong>${stayTitle}</strong> is locked. Keep your check-in code handy upon arrival.`,
    detailsRows: [
      { label: 'Booking Reference', value: bookingReferenceId || bookingId },
      { label: 'Check-In Pass Code', value: formattedPassCode || 'Issued on Pass' },
      { label: 'Property', value: stayTitle },
      { label: 'Room', value: `Room ${roomNumber}` },
      { label: 'Amount Paid', value: `₹${Number(totalAmount || 0).toLocaleString('en-IN')}` },
      { label: 'Status', value: 'Confirmed & Active' },
    ],
    ctaText: 'View Resident ID Pass',
    ctaUrl: bookingUrl,
    footerNote: 'Present your Check-In Pass or Booking Reference when arriving at the property.',
  });

  return dispatchBrandedEmail({
    to: guestEmail,
    subject: `Booking Confirmed: Your Stay at ${stayTitle} (Code: ${formattedPassCode || 'Verified'})`,
    text: `Hello ${guestName},\n\nYour booking for Room ${roomNumber} at ${stayTitle} is confirmed!\nCheck-In Code: ${formattedPassCode}\n\nView Pass: ${bookingUrl}\n\nStay In Team`,
    html: htmlContent,
    senderLabel: 'Stay In Support',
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

  const htmlContent = `
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="utf-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <style>
        body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif; background-color: #f8fafc; margin: 0; padding: 32px 16px; color: #0f172a; -webkit-font-smoothing: antialiased; }
        .container { max-width: 520px; margin: 0 auto; background-color: #ffffff; border-radius: 12px; overflow: hidden; border: 1px solid #e2e8f0; }
        .header { padding: 24px 32px; border-bottom: 1px solid #f1f5f9; }
        .brand { font-size: 19px; font-weight: 800; letter-spacing: -0.03em; color: #0f172a; text-decoration: none; }
        .brand-accent { color: #059669; }
        .badge { float: right; background-color: #f1f5f9; color: #475569; font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; padding: 4px 10px; border-radius: 6px; }
        .content { padding: 32px; }
        .greeting { font-size: 20px; font-weight: 700; color: #0f172a; letter-spacing: -0.02em; margin-bottom: 10px; }
        .text { font-size: 14.5px; line-height: 1.65; color: #475569; margin-bottom: 22px; }
        .otp-card { background-color: #f8fafc; border: 1px solid #e2e8f0; border-radius: 10px; padding: 22px; text-align: center; margin: 24px 0; }
        .otp-label { font-size: 11.5px; font-weight: 600; text-transform: uppercase; color: #64748b; letter-spacing: 0.06em; margin-bottom: 8px; }
        .otp-code { font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; font-size: 34px; font-weight: 700; color: #0f172a; letter-spacing: 8px; }
        .expiry-note { font-size: 12px; font-weight: 500; color: #64748b; margin-top: 8px; }
        .security-box { background-color: #f8fafc; border: 1px solid #f1f5f9; border-radius: 8px; padding: 14px 16px; font-size: 12px; color: #64748b; line-height: 1.55; margin-top: 24px; }
        .footer { background-color: #fcfcfd; padding: 22px 32px; text-align: center; font-size: 11.5px; color: #94a3b8; border-top: 1px solid #f1f5f9; line-height: 1.6; }
      </style>
    </head>
    <body>
      <div class="container">
        <div class="header">
          <span class="brand">Stay <span class="brand-accent">In</span></span>
          <span class="badge">${roleLabel} • Verification</span>
        </div>
        <div class="content">
          <div class="greeting">Hello ${name || 'there'},</div>
          <div class="text">
            Use the 6-digit verification code below to complete your <strong>${purpose}</strong> on Stay In:
          </div>
          
          <div class="otp-card">
            <div class="otp-label">Security Verification Code</div>
            <div class="otp-code">${otp}</div>
            <div class="expiry-note">Expires in 10 minutes</div>
          </div>
          
          <div class="text" style="font-size: 13.5px; color: #64748b;">
            Enter this code into your Stay In prompt to verify your account email address (<strong>${to}</strong>).
          </div>

          <div class="security-box">
            Never share this verification code with anyone. Stay In staff will never ask for your code.
          </div>
        </div>
        <div class="footer">
          &copy; ${new Date().getFullYear()} Stay In Student Living & PG Portals • Direct Security Notification
        </div>
      </div>
    </body>
    </html>
    `;

  return dispatchBrandedEmail({
    to,
    subject: `Verification Code: ${otp}`,
    text: `Hello ${name || 'there'},\n\nYour 6-digit verification code for Stay In ${purpose} is: ${otp}\n\nThis code expires in 10 minutes.\n\nThank you,\nStay In Team`,
    html: htmlContent,
    senderLabel: 'Stay In Security',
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

  const htmlContent = buildBrandedEmailHtml({
    badgeText: 'New Subscription Payment',
    title: 'Host Subscription Payment Submitted',
    subtitle: `Host <strong>${hostName}</strong> has submitted a UPI payment of <strong>₹${Number(amount || 0).toLocaleString('en-IN')}</strong> for property <strong>${stayTitle || 'Listing'}</strong>. Please verify the 12-digit UTR against your bank statement records.`,
    detailsRows: [
      { label: 'Host Name', value: hostName },
      { label: 'Host Email', value: hostEmail || 'N/A' },
      { label: 'Host Phone', value: hostPhone || 'N/A' },
      { label: 'Property / Stay', value: stayTitle || 'General Host Account' },
      { label: 'Subscription Plan', value: planLabel || `${durationMonths} Month(s)` },
      { label: 'Plan Duration', value: `${durationMonths} Month(s)` },
      { label: 'Amount Paid', value: `₹${Number(amount || 0).toLocaleString('en-IN')}` },
      { label: '12-Digit UTR', value: transactionRef },
      { label: 'Validity Schedule', value: startMonthLabel || 'Immediate' },
    ],
    ctaText: 'Open Admin Subscriptions Panel',
    ctaUrl: adminUrl,
    footerNote: 'You can verify this plan directly in Admin > Subscriptions or upload your bank statement CSV to auto-reconcile matching UTRs.',
  });

  return dispatchBrandedEmail({
    to: adminEmail,
    subject: `New Subscription Payment: ${hostName} (${planLabel}, UTR: ${transactionRef})`,
    text: `Hello Admin,\n\nHost ${hostName} has submitted a payment of ₹${amount} for plan ${planLabel}.\nUTR: ${transactionRef}\n\nVerify at: ${adminUrl}\n\nStay In Team`,
    html: htmlContent,
    senderLabel: 'Stay In Admin',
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

  const htmlContent = buildBrandedEmailHtml({
    badgeText: 'Subscription Activated',
    title: 'Host Subscription Activated',
    subtitle: `Your subscription payment has been verified by the Stay In administration. ${
      isApprovedHost
        ? 'Your property listing is now <strong>LIVE</strong> and actively visible to guests across the platform.'
        : 'Your host subscription is now active! Your property listing will go live as soon as final review is completed.'
    }`,
    detailsRows: [
      { label: 'Host Partner', value: hostName },
      { label: 'Activated Plan', value: planLabel || `${durationMonths} Month(s)` },
      { label: 'Plan Duration', value: `${durationMonths} Month(s)` },
      { label: 'Amount Paid', value: `₹${Number(amount || 0).toLocaleString('en-IN')}` },
      { label: 'Payment Reference', value: transactionRef || 'Verified' },
      { label: 'Plan Active Until', value: validUntil },
      { label: 'Listing Status', value: isApprovedHost ? 'Active & Accepting Bookings' : 'Active Subscription' },
    ],
    ctaText: 'Open Host Dashboard',
    ctaUrl: hostDashboardUrl,
    footerNote: 'Please retain this email as your official digital invoice. You can manage room inventory and review incoming guest bookings anytime from your Host Dashboard.',
  });

  return dispatchBrandedEmail({
    to: hostEmail,
    subject: `Host Subscription Activated: ${planLabel} (Valid Until ${validUntil})`,
    text: `Hello ${hostName},\n\nYour host subscription for ${planLabel} has been verified and activated!\nValid Until: ${validUntil}\n\nGo to Dashboard: ${hostDashboardUrl}\n\nStay In Team`,
    html: htmlContent,
    senderLabel: 'Stay In Billing',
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
    badgeText: 'Property Approval Request',
    title: 'New Property Submitted for Approval',
    subtitle: `Host <strong>${hostName || 'Partner'}</strong> has submitted <strong>${propertyName || 'a new property'}</strong> for admin verification.`,
    detailsRows: [
      { label: 'Host Name', value: hostName || 'N/A' },
      { label: 'Host Email', value: hostEmail || 'N/A' },
      { label: 'Host Phone', value: hostPhone || 'N/A' },
      { label: 'Property Name', value: propertyName || 'Untitled Property' },
      { label: 'Property Type', value: propertyType || 'Stay' },
      { label: 'Location', value: location || 'N/A' },
      { label: 'Total Rooms', value: String(roomCount || 0) },
    ],
    ctaText: 'Review in Admin Panel',
    ctaUrl: adminUrl,
    footerNote: 'Please review the property details in the Admin Dashboard to approve or reject this listing.',
  });

  return dispatchBrandedEmail({
    to: adminEmail,
    subject: `New Property Approval Request: ${propertyName || 'Listing'} by ${hostName || 'Host'}`,
    text: `Hello Admin,\n\nHost ${hostName || 'Partner'} (${hostEmail || 'N/A'}) submitted "${propertyName || 'Listing'}" (${propertyType || 'Stay'}) in ${location || 'N/A'} for approval.\n\nReview at: ${adminUrl}\n\nStay In Team`,
    html: htmlContent,
    senderLabel: 'Stay In Admin',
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
    badgeText: 'Property Approved',
    title: 'Your Property Has Been Approved',
    subtitle: `Great news <strong>${hostName || 'Host'}</strong>! Your property <strong>${propertyName || 'listing'}</strong> has been approved by the Stay In administration. ${
      isLive
        ? 'Your listing is now <strong>LIVE</strong> and visible to guests.'
        : 'Purchase and verify a subscription plan from your Host Dashboard to make your listing live to guests.'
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
    footerNote: 'You can manage your rooms, pricing, and bookings anytime from your Host Dashboard.',
  });

  return dispatchBrandedEmail({
    to: hostEmail,
    subject: `Property Approved: ${propertyName || 'Your Listing'} is Verified`,
    text: `Hello ${hostName || 'Host'},\n\nYour property "${propertyName || 'Listing'}" has been approved by the Stay In admin.${isLive ? ' Your listing is now LIVE.' : ' Activate a subscription plan to go live.'}\n\nOpen Dashboard: ${hostDashboardUrl}\n\nStay In Team`,
    html: htmlContent,
    senderLabel: 'Stay In Host',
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
    badgeText: 'Property Review Update',
    title: 'Property Listing Verification Update',
    subtitle: `Hello <strong>${hostName}</strong>, our administration team reviewed <strong>${propertyName}</strong> and could not approve it in its current state.`,
    detailsRows: [
      { label: 'Host Partner', value: hostName },
      { label: 'Property Name', value: propertyName },
      { label: 'Property Type', value: propertyType },
      { label: 'Status', value: 'Not Approved' },
      { label: 'Reason', value: rejectionReason },
    ],
    ctaText: 'Update & Resubmit in Dashboard',
    ctaUrl: hostDashboardUrl,
    footerNote: 'You can update your property details, photos, or verification documents from your Host Dashboard anytime.',
  });

  return dispatchBrandedEmail({
    to: hostEmail,
    subject: `Property Review Update: ${propertyName}`,
    text: `Hello ${hostName},\n\nYour property "${propertyName}" could not be approved.\nReason: ${rejectionReason}\n\nUpdate details at: ${hostDashboardUrl}\n\nStay In Team`,
    html: htmlContent,
    senderLabel: 'Stay In Host',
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

  const htmlContent = buildBrandedEmailHtml({
    badgeText: 'Payment Verification Update',
    title: 'Subscription Verification Unsuccessful',
    subtitle: `Hello ${hostName}, the administration was unable to verify your submitted payment for the <strong>${planLabel}</strong>.`,
    detailsRows: [
      { label: 'Host Partner', value: hostName },
      { label: 'Plan Attempted', value: planLabel },
      { label: 'Amount', value: `₹${Number(amount || 0).toLocaleString('en-IN')}` },
      { label: 'Submitted UTR', value: transactionRef || 'N/A' },
      { label: 'Reason', value: rejectionReason || 'UTR did not match bank statement records' },
    ],
    ctaText: 'Review & Re-submit Payment',
    ctaUrl: retryUrl,
    footerNote: 'Please verify that the 12-digit UTR on your banking receipt is entered accurately without spaces or missing digits.',
  });

  return dispatchBrandedEmail({
    to: hostEmail,
    subject: `Subscription Payment Update: ${planLabel}`,
    text: `Hello ${hostName},\n\nYour subscription payment for ${planLabel} could not be verified.\nReason: ${rejectionReason}\n\nRetry at: ${retryUrl}\n\nStay In Team`,
    html: htmlContent,
    senderLabel: 'Stay In Support',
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
            return new Date(Number(y), Number(mon) - 1, 1).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
          }
          return m;
        })
        .join(', ');
    } else if (checkIn && checkOut) {
      const start = new Date(checkIn).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
      const end = new Date(checkOut).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
      accommodationTimingValue = start === end ? start : `${start} – ${end}`;
    } else {
      accommodationTimingValue = durationDisplay || 'Monthly Stay';
    }
  } else {
    if (checkIn && checkOut) {
      const start = new Date(checkIn).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
      const end = new Date(checkOut).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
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

  const htmlContent = buildBrandedEmailHtml({
    badgeText: isExtension ? 'Extending Validity · Verify UTR' : 'Payment Verification Required',
    title: isExtension
      ? `Validity Extension UTR Submitted for Room ${roomNumber}`
      : `Guest Payment Submitted for Room ${roomNumber}`,
    subtitle: isExtension
      ? `Existing resident <strong>${guestName}</strong> is <strong>Extending Validity</strong>${targetMonthLabel ? ` for <strong>${targetMonthLabel}</strong>` : ''} and submitted UPI payment of <strong>₹${Number(amount || 0).toLocaleString('en-IN')}</strong> (Room ${roomNumber} · ${resolvedCategory}). Verify the 12-digit UTR in your bank app to extend their stay.`
      : `Guest <strong>${guestName}</strong> has submitted direct UPI transfer of <strong>₹${Number(amount || 0).toLocaleString('en-IN')}</strong> for <strong>Room ${roomNumber}</strong> (${resolvedCategory}). Please check your bank account or UPI app (PhonePe, GPay, Paytm) and verify to unlock the guest pass.`,
    detailsRows: [
      { label: 'User Name', value: guestName || 'Guest' },
      { label: 'Room Category', value: resolvedCategory },
      { label: 'Room No.', value: `Room ${roomNumber}` },
      { label: 'Duration', value: isExtension ? targetMonthLabel || 'Next Month' : (durationDisplay || (isMonthly ? '1 Month' : '1 Night')) },
      { label: accommodationTimingLabel, value: targetMonthLabel || accommodationTimingValue },
      { label: 'Paid Amount', value: `₹${Number(amount || 0).toLocaleString('en-IN')}` },
      { label: 'UPI Reference (UTR)', value: formattedUtr || 'N/A' },
      { label: 'Status', value: isExtension ? 'Extending Validity (Verify UTR)' : 'Pending Your Confirmation' },
    ],
    ctaText: isExtension ? 'Verify Extension Payment' : 'Verify Payment & Unlock Pass',
    ctaUrl: hostDashboardUrl,
    footerNote: isExtension
      ? 'Once you verify this UTR in Requests, the booking extends automatically for the next month and updates the Resident ID Pass.'
      : 'Once you verify this payment in your Host Dashboard, the guest\'s official Check-In Pass Code is automatically generated and active.',
  });

  return dispatchBrandedEmail({
    to: hostEmail,
    subject: isExtension
      ? `Extending Validity: ₹${amount} UTR for Room ${roomNumber} (${targetMonthLabel || 'Next Month'}) - ${guestName}`
      : `Payment Submitted: ₹${amount} for Room ${roomNumber} by ${guestName} (UTR: ${formattedUtr})`,
    text: `Hello ${hostName},\n\nGuest ${guestName} has submitted UPI payment of ₹${amount} for Room ${roomNumber} (${resolvedCategory})${isExtension ? ` [Extending Validity: ${targetMonthLabel}]` : ''}.\nDuration: ${durationDisplay || ''}\n${accommodationTimingLabel}: ${targetMonthLabel || accommodationTimingValue}\nUTR: ${formattedUtr}\n\nVerify and Confirm at: ${hostDashboardUrl}\n\nStay In Team`,
    html: htmlContent,
    senderLabel: 'Stay In Payments',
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

  const htmlContent = buildBrandedEmailHtml({
    badgeText: canResubmit ? 'Payment Action Needed' : 'Payment Rejected',
    title: isExtension
      ? 'Extension Payment Verification Issue'
      : (canResubmit ? 'Please Resubmit Your 12-Digit UTR' : 'Payment Reference Rejected'),
    subtitle: `Hello <strong>${guestName}</strong>, the host for <strong>${stayTitle || 'your stay'}</strong> (Room ${roomNumber}) could not verify your submitted payment reference.${canResubmit ? ' You can resubmit the correct 12-digit UTR using the link below.' : ''}`,
    detailsRows: [
      { label: 'Booking Reference', value: bookingReferenceId || bookingId || 'N/A' },
      { label: 'Property', value: stayTitle || 'Stay In Property' },
      { label: 'Room No.', value: `Room ${roomNumber}` },
      { label: 'Submitted UTR', value: transactionRef || 'N/A' },
      { label: 'Reason', value: rejectionReason },
      { label: 'Next Step', value: canResubmit ? 'Resubmit Valid 12-Digit UTR' : 'Contact Host / Support' },
    ],
    ctaText: canResubmit ? 'Resubmit Payment Reference' : 'View Booking Details',
    ctaUrl: bookingUrl,
    footerNote: canResubmit
      ? 'Double-check your UPI app (GPay, PhonePe, Paytm) for the exact 12-digit UTR/reference number before submitting.'
      : 'Maximum UTR attempts reached for this reservation. Contact support or explore other bookings from your account.',
  });

  return dispatchBrandedEmail({
    to: guestEmail,
    subject: canResubmit
      ? `Action Required: Resubmit Payment UTR for ${stayTitle || 'Your Stay'} (Room ${roomNumber})`
      : `Payment Update: UTR Rejected for ${stayTitle || 'Your Stay'} (Room ${roomNumber})`,
    text: `Hello ${guestName},\n\nThe host could not verify your payment UTR (${transactionRef || 'N/A'}) for Room ${roomNumber} at ${stayTitle}.\nReason: ${rejectionReason}\n\nOpen booking: ${bookingUrl}\n\nStay In Team`,
    html: htmlContent,
    senderLabel: 'Stay In Payments',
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

  let badgeText = 'Extend Validity Reminder';
  let title = `Extend Your Stay at ${stayTitle}`;
  let subtitle = '';
  let subject = '';
  let timeRemainingText = '';

  if (type === 'PRE_5_DAY') {
    badgeText = 'Ending in 5 Days';
    title = `Renew Your Stay for ${nextMonthLabel}`;
    subject = `Reminder: Your stay at ${stayTitle} ends soon — Extend for ${nextMonthLabel}`;
    timeRemainingText = daysUntilEnd <= 1 ? 'Ending tomorrow' : `${daysUntilEnd} days left in current month`;
    subtitle = `Hi <strong>${guestName}</strong>, your monthly stay in <strong>Room ${roomNumber}</strong> (${roomType}) at <strong>${stayTitle}</strong> is ending soon. You can extend for <strong>${nextMonthLabel}</strong> in 1 tap by paying the rent &amp; submitting your UTR — no forms or Aadhaar re-upload needed.`;
  } else if (type === 'LAST_DAY') {
    badgeText = 'Last Day to Extend Validity';
    title = `Last Day to Extend Room ${roomNumber}`;
    subject = `Last day to extend validity — ${stayTitle} (Room ${roomNumber})`;
    timeRemainingText = 'Last day today (expires tonight)';
    subtitle = `Hi <strong>${guestName}</strong>, today is the <strong>last day to extend validity</strong> for <strong>Room ${roomNumber}</strong> at <strong>${stayTitle}</strong> (${nextMonthLabel}) without re-filling any booking details or uploading Aadhaar again.`;
  } else {
    badgeText = `${daysLeft} Days Left to Extend`;
    title = `Extend Validity — ${daysLeft} Days Left`;
    subject = `Extend validity for ${stayTitle} (${daysLeft} day${daysLeft === 1 ? '' : 's'} left)`;
    timeRemainingText = `${daysLeft} day${daysLeft === 1 ? '' : 's'} remaining`;
    subtitle = `Hi <strong>${guestName}</strong>, your booked month at <strong>${stayTitle}</strong> (Room ${roomNumber}) has ended. You still have <strong>${daysLeft} day${daysLeft === 1 ? '' : 's'} left</strong> to extend for <strong>${nextMonthLabel}</strong> with just UPI payment + 12-digit UTR.`;
  }

  const htmlContent = buildBrandedEmailHtml({
    badgeText,
    title,
    subtitle,
    detailsRows: [
      { label: 'Property', value: stayTitle || 'Stay In Property' },
      { label: 'Room No.', value: `Room ${roomNumber} (${roomType})` },
      { label: 'Next Month', value: nextMonthLabel || 'Next Month' },
      { label: 'Monthly Rent', value: `₹${Number(amount || 0).toLocaleString('en-IN')}` },
      { label: 'Window Status', value: timeRemainingText },
    ],
    ctaText: 'Extend Validity Now',
    ctaUrl: targetUrl,
    footerNote: 'No personal details or Aadhaar photo re-upload needed — just scan QR and submit your 12-digit UTR.',
  });

  return dispatchBrandedEmail({
    to: guestEmail,
    subject,
    text: `${subject}\n\nHello ${guestName},\nProperty: ${stayTitle}\nRoom: Room ${roomNumber} (${roomType})\nNext Month: ${nextMonthLabel}\nRent: ₹${amount}\nStatus: ${timeRemainingText}\n\nExtend now at: ${targetUrl}\n\nStay In Team`,
    html: htmlContent,
    senderLabel: 'Stay In Renewals',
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
}) {
  if (!managerEmail) return null;
  const resolvedOwner = ownerName || hostName || 'Property Owner';
  const resolvedTitle = stayTitle || propertyName || 'Stay In Property';
  const targetUrl = inviteUrl || `${getClientBaseUrl()}/?managerInvite=`;
  const subject = `Property Manager Invitation — ${resolvedTitle}`;

  const htmlContent = buildBrandedEmailHtml({
    badgeText: 'Manager Invitation',
    title: `Manage ${resolvedTitle}`,
    subtitle: `Hi <strong>${managerName || 'Partner'}</strong>, <strong>${resolvedOwner}</strong> invited you to act as the Property Manager for <strong>${resolvedTitle}</strong> on Stay In. Accept this single-use invitation within ${expiresHours} hours to activate your access.`,
    detailsRows: [
      { label: 'Property', value: resolvedTitle },
      { label: 'Invited By', value: resolvedOwner },
      { label: 'Assigned Role', value: 'Property Manager (Rooms, Users & Paid)' },
      { label: 'Link Validity', value: `${expiresHours} Hours (Single-use)` },
    ],
    ctaText: 'Accept Invitation & Open Dashboard',
    ctaUrl: targetUrl,
    footerNote: 'Do not share this invitation link. You will set or verify your own login credentials on the Stay In Host Login window.',
  });

  return dispatchBrandedEmail({
    to: managerEmail,
    subject,
    text: `${subject}\n\nHello ${managerName || 'Partner'},\n${resolvedOwner} invited you to manage ${resolvedTitle} on Stay In.\n\nAccept invitation within ${expiresHours} hours:\n${targetUrl}\n\nStay In Team`,
    html: htmlContent,
    senderLabel: 'Stay In Team',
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
  const targetUrl = dashboardUrl || `${getClientBaseUrl()}/host/dashboard?hostLogin=1`;
  const subject = `Property Details Updated — ${resolvedTitle}`;

  const htmlContent = buildBrandedEmailHtml({
    badgeText: 'Property Updated',
    title: `${resolvedTitle} Updated`,
    subtitle: `Hi <strong>${managerName || 'Partner'}</strong>, <strong>${resolvedOwner}</strong> has updated the property details for <strong>${resolvedTitle}</strong> on Stay In. Open your Property Manager dashboard to review the latest rooms, pricing, and bookings.`,
    detailsRows: [
      { label: 'Property', value: resolvedTitle },
      { label: 'Updated By', value: `${resolvedOwner} (Owner)` },
      { label: 'Your Role', value: 'Property Manager (Rooms, Users & Paid)' },
    ],
    ctaText: 'Open Manager Dashboard',
    ctaUrl: targetUrl,
    footerNote: 'If you are not signed in yet, you will be prompted to verify via the Stay In Host Login window before entering the dashboard.',
  });

  return dispatchBrandedEmail({
    to: managerEmail,
    subject,
    text: `${subject}\n\nHello ${managerName || 'Partner'},\n${resolvedOwner} updated ${resolvedTitle} on Stay In.\n\nOpen your dashboard:\n${targetUrl}\n\nStay In Team`,
    html: htmlContent,
    senderLabel: 'Stay In Team',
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
  const targetUrl = dashboardUrl || `${getClientBaseUrl()}/host/dashboard`;
  const subject = `Security Alert: Property Manager ${actionLabel} — ${stayTitle || 'Stay In'}`;

  const htmlContent = buildBrandedEmailHtml({
    badgeText: 'Owner Security Alert',
    title: `Manager ${actionLabel}`,
    subtitle: `Hi <strong>${ownerName || 'Host Partner'}</strong>, this is an owner-only security confirmation that the Property Manager assignment for <strong>${stayTitle || 'your property'}</strong> was updated.`,
    detailsRows: [
      { label: 'Property', value: stayTitle || 'Stay In Property' },
      { label: 'Action', value: actionLabel },
      ...(managerName ? [{ label: 'Manager Name', value: managerName }] : []),
      ...(managerEmail ? [{ label: 'Manager Email', value: managerEmail }] : []),
    ],
    ctaText: 'Open Host Dashboard',
    ctaUrl: targetUrl,
    footerNote: 'If you did not authorize this change, remove the manager immediately from your Property tab and reset your password.',
  });

  return dispatchBrandedEmail({
    to: ownerEmail,
    subject,
    text: `${subject}\n\nProperty: ${stayTitle}\nAction: ${actionLabel}\nManager: ${managerName || 'N/A'} (${managerEmail || 'N/A'})\n\nManage at: ${targetUrl}`,
    html: htmlContent,
    senderLabel: 'Stay In Security',
    simulatorLog: `[LOCAL EMAIL SIMULATOR] Owner Manager Alert (${actionLabel}) to: ${ownerEmail}`,
    successLog: `✅ Owner Manager Alert (${actionLabel}) sent to [${ownerEmail}]`,
    errorLog: `❌ Failed to send Owner Manager Alert to [${ownerEmail}]`,
  });
}



