const CommunicationProvider = require('./communicationProvider.model');
const { env } = require('../../config/env');
const { encryptSecret, decryptSecret } = require('../../utils/encryption');
const { verifySmtpConnection, sendSmtpEmail } = require('./providers/smtp.provider');

function hasEnvSmtp() {
  return Boolean(env.smtp?.host && (env.smtp?.fromEmail || env.smtp?.user));
}

function resolveEffectiveEmailFields(doc) {
  const dbHasHost = Boolean(doc.email?.smtpHost);
  const dbHasPass = Boolean(doc.email?.smtpPassEncrypted);
  const useEnvFallback = !dbHasHost && hasEnvSmtp();

  const smtpHost = dbHasHost ? doc.email.smtpHost : useEnvFallback ? env.smtp.host : '';
  const smtpPort = dbHasHost ? doc.email?.smtpPort || 587 : useEnvFallback ? env.smtp.port : 587;
  const smtpSecure = dbHasHost ? Boolean(doc.email?.smtpSecure) : useEnvFallback ? Boolean(env.smtp.secure) : false;
  const smtpUser = doc.email?.smtpUser || (useEnvFallback ? env.smtp.user : '');
  const senderEmail = doc.email?.senderEmail || (useEnvFallback ? env.smtp.fromEmail || env.smtp.user : '');
  const senderName = doc.email?.senderName || (useEnvFallback ? env.smtp.fromName : '');
  const hasSmtpPass = dbHasPass || (useEnvFallback && Boolean(env.smtp.pass));
  const enabled = Boolean(doc.email?.enabled) || useEnvFallback;

  return {
    enabled,
    provider: doc.email?.provider || 'smtp',
    smtpHost,
    smtpPort,
    smtpSecure,
    smtpUser,
    hasSmtpPass,
    senderEmail,
    senderName,
    replyToEmail: doc.email?.replyToEmail || '',
    source: dbHasHost ? 'database' : useEnvFallback ? 'env' : 'none',
    useEnvPass: !dbHasPass && (useEnvFallback || (doc.email?.smtpHost === env.smtp.host && doc.email?.smtpUser === env.smtp.user)),
    isConfigured: Boolean(smtpHost && senderEmail),
  };
}

async function getRawProviderDoc() {
  let doc = await CommunicationProvider.findOne({ key: 'global' })
    .select('+email.smtpPassEncrypted')
    .lean();
  if (!doc) {
    const created = await CommunicationProvider.create({ key: 'global' });
    doc = await CommunicationProvider.findById(created._id)
      .select('+email.smtpPassEncrypted')
      .lean();
  }
  return doc;
}

function toPublicProviderView(doc) {
  const eff = resolveEffectiveEmailFields(doc);
  return {
    email: {
      enabled: eff.enabled,
      provider: eff.provider,
      smtpHost: eff.smtpHost,
      smtpPort: eff.smtpPort,
      smtpSecure: eff.smtpSecure,
      smtpUser: eff.smtpUser,
      hasSmtpPass: eff.hasSmtpPass,
      senderEmail: eff.senderEmail,
      senderName: eff.senderName,
      replyToEmail: eff.replyToEmail,
      source: eff.source,
      isConfigured: eff.isConfigured,
      lastTestedAt: doc.email?.lastTestedAt || null,
      lastTestStatus: doc.email?.lastTestStatus || 'untested',
      lastTestMessage: doc.email?.lastTestMessage || '',
    },
    permissions: {
      allowManagerTeamTemplates: doc.permissions?.allowManagerTeamTemplates ?? true,
      allowManagerTestEmail: doc.permissions?.allowManagerTestEmail ?? true,
      allowManagerCustomMessage: doc.permissions?.allowManagerCustomMessage ?? true,
      allowSalespersonPersonalTemplates: doc.permissions?.allowSalespersonPersonalTemplates ?? true,
      allowSalespersonCustomEmail: doc.permissions?.allowSalespersonCustomEmail ?? true,
    },
    retry: {
      maxAttempts: doc.retry?.maxAttempts || 3,
      baseDelaySeconds: doc.retry?.baseDelaySeconds || 30,
    },
    updatedAt: doc.updatedAt || null,
  };
}

