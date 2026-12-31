const nodemailer = require('nodemailer');

function createSmtpTransporter(config) {
  const port = Number(config.smtpPort) || 587;
  // Port 465 always requires implicit SSL/TLS; port 587 uses STARTTLS (secure: false).
  const secure = port === 465 ? true : port === 587 ? false : Boolean(config.smtpSecure);
  return nodemailer.createTransport({
    host: config.smtpHost,
    port,
    secure,
    auth:
      config.smtpUser && config.smtpPass
        ? { user: config.smtpUser, pass: config.smtpPass }
        : undefined,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });
}

async function verifySmtpConnection(config) {
  if (!config.smtpHost || !config.senderEmail) {
    throw new Error('SMTP host and sender email are required');
  }
  const transporter = createSmtpTransporter(config);
  await transporter.verify();
  return { ok: true, message: 'SMTP connection verified successfully' };
}

async function sendSmtpEmail(config, { to, subject, html, text, replyTo = '', attachments = [] }) {
  if (!config.smtpHost || !config.senderEmail) {
    const err = new Error('Email provider is not configured');
    err.code = 'PROVIDER_NOT_CONFIGURED';
    err.retryable = false;
    throw err;
  }

  const transporter = createSmtpTransporter(config);
  const from = config.senderName
    ? `"${String(config.senderName).replace(/["\r\n]/g, '')}" <${config.senderEmail}>`
    : config.senderEmail;

  const formattedAttachments = Array.isArray(attachments)
    ? attachments
        .filter((a) => a && a.filename && (a.content || a.path))
        .map((a) => ({
          filename: String(a.filename).replace(/[^\w.\-() ]/g, '_'),
          ...(a.content ? { content: a.content } : { path: a.path }),
          contentType: a.contentType || 'application/octet-stream',
        }))
    : [];

  try {
    const info = await transporter.sendMail({
      from,
      to,
      replyTo: replyTo || config.replyToEmail || undefined,
      subject,
      html: html || undefined,
      text: text || undefined,
      ...(formattedAttachments.length > 0 ? { attachments: formattedAttachments } : {}),
    });

    // SMTP acceptance means the relay accepted the message, NOT guaranteed inbox delivery.
    return {
      status: 'accepted',
      provider: 'smtp',
      providerMessageId: info.messageId || null,
      summary: `Accepted by SMTP server (${info.accepted?.length || 0} recipient(s))`,
    };
  } catch (err) {
    const msg = String(err?.message || 'SMTP send failed');
    const isAuth = /auth|535|invalid login|credentials/i.test(msg) || err.code === 'EAUTH';
    const isConnRefused = /ECONNREFUSED|ENOTFOUND|EHOSTUNREACH|EAI_AGAIN/i.test(`${err.code || ''} ${msg}`);
    const isTimeout = !isConnRefused && (err.code === 'ETIMEDOUT' || /timeout/i.test(msg));
    const wrapped = new Error(msg);
    wrapped.code = isAuth ? 'PROVIDER_AUTH_ERROR' : isConnRefused ? 'PROVIDER_UNREACHABLE' : isTimeout ? 'PROVIDER_TIMEOUT' : err.code || 'SMTP_ERROR';
    // Only mark uncertain on post-connect send timeout where relay may have accepted before socket dropped
    wrapped.uncertain = isTimeout && !/connection/i.test(msg);
    wrapped.retryable = !isAuth && (isConnRefused || /ECONNECTION|ECONNRESET|421|450|451|452/i.test(`${err.code || ''} ${msg}`));
    wrapped.publicMessage = isAuth
      ? 'Email provider authentication failed. Ask your administrator to check SMTP settings.'
      : 'Email could not be sent right now. Please try again or contact your administrator.';
    throw wrapped;
  }
}

module.exports = { verifySmtpConnection, sendSmtpEmail };
