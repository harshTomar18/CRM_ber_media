const { env } = require('../config/env');
const { getDecryptedEmailConfig } = require('../modules/communication-providers/communicationProvider.service');
const { sendSmtpEmail } = require('../modules/communication-providers/providers/smtp.provider');

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getAlertRecipients() {
  const seen = new Set();
  return (env.notifyEmails || [])
    .map((e) => String(e || '').trim().toLowerCase())
    .filter((e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e))
    .filter((e) => {
      if (seen.has(e)) return false;
      seen.add(e);
      return true;
    });
}

async function dispatchAlert({ subject, html, text }) {
  if (env.nodeEnv === 'test' || process.env.NODE_ENV === 'test' || process.env.NODE_TEST_CONTEXT) {
    return { sent: false, reason: 'test_environment' };
  }

  const recipients = getAlertRecipients();
  if (recipients.length === 0) {
    return { sent: false, reason: 'no_notify_emails' };
  }

  const config = await getDecryptedEmailConfig();
  if (!config.enabled || !config.smtpHost || !config.senderEmail) {
    return { sent: false, reason: 'smtp_not_configured' };
  }

  const info = await sendSmtpEmail(config, {
    to: recipients.join(', '),
    subject,
    html,
    text,
  });

  return {
    sent: true,
    recipients,
    providerMessageId: info.providerMessageId || null,
  };
}

function queueAlert(label, payloadBuilder) {
  if (env.nodeEnv === 'test' || process.env.NODE_ENV === 'test' || process.env.NODE_TEST_CONTEXT) {
    return;
  }
  setImmediate(async () => {
    try {
      const payload = await payloadBuilder();
      if (!payload) return;
      const result = await dispatchAlert(payload);
      if (result.sent) {
        console.log(`[ALERT_MAILER] ${label} accepted (${result.recipients.length} recipient(s))`);
      }
    } catch (err) {
      console.warn(`[ALERT_MAILER] ${label} failed: ${err?.publicMessage || err?.message || 'unknown error'}`);
    }
  });
}

function sendNewLeadAlert({ lead, websiteName = '', assignedUserName = '', origin = 'integration' }) {
  if (!lead) return;
  queueAlert('new_lead', () => {
    const safeWebsite = escapeHtml(websiteName || 'Website');
    const safeName = escapeHtml(lead.name || 'New Lead');
    const safeEmail = escapeHtml(lead.email || '—');
    const safePhone = escapeHtml(lead.phone || '—');
    const safeSource = escapeHtml(lead.source || origin || '—');
    const safeOwner = escapeHtml(assignedUserName || 'Unassigned');
    const safeMessage = escapeHtml(lead.message || '—');

    const subject = `New Lead: ${lead.name || 'Inquiry'} (${websiteName || 'CRM'})`;
    const html = `
      <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;">
        <div style="background:#4f46e5;color:#ffffff;padding:16px 20px;">
          <h2 style="margin:0;font-size:18px;">New Lead Received</h2>
          <p style="margin:4px 0 0;font-size:13px;opacity:0.9;">${safeWebsite} &middot; ${escapeHtml(origin === 'manual' ? 'Manual Entry' : 'Website API')}</p>
        </div>
        <div style="padding:20px;color:#1e293b;font-size:14px;line-height:1.6;">
          <table style="width:100%;border-collapse:collapse;">
            <tr><td style="padding:6px 0;color:#64748b;width:140px;"><strong>Name</strong></td><td>${safeName}</td></tr>
            <tr><td style="padding:6px 0;color:#64748b;"><strong>Email</strong></td><td>${safeEmail}</td></tr>
            <tr><td style="padding:6px 0;color:#64748b;"><strong>Phone</strong></td><td>${safePhone}</td></tr>
            <tr><td style="padding:6px 0;color:#64748b;"><strong>Website</strong></td><td>${safeWebsite}</td></tr>
            <tr><td style="padding:6px 0;color:#64748b;"><strong>Source</strong></td><td>${safeSource}</td></tr>
            <tr><td style="padding:6px 0;color:#64748b;"><strong>Assigned To</strong></td><td>${safeOwner}</td></tr>
            <tr><td style="padding:6px 0;color:#64748b;vertical-align:top;"><strong>Message</strong></td><td>${safeMessage}</td></tr>
          </table>
        </div>
      </div>
    `;
    const text = [
      `New Lead Received (${websiteName || 'CRM'})`,
      `Name: ${lead.name || '—'}`,
      `Email: ${lead.email || '—'}`,
      `Phone: ${lead.phone || '—'}`,
      `Source: ${lead.source || origin || '—'}`,
      `Assigned To: ${assignedUserName || 'Unassigned'}`,
      `Message: ${lead.message || '—'}`,
    ].join('\n');

    return { subject, html, text };
  });
}

