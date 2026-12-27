import nodemailer from 'nodemailer';
import mongoose from 'mongoose';
import env from '../config/env.js';
import { getEmailDictionary } from '../i18n/emailDictionaries.js';
import { getDigestDictionary } from '../i18n/digestDictionaries.js';
import DailyEmailQuota from '../models/DailyEmailQuota.js';
import { nowIST } from '../utils/dates.js';

export const escapeHtml = (val) => {
  if (val === null || val === undefined) return '';
  return String(val)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
};

const safeHref = (url) => {
  const raw = String(url || '').trim();
  if (!/^https?:\/\//i.test(raw) && !raw.startsWith('/')) {
    return '#';
  }
  return escapeHtml(raw);
};

let mailSenderOverride = null;

export function setMailSenderForTests(fn) {
  mailSenderOverride = typeof fn === 'function' ? fn : null;
}

export function getEmailDailyLimit() {
  return Math.max(1, Number(process.env.EMAIL_DAILY_LIMIT || env.EMAIL_DAILY_LIMIT || 250));
}

export function getTodayIstKey(now = new Date()) {
  return nowIST(now).toFormat('yyyy-MM-dd');
}

export async function getRemainingDigestEmailQuota(now = new Date()) {
  const dateIst = getTodayIstKey(now);
  const limit = getEmailDailyLimit();
  const row = await DailyEmailQuota.findOne({ dateIst }).lean();
  const used = row?.count || 0;
  return { dateIst, limit, used, remaining: Math.max(0, limit - used) };
}

async function incrementDailyEmailQuota(now = new Date()) {
  if (mongoose.connection.readyState !== 1) return;
  try {
    const dateIst = getTodayIstKey(now);
    await DailyEmailQuota.findOneAndUpdate(
      { dateIst },
      { $inc: { count: 1 } },
      { upsert: true, returnDocument: 'after' }
    );
  } catch {
    // Never fail mail delivery if quota counter cannot increment
  }
}

let transporter = null;

// Initialize SMTP transporter if credentials exist
if (env.SMTP_HOST && env.SMTP_USER && env.SMTP_PASS) {
  transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT || 587,
    secure: env.SMTP_PORT === 465,
    auth: {
      user: env.SMTP_USER,
      pass: env.SMTP_PASS,
    },
  });
}

const sendMailSafe = async ({ to, subject, html, text, devLogSummary, now = new Date() }) => {
  const plainText = text || html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

  if (mailSenderOverride) {
    const ok = await mailSenderOverride({ to, subject, html, text: plainText });
    if (ok !== false) await incrementDailyEmailQuota(now);
    return ok !== false;
  }

  if (transporter) {
    try {
      await transporter.sendMail({
        from: env.EMAIL_FROM,
        to,
        subject,
        html,
        text: plainText,
      });
      await incrementDailyEmailQuota(now);
      return true;
    } catch (err) {
      console.error(`❌ Failed to send email to ${to} via SMTP:`, err.message);
      return false;
    }
  }

  await incrementDailyEmailQuota(now);

  if (env.NODE_ENV === 'development') {
    console.log('\n======================================================');
    console.log(`📧 [DEV EMAIL] ${subject}`);
    console.log(`Recipient: ${to}`);
    if (devLogSummary) console.log(devLogSummary);
    console.log('======================================================\n');
  }

  return true;
};

/**
 * Standardized responsive, light-themed HTML email layout (supports en, hi, mr).
 * Zero tracking pixels or third-party scripts.
 */