function toStatusSummary(doc) {
  const eff = resolveEffectiveEmailFields(doc);
  return {
    email: {
      enabled: eff.enabled,
      isConfigured: eff.isConfigured,
      senderEmail: eff.senderEmail,
      source: eff.source,
      lastTestStatus: doc.email?.lastTestStatus || 'untested',
    },
    permissions: {
      allowManagerTeamTemplates: doc.permissions?.allowManagerTeamTemplates ?? true,
      allowManagerTestEmail: doc.permissions?.allowManagerTestEmail ?? true,
      allowManagerCustomMessage: doc.permissions?.allowManagerCustomMessage ?? true,
      allowSalespersonPersonalTemplates: doc.permissions?.allowSalespersonPersonalTemplates ?? true,
      allowSalespersonCustomEmail: doc.permissions?.allowSalespersonCustomEmail ?? true,
    },
  };
}

async function getDecryptedEmailConfig() {
  const doc = await getRawProviderDoc();
  const eff = resolveEffectiveEmailFields(doc);
  const dbPass = decryptSecret(doc.email?.smtpPassEncrypted || '');
  return {
    enabled: eff.enabled,
    provider: eff.provider,
    smtpHost: eff.smtpHost,
    smtpPort: eff.smtpPort,
    smtpSecure: eff.smtpSecure,
    smtpUser: eff.smtpUser,
    smtpPass: dbPass || (eff.useEnvPass ? env.smtp.pass : ''),
    senderEmail: eff.senderEmail,
    senderName: eff.senderName,
    replyToEmail: eff.replyToEmail,
  };
}

async function getProviderSettings() {
  const doc = await getRawProviderDoc();
  return toPublicProviderView(doc);
}

async function getChannelStatus() {
  const doc = await getRawProviderDoc();
  return toStatusSummary(doc);
}

async function updateProviderSettings(payload, actor) {
  const doc = await CommunicationProvider.findOneAndUpdate(
    { key: 'global' },
    { $setOnInsert: { key: 'global' } },
    { returnDocument: 'after', upsert: true }
  );

  if (payload.email) {
    const e = payload.email;
    if (e.enabled !== undefined) doc.email.enabled = e.enabled;
    if (e.provider !== undefined) doc.email.provider = e.provider;
    if (e.smtpHost !== undefined) doc.email.smtpHost = e.smtpHost;
    if (e.smtpPort !== undefined) doc.email.smtpPort = Number(e.smtpPort) || 587;
    if (e.smtpSecure !== undefined) doc.email.smtpSecure = e.smtpSecure;
    if (e.smtpUser !== undefined) doc.email.smtpUser = e.smtpUser;
    if (typeof e.smtpPass === 'string' && e.smtpPass.length > 0) {
      doc.email.smtpPassEncrypted = encryptSecret(e.smtpPass);
    }
    if (e.clearSmtpPass) doc.email.smtpPassEncrypted = '';
    if (e.senderEmail !== undefined) doc.email.senderEmail = e.senderEmail;
    if (e.senderName !== undefined) doc.email.senderName = e.senderName;
    if (e.replyToEmail !== undefined) doc.email.replyToEmail = e.replyToEmail;
  }

  if (payload.permissions) {
    doc.permissions = { ...doc.permissions.toObject(), ...payload.permissions };
  }

  if (payload.retry) {
    doc.retry = { ...doc.retry.toObject(), ...payload.retry };
  }

  doc.updatedBy = actor?._id || null;
  await doc.save();
  const refreshed = await getRawProviderDoc();
  return toPublicProviderView(refreshed);
}

async function testEmailProvider({ testTo = '' } = {}) {
  const config = await getDecryptedEmailConfig();
  try {
    await verifySmtpConnection(config);
    let message = 'SMTP connection verified successfully';
    if (testTo) {
      const info = await sendSmtpEmail(config, {
        to: testTo,
        subject: 'Sales CRM — SMTP Test Email',
        html: '<p>Your SMTP email provider is connected and working.</p>',
        text: 'Your SMTP email provider is connected and working.',
      });
      message = `Connection verified and test email accepted (${info.providerMessageId || 'OK'})`;
    }
    await CommunicationProvider.updateOne(
      { key: 'global' },
      {
        $set: {
          'email.lastTestedAt': new Date(),
          'email.lastTestStatus': 'ok',
          'email.lastTestMessage': message,
        },
      }
    );
    return { ok: true, message };
  } catch (err) {
    const safeMsg = err?.publicMessage || err?.message || 'SMTP connection test failed';
    await CommunicationProvider.updateOne(
      { key: 'global' },
      {
        $set: {
          'email.lastTestedAt': new Date(),
          'email.lastTestStatus': 'error',
          'email.lastTestMessage': safeMsg.slice(0, 300),
        },
      }
    );
    return { ok: false, message: safeMsg };
  }
}

module.exports = {
  getRawProviderDoc,
  getProviderSettings,
  getChannelStatus,
  getDecryptedEmailConfig,
  updateProviderSettings,
  testEmailProvider,
};