function sendPaymentConfirmedAlert({ payment, invoiceNumber = '', clientName = '', verifiedByName = '' }) {
  if (!payment) return;
  queueAlert('payment_confirmed', () => {
    const amountLabel = `${payment.currency || ''} ${Number(payment.amount || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`.trim();
    const safePayNum = escapeHtml(payment.paymentNumber || '—');
    const safeInvNum = escapeHtml(invoiceNumber || '—');
    const safeClient = escapeHtml(clientName || '—');
    const safeMethod = escapeHtml(String(payment.method || '').replace(/_/g, ' ') || '—');
    const safeRef = escapeHtml(payment.referenceNumber || '—');
    const safeVerifier = escapeHtml(verifiedByName || '—');

    const subject = `Payment Confirmed: ${payment.paymentNumber || ''} (${amountLabel})`;
    const html = `
      <div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden;">
        <div style="background:#059669;color:#ffffff;padding:16px 20px;">
          <h2 style="margin:0;font-size:18px;">Payment Confirmed</h2>
          <p style="margin:4px 0 0;font-size:13px;opacity:0.9;">${safePayNum} &middot; ${escapeHtml(amountLabel)}</p>
        </div>
        <div style="padding:20px;color:#1e293b;font-size:14px;line-height:1.6;">
          <table style="width:100%;border-collapse:collapse;">
            <tr><td style="padding:6px 0;color:#64748b;width:150px;"><strong>Payment #</strong></td><td>${safePayNum}</td></tr>
            <tr><td style="padding:6px 0;color:#64748b;"><strong>Amount</strong></td><td><strong>${escapeHtml(amountLabel)}</strong></td></tr>
            <tr><td style="padding:6px 0;color:#64748b;"><strong>Invoice</strong></td><td>${safeInvNum}</td></tr>
            <tr><td style="padding:6px 0;color:#64748b;"><strong>Customer</strong></td><td>${safeClient}</td></tr>
            <tr><td style="padding:6px 0;color:#64748b;"><strong>Method</strong></td><td style="text-transform:capitalize;">${safeMethod}</td></tr>
            <tr><td style="padding:6px 0;color:#64748b;"><strong>Reference #</strong></td><td>${safeRef}</td></tr>
            <tr><td style="padding:6px 0;color:#64748b;"><strong>Confirmed By</strong></td><td>${safeVerifier}</td></tr>
          </table>
        </div>
      </div>
    `;
    const text = [
      `Payment Confirmed`,
      `Payment #: ${payment.paymentNumber || '—'}`,
      `Amount: ${amountLabel}`,
      `Invoice: ${invoiceNumber || '—'}`,
      `Customer: ${clientName || '—'}`,
      `Method: ${String(payment.method || '').replace(/_/g, ' ') || '—'}`,
      `Reference #: ${payment.referenceNumber || '—'}`,
      `Confirmed By: ${verifiedByName || '—'}`,
    ].join('\n');

    return { subject, html, text };
  });
}

module.exports = {
  getAlertRecipients,
  dispatchAlert,
  sendNewLeadAlert,
  sendPaymentConfirmedAlert,
};