export const buildTransactionalEmailLayout = ({
  lang = 'en',
  badge,
  badgeBg = '#ECFDF5',
  badgeColor = '#065F46',
  heading,
  name = 'User',
  contentHtml,
  buttonText,
  buttonUrl,
  buttonColor = '#0D9488',
  alertBoxHtml,
}) => {
  const dict = getEmailDictionary(lang);
  return `<!DOCTYPE html>
<html lang="${dict.htmlLang}">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${heading}</title>
    <style>
      body { font-family: 'Noto Sans Devanagari', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; background-color: #F0FDFA; margin: 0; padding: 24px; color: #1E293B; }
      .container { max-width: 540px; margin: 0 auto; background: #ffffff; border-radius: 16px; border: 1px solid #CCFBF1; padding: 32px; box-shadow: 0 4px 20px rgba(13, 148, 136, 0.08); }
      .logo { font-size: 20px; font-weight: 800; color: #0D9488; text-decoration: none; display: inline-block; margin-bottom: 20px; letter-spacing: -0.5px; }
      .badge { display: inline-block; padding: 4px 12px; border-radius: 9999px; font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 16px; background-color: ${badgeBg}; color: ${badgeColor}; }
      h2 { color: #134E4A; margin-top: 0; font-size: 20px; font-weight: 700; line-height: 1.4; }
      p { font-size: 14px; line-height: 1.7; color: #475569; margin: 14px 0; }
      .alert-box { background-color: #F8FAFC; border: 1px solid #E2E8F0; border-radius: 8px; padding: 14px; margin: 18px 0; font-size: 13px; line-height: 1.6; color: #334155; }
      .btn { display: inline-block; background-color: ${buttonColor}; color: #ffffff !important; padding: 12px 28px; border-radius: 10px; text-decoration: none; font-weight: 600; font-size: 14px; margin: 18px 0; }
      .footer { margin-top: 32px; padding-top: 16px; border-top: 1px solid #F1F5F9; font-size: 12px; color: #94A3B8; line-height: 1.6; }
    </style>
  </head>
  <body>
    <div class="container">
      <div class="logo">🏥 MediBridge</div>
      ${badge ? `<div><span class="badge">${badge}</span></div>` : ''}
      <h2>${escapeHtml(heading)}</h2>
      <p>${dict.greeting(escapeHtml(name))}</p>
      ${alertBoxHtml ? `<div class="alert-box">${alertBoxHtml}</div>` : ''}
      ${contentHtml}
      ${buttonText && buttonUrl ? `
      <div style="text-align: center; margin: 24px 0;">
        <a href="${safeHref(buttonUrl)}" class="btn" target="_blank">${escapeHtml(buttonText)}</a>
      </div>` : ''}
      <div class="footer">
        <p><strong>${dict.footerTitle}</strong></p>
        <p style="margin-top: 6px; font-size: 11px; color: #94A3B8;">
          ${dict.footerDisclaimer}
        </p>
      </div>
    </div>
  </body>
</html>`;
};

/**
 * Pure renderer returning `{ subject, html, lang }` for any transactional email template.
 * Enables deterministic localization and unit snapshot testing across 'en', 'hi', and 'mr'.
 */
