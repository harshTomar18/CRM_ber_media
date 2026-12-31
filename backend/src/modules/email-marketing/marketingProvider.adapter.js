const crypto = require('crypto');
const { verifySmtpConnection, sendSmtpEmail } = require('../communication-providers/providers/smtp.provider');

/**
 * Modular bulk email provider adapter supporting:
 * 1. SendGrid (v3 HTTP API — built-in fetch)
 * 2. Amazon SES v2 (HTTP API with native AWS SigV4 signing — built-in crypto + fetch)
 * 3. SMTP (reuses existing CRM SMTP provider)
 *
 * IMPORTANT: Provider acceptance (`status: 'accepted'`) does NOT guarantee inbox delivery.
 * True delivery, open, click, bounce, and complaint statuses arrive via verified webhooks/tracking.
 */

function sha256Hex(data) {
  return crypto.createHash('sha256').update(data, 'utf8').digest('hex');
}

function hmac(key, data) {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function buildAwsSigV4Headers({ region, service = 'ses', accessKeyId, secretAccessKey, host, path, body }) {
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256Hex(body);
  const canonicalHeaders = `content-type:application/json\nhost:${host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
  const signedHeaders = 'content-type;host;x-amz-content-sha256;x-amz-date';
  const canonicalRequest = ['POST', path, '', canonicalHeaders, signedHeaders, payloadHash].join('\n');
  const credentialScope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = ['AWS4-HMAC-SHA256', amzDate, credentialScope, sha256Hex(canonicalRequest)].join('\n');
  const kDate = hmac(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, service);
  const kSigning = hmac(kService, 'aws4_request');
  const signature = crypto.createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex');
  return {
    'Content-Type': 'application/json',
    Host: host,
    'X-Amz-Date': amzDate,
    'X-Amz-Content-Sha256': payloadHash,
    Authorization: `AWS4-HMAC-SHA256 Credential=${accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
  };
}

async function sendViaSendGrid(config, msg) {
  if (!config.sendgridApiKey || !msg.fromEmail) {
    const err = new Error('SendGrid API key and verified sender email are required');
    err.code = 'PROVIDER_NOT_CONFIGURED';
    err.retryable = false;
    throw err;
  }

  const payload = {
    personalizations: [
      {
        to: [{ email: msg.to, ...(msg.toName ? { name: msg.toName } : {}) }],
        custom_args: {
          campaignId: String(msg.meta?.campaignId || ''),
          recipientId: String(msg.meta?.recipientId || ''),
        },
      },
    ],
    from: { email: msg.fromEmail, ...(msg.fromName ? { name: msg.fromName } : {}) },
    ...(msg.replyTo ? { reply_to: { email: msg.replyTo } } : {}),
    subject: msg.subject,
    content: [
      ...(msg.text ? [{ type: 'text/plain', value: msg.text }] : []),
      { type: 'text/html', value: msg.html },
    ],
    headers: {
      ...(msg.unsubscribeUrl ? { 'List-Unsubscribe': `<${msg.unsubscribeUrl}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' } : {}),
    },
  };

  const resp = await fetch('https://api.sendgrid.com/v3/mail/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.sendgridApiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(15000),
  });

  if (resp.ok || resp.status === 202) {
    const messageId = resp.headers.get('x-message-id') || null;
    return {
      status: 'accepted',
      provider: 'sendgrid',
      providerMessageId: messageId,
      summary: `Accepted by SendGrid (HTTP ${resp.status})`,
    };
  }

  const errText = await resp.text().catch(() => '');
  const err = new Error(`SendGrid HTTP ${resp.status}: ${errText.slice(0, 240)}`);
  err.code = resp.status === 401 || resp.status === 403 ? 'PROVIDER_AUTH_ERROR' : 'SENDGRID_ERROR';
  err.retryable = resp.status === 429 || resp.status >= 500;
  throw err;
}

async function sendViaSes(config, msg) {
  if (!config.sesAccessKeyId || !config.sesSecretAccessKey || !msg.fromEmail) {
    const err = new Error('Amazon SES credentials and verified sender email are required');
    err.code = 'PROVIDER_NOT_CONFIGURED';
    err.retryable = false;
    throw err;
  }

  const region = config.sesRegion || 'us-east-1';
  const host = `email.${region}.amazonaws.com`;
  const path = '/v2/email/outbound-emails';
  const from = msg.fromName
    ? `"${String(msg.fromName).replace(/["\r\n]/g, '')}" <${msg.fromEmail}>`
    : msg.fromEmail;

  const bodyObj = {
    FromEmailAddress: from,
    Destination: { ToAddresses: [msg.to] },
    ...(msg.replyTo ? { ReplyToAddresses: [msg.replyTo] } : {}),
    Content: {
      Simple: {
        Subject: { Data: msg.subject, Charset: 'UTF-8' },
        Body: {
          Html: { Data: msg.html, Charset: 'UTF-8' },
          ...(msg.text ? { Text: { Data: msg.text, Charset: 'UTF-8' } } : {}),
        },
        Headers: [
          ...(msg.unsubscribeUrl
            ? [
                { Name: 'List-Unsubscribe', Value: `<${msg.unsubscribeUrl}>` },
                { Name: 'List-Unsubscribe-Post', Value: 'List-Unsubscribe=One-Click' },
              ]
            : []),
        ],
      },
    },
    ...(config.sesConfigurationSet ? { ConfigurationSetName: config.sesConfigurationSet } : {}),
    EmailTags: [
      ...(msg.meta?.campaignId ? [{ Name: 'campaignId', Value: String(msg.meta.campaignId).replace(/[^a-zA-Z0-9_-]/g, '') }] : []),
      ...(msg.meta?.recipientId ? [{ Name: 'recipientId', Value: String(msg.meta.recipientId).replace(/[^a-zA-Z0-9_-]/g, '') }] : []),
    ],
  };

  const body = JSON.stringify(bodyObj);
  const headers = buildAwsSigV4Headers({
    region,
    accessKeyId: config.sesAccessKeyId,
    secretAccessKey: config.sesSecretAccessKey,
    host,
    path,
    body,
  });

  const resp = await fetch(`https://${host}${path}`, {
    method: 'POST',
    headers,
    body,
    signal: AbortSignal.timeout(15000),
  });

  const text = await resp.text().catch(() => '');
  if (resp.ok) {
    let parsed = {};
    try { parsed = JSON.parse(text); } catch { /* ignore */ }
    return {
      status: 'accepted',
      provider: 'ses',
      providerMessageId: parsed.MessageId || null,
      summary: `Accepted by Amazon SES (${region})`,
    };
  }

  const err = new Error(`Amazon SES HTTP ${resp.status}: ${text.slice(0, 240)}`);
  err.code = resp.status === 401 || resp.status === 403 ? 'PROVIDER_AUTH_ERROR' : 'SES_ERROR';
  err.retryable = resp.status === 429 || resp.status >= 500;
  throw err;
}

async function sendMarketingEmail(config, msg) {
  const provider = config.activeProvider || 'smtp';
  if (provider === 'sendgrid') return sendViaSendGrid(config, msg);
  if (provider === 'ses') return sendViaSes(config, msg);

  return sendSmtpEmail(
    {
      smtpHost: config.smtpHost,
      smtpPort: config.smtpPort,
      smtpSecure: config.smtpSecure,
      smtpUser: config.smtpUser,
      smtpPass: config.smtpPass,
      senderEmail: msg.fromEmail || config.senderEmail,
      senderName: msg.fromName || config.senderName,
      replyToEmail: msg.replyTo || config.replyToEmail,
    },
    {
      to: msg.to,
      subject: msg.subject,
      html: msg.html,
      text: msg.text,
      replyTo: msg.replyTo || config.replyToEmail,
    }
  );
}

async function verifyMarketingProvider(config) {
  const provider = config.activeProvider || 'smtp';
  if (provider === 'sendgrid') {
    if (!config.sendgridApiKey) throw new Error('SendGrid API key is required');
    const resp = await fetch('https://api.sendgrid.com/v3/user/profile', {
      headers: { Authorization: `Bearer ${config.sendgridApiKey}` },
      signal: AbortSignal.timeout(10000),
    });
    if (!resp.ok) throw new Error(`SendGrid verification failed (HTTP ${resp.status})`);
    return { ok: true, message: 'SendGrid API key verified successfully' };
  }
  if (provider === 'ses') {
    if (!config.sesAccessKeyId || !config.sesSecretAccessKey) {
      throw new Error('Amazon SES Access Key ID and Secret Access Key are required');
    }
    const region = config.sesRegion || 'us-east-1';
    const host = `email.${region}.amazonaws.com`;
    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
    const dateStamp = amzDate.slice(0, 8);
    const payloadHash = sha256Hex('');
    const canonicalHeaders = `host:${host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`;
    const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';
    const canonicalRequest = ['GET', '/v2/email/account', '', canonicalHeaders, signedHeaders, payloadHash].join('\n');
    const credentialScope = `${dateStamp}/${region}/ses/aws4_request`;
    const stringToSign = ['AWS4-HMAC-SHA256', amzDate, credentialScope, sha256Hex(canonicalRequest)].join('\n');
    const kSigning = hmac(hmac(hmac(hmac(`AWS4${config.sesSecretAccessKey}`, dateStamp), region), 'ses'), 'aws4_request');
    const sig = crypto.createHmac('sha256', kSigning).update(stringToSign, 'utf8').digest('hex');
    const resp = await fetch(`https://${host}/v2/email/account`, {
      method: 'GET',
      headers: {
        Host: host,
        'X-Amz-Date': amzDate,
        'X-Amz-Content-Sha256': payloadHash,
        Authorization: `AWS4-HMAC-SHA256 Credential=${config.sesAccessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${sig}`,
      },
      signal: AbortSignal.timeout(10000),
    });
    if (!resp.ok) throw new Error(`Amazon SES verification failed (HTTP ${resp.status})`);
    return { ok: true, message: `Amazon SES (${region}) verified successfully` };
  }
  return verifySmtpConnection({
    smtpHost: config.smtpHost,
    smtpPort: config.smtpPort,
    smtpSecure: config.smtpSecure,
    smtpUser: config.smtpUser,
    smtpPass: config.smtpPass,
    senderEmail: config.senderEmail,
  });
}

module.exports = { sendMarketingEmail, verifyMarketingProvider };