export function renderTransactionalEmail(templateKey, params = {}, lang = 'en') {
  const dict = getEmailDictionary(lang);
  const safeLang = dict.htmlLang;

  switch (templateKey) {
    case 'passwordReset': {
      const t = dict.passwordReset;
      const resetUrl = `${env.CLIENT_URL}/reset-password/${encodeURIComponent(params.resetToken || '')}`;
      return {
        lang: safeLang,
        subject: t.subject,
        html: buildTransactionalEmailLayout({
          lang: safeLang,
          badge: t.badge,
          badgeBg: '#E0F2FE',
          badgeColor: '#0369A1',
          heading: t.heading,
          name: params.name || 'User',
          contentHtml: `<p>${t.body1}</p><p>${t.body2}</p>`,
          buttonText: t.button,
          buttonUrl: resetUrl,
          buttonColor: '#0D9488',
        }),
      };
    }

    case 'orgVerified': {
      const t = dict.orgVerified;
      const dashboardUrl = `${env.CLIENT_URL}/ngo/dashboard`;
      const safeOrgName = escapeHtml(params.orgName || '');
      const safeName = escapeHtml(params.name || 'Partner');
      return {
        lang: safeLang,
        subject: t.subject(params.orgName || ''),
        html: buildTransactionalEmailLayout({
          lang: safeLang,
          badge: t.badge,
          badgeBg: '#ECFDF5',
          badgeColor: '#047857',
          heading: t.heading(safeName),
          name: params.name || 'Partner',
          contentHtml: `<p>${t.body1(safeOrgName)}</p><p>${t.body2}</p>`,
          buttonText: t.button,
          buttonUrl: dashboardUrl,
          buttonColor: '#0D9488',
        }),
      };
    }

    case 'orgRejected': {
      const t = dict.orgRejected;
      const onboardingUrl = `${env.CLIENT_URL}/ngo/onboarding`;
      const safeOrgName = escapeHtml(params.orgName || '');
      const safeNote = escapeHtml(params.note || t.defaultNote);
      return {
        lang: safeLang,
        subject: t.subject(params.orgName || ''),
        html: buildTransactionalEmailLayout({
          lang: safeLang,
          badge: t.badge,
          badgeBg: '#FFF1F2',
          badgeColor: '#BE123C',
          heading: t.heading(safeOrgName),
          name: params.name || 'Partner',
          alertBoxHtml: `<strong>${t.noteLabel}</strong><br />${safeNote}`,
          contentHtml: `<p>${t.body1}</p><p>${t.body2}</p>`,
          buttonText: t.button,
          buttonUrl: onboardingUrl,
          buttonColor: '#E11D48',
        }),
      };
    }

    case 'userApproved': {
      const t = dict.userApproved;
      const safeRoleSlug = ['donor', 'pharmacist', 'ngo', 'admin'].includes(params.role)
        ? params.role
        : 'pharmacist';
      const dashboardUrl = `${env.CLIENT_URL}/${safeRoleSlug}/dashboard`;
      return {
        lang: safeLang,
        subject: t.subject,
        html: buildTransactionalEmailLayout({
          lang: safeLang,
          badge: t.badge,
          badgeBg: '#ECFDF5',
          badgeColor: '#047857',
          heading: t.heading(escapeHtml(params.name || 'Partner')),
          name: params.name || 'Partner',
          contentHtml: `<p>${t.body1}</p><p>${t.body2}</p>`,
          buttonText: t.button,
          buttonUrl: dashboardUrl,
          buttonColor: '#0D9488',
        }),
      };
    }

    case 'userRejected': {
      const t = dict.userRejected;
      const safeNote = escapeHtml(params.note || t.defaultNote);
      const safeRole = escapeHtml(params.role || '');
      return {
        lang: safeLang,
        subject: t.subject,
        html: buildTransactionalEmailLayout({
          lang: safeLang,
          badge: t.badge,
          badgeBg: '#FFF1F2',
          badgeColor: '#BE123C',
          heading: t.heading,
          name: params.name || 'Applicant',
          alertBoxHtml: `<strong>${t.noteLabel}</strong><br />${safeNote}`,
          contentHtml: `<p>${t.body1(safeRole)}</p><p>${t.body2}</p>`,
        }),
      };
    }

    case 'expiryAlert': {
      const t = dict.expiryAlert;
      const isExpiredType = params.type === 'expired';
      const count = params.count ?? 0;
      return {
        lang: safeLang,
        subject: isExpiredType ? t.subjectExpired(count) : t.subjectWarning(count),
        html: buildTransactionalEmailLayout({
          lang: safeLang,
          badge: isExpiredType ? t.badgeExpired : t.badgeWarning,
          badgeBg: isExpiredType ? '#FFE4E6' : '#FEF3C7',
          badgeColor: isExpiredType ? '#E11D48' : '#D97706',
          heading: t.heading,
          name: params.name || 'Donor',
          contentHtml: `<p>${isExpiredType ? t.bodyExpired(count) : t.bodyWarning(count)}</p><p>${t.body2}</p>`,
          buttonText: t.button,
          buttonUrl: `${env.CLIENT_URL}/donor/expiry?priority=critical`,
          buttonColor: '#0D9488',
        }),
      };
    }

    case 'verificationDecision': {
      const t = dict.verificationDecision;
      const safeDonationId = encodeURIComponent(params.donationId || '');
      const donationUrl = `${env.CLIENT_URL}/donor/donations/${safeDonationId}`;
      const safeDonationCode = escapeHtml(params.donationCode || '');
      return {
        lang: safeLang,
        subject: t.subject(params.donationCode || ''),
        html: buildTransactionalEmailLayout({
          lang: safeLang,
          badge: t.badge,
          badgeBg: '#ECFDF5',
          badgeColor: '#065F46',
          heading: t.heading,
          name: params.name || 'Donor',
          alertBoxHtml: `<strong>${t.approvedLabel}</strong> ${Number(params.approvedCount ?? 0)}<br /><strong>${t.rejectedLabel}</strong> ${Number(params.rejectedCount ?? 0)}`,
          contentHtml: `<p>${t.body1(safeDonationCode)}</p><p>${t.body2}</p>`,
          buttonText: t.button,
          buttonUrl: donationUrl,
          buttonColor: '#0D9488',
        }),
      };
    }

    case 'verificationMoreInfo': {
      const t = dict.verificationMoreInfo;
      const safeDonationId = encodeURIComponent(params.donationId || '');
      const donationUrl = `${env.CLIENT_URL}/donor/donations/${safeDonationId}`;
      const safeMedicineName = escapeHtml(params.medicineName || '');
      const safeDonationCode = escapeHtml(params.donationCode || '');
      const safeQuestion = escapeHtml(params.question || '');
      return {
        lang: safeLang,
        subject: t.subject(params.medicineName || '', params.donationCode || ''),
        html: buildTransactionalEmailLayout({
          lang: safeLang,
          badge: t.badge,
          badgeBg: '#FEF3C7',
          badgeColor: '#92400E',
          heading: t.heading,
          name: params.name || 'Donor',
          alertBoxHtml: `<strong>${t.questionLabel}</strong><br />"${safeQuestion}"`,
          contentHtml: `<p>${t.body1(safeMedicineName, safeDonationCode)}</p><p>${t.body2}</p>`,
          buttonText: t.button,
          buttonUrl: donationUrl,
          buttonColor: '#D97706',
        }),
      };
    }

    case 'accountStatusChanged': {
      const t = dict.accountStatusChanged;
      const action = params.action;
      const safeReason = escapeHtml(params.reason || '');
      let title = t.updatedTitle;
      let badgeBg = '#E0F2FE';
      let badgeColor = '#0369A1';
      let message = t.updatedMsg;

      if (action === 'suspend') {
        title = t.suspendedTitle;
        badgeBg = '#FEF3C7';
        badgeColor = '#92400E';
        message = t.suspendedMsg(safeReason);
      } else if (action === 'block') {
        title = t.blockedTitle;
        badgeBg = '#FFE4E6';
        badgeColor = '#BE123C';
        message = t.blockedMsg(safeReason);
      } else if (action === 'reactivate') {
        title = t.reactivatedTitle;
        badgeBg = '#ECFDF5';
        badgeColor = '#047857';
        message = t.reactivatedMsg;
      }

      return {
        lang: safeLang,
        subject: `MediBridge - ${title}`,
        html: buildTransactionalEmailLayout({
          lang: safeLang,
          badge: title,
          badgeBg,
          badgeColor,
          heading: title,
          name: params.name || 'User',
          contentHtml: `<p>${message}</p><p>${t.body2}</p>`,
        }),
      };
    }

    default:
      throw new Error(`Unknown email template key: ${templateKey}`);
  }
}

export const sendPasswordResetEmail = async ({ to, name, resetToken, lang = 'en' }) => {
  const { subject, html } = renderTransactionalEmail('passwordReset', { name, resetToken }, lang);
  return sendMailSafe({
    to,
    subject,
    html,
    devLogSummary: `🔗 Reset URL: ${env.CLIENT_URL}/reset-password/${resetToken}`,
  });
};

export const sendOrgVerifiedEmail = async ({ to, name, orgName, lang = 'en' }) => {
  const { subject, html } = renderTransactionalEmail('orgVerified', { name, orgName }, lang);
  return sendMailSafe({
    to,
    subject,
    html,
    devLogSummary: `Organization ${orgName} approved.`,
  });
};

export const sendOrgRejectedEmail = async ({ to, name, orgName, note, lang = 'en' }) => {
  const { subject, html } = renderTransactionalEmail('orgRejected', { name, orgName, note }, lang);
  return sendMailSafe({
    to,
    subject,
    html,
    devLogSummary: `Organization ${orgName} rejected. Reason: ${note}`,
  });
};

export const sendUserApprovedEmail = async ({ to, name, role, lang = 'en' }) => {
  const { subject, html } = renderTransactionalEmail('userApproved', { name, role }, lang);
  return sendMailSafe({
    to,
    subject,
    html,
    devLogSummary: `User ${name} (${role}) approved.`,
  });
};

export const sendUserRejectedEmail = async ({ to, name, role, note, lang = 'en' }) => {
  const { subject, html } = renderTransactionalEmail('userRejected', { name, role, note }, lang);
  return sendMailSafe({
    to,
    subject,
    html,
    devLogSummary: `User ${name} rejected. Reason: ${note}`,
  });
};

export const sendExpiryAlertEmail = async ({ to, name, count, type, lang = 'en' }) => {
  const { subject, html } = renderTransactionalEmail('expiryAlert', { name, count, type }, lang);
  return sendMailSafe({
    to,
    subject,
    html,
    devLogSummary: `Expiry alert (${type}) sent to ${name} for ${count} items.`,
  });
};

export const sendVerificationDecisionEmail = async ({
  to,
  name,
  donationCode,
  donationId,
  approvedCount = 0,
  rejectedCount = 0,
  lang = 'en',
}) => {
  const { subject, html } = renderTransactionalEmail(
    'verificationDecision',
    { name, donationCode, donationId, approvedCount, rejectedCount },
    lang
  );
  return sendMailSafe({
    to,
    subject,
    html,
    devLogSummary: `Verification complete email sent to ${to} (${donationCode}): ${approvedCount} approved, ${rejectedCount} rejected.`,
  });
};

export const sendVerificationMoreInfoEmail = async ({
  to,
  name,
  donationCode,
  donationId,
  medicineName,
  question,
  lang = 'en',
}) => {
  const { subject, html } = renderTransactionalEmail(
    'verificationMoreInfo',
    { name, donationCode, donationId, medicineName, question },
    lang
  );
  return sendMailSafe({
    to,
    subject,
    html,
    devLogSummary: `Clarification request email sent to ${to} for ${medicineName}: ${question}`,
  });
};

export const sendAccountStatusChangedEmail = async ({ to, name, action, reason, lang = 'en' }) => {
  const { subject, html } = renderTransactionalEmail(
    'accountStatusChanged',
    { name, action, reason },
    lang
  );
  return sendMailSafe({
    to,
    subject,
    html,
    devLogSummary: `ℹ️ Status changed to: ${action} for ${to}`,
  });
};

export const renderDailyDigestEmail = ({
  name = 'User',
  lang = 'en',
  items = [],
  dashboardUrl,
  unsubscribeUrl,
  preferencesUrl,
}) => {
  const d = getDigestDictionary(lang);
  const safeClient = (env.CLIENT_URL || 'https://medi-bridge-taupe.vercel.app').replace(/\/+$/, '');
  const listHtml = items
    .map((item) => {
      const rawPath = String(item.path || '/');
      const safePath = rawPath.startsWith('/') && !rawPath.startsWith('//') ? rawPath : '/';
      const targetUrl = `${safeClient}${safePath}`;
      return `<li style="margin:8px 0;color:#334155;"><span>${escapeHtml(item.text)}</span> &nbsp;<a href="${safeHref(targetUrl)}" style="color:#0D9488;font-weight:600;text-decoration:none;">${d.openLink} &rarr;</a></li>`;
    })
    .join('');

  const footerExtraHtml = `<p style="margin-top:14px;font-size:12px;color:#64748B;">
    <a href="${safeHref(preferencesUrl)}" style="color:#0D9488;text-decoration:underline;">${d.managePrefsLink}</a>
    &nbsp;|&nbsp;
    <a href="${safeHref(unsubscribeUrl)}" style="color:#64748B;text-decoration:underline;">${d.unsubscribeLink}</a>
  </p>`;

  const html = buildTransactionalEmailLayout({
    lang,
    badge: d.badge,
    heading: d.heading,
    name,
    contentHtml: `<p>${d.intro}</p><ul style="padding-left:18px;margin:12px 0;">${listHtml}</ul>${footerExtraHtml}`,
    buttonText: d.openDashboard,
    buttonUrl: dashboardUrl || safeClient,
  });

  const plainLines = [
    d.heading,
    '',
    d.intro,
    ...items.map((item) => `- ${item.text} (${safeClient}${item.path || '/'})`),
    '',
    `${d.managePrefsLink}: ${preferencesUrl}`,
    `${d.unsubscribeLink}: ${unsubscribeUrl}`,
  ].join('\n');

  return { subject: d.subject, html, text: plainLines };
};

export const sendDailyDigestEmail = async ({
  to,
  name,
  lang = 'en',
  items = [],
  dashboardUrl,
  unsubscribeUrl,
  preferencesUrl,
  now = new Date(),
}) => {
  const { subject, html, text } = renderDailyDigestEmail({
    name,
    lang,
    items,
    dashboardUrl,
    unsubscribeUrl,
    preferencesUrl,
  });
  return sendMailSafe({
    to,
    subject,
    html,
    text,
    now,
    devLogSummary: `Daily digest (${lang}) with ${items.length} actionable buckets sent to ${to}`,
  });
};

export default {
  buildTransactionalEmailLayout,
  renderTransactionalEmail,
  renderDailyDigestEmail,
  sendPasswordResetEmail,
  sendOrgVerifiedEmail,
  sendOrgRejectedEmail,
  sendUserApprovedEmail,
  sendUserRejectedEmail,
  sendExpiryAlertEmail,
  sendVerificationDecisionEmail,
  sendVerificationMoreInfoEmail,
  sendAccountStatusChangedEmail,
  sendDailyDigestEmail,
};
