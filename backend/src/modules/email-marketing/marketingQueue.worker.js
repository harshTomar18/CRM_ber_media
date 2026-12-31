const crypto = require('crypto');
const mongoose = require('mongoose');
const EmailCampaign = require('./models/emailCampaign.model');
const EmailCampaignRecipient = require('./models/emailCampaignRecipient.model');
const EmailCampaignEvent = require('./models/emailCampaignEvent.model');
const EmailSuppression = require('./models/emailSuppression.model');
const EmailConsent = require('./models/emailConsent.model');
const MarketingProviderSetting = require('./models/marketingProviderSetting.model');
const MarketingSenderProfile = require('./models/marketingSenderProfile.model');
const { getDecryptedEmailConfig } = require('../communication-providers/communicationProvider.service');
const { notifyAdmins } = require('../../services/notification.service');
const { env } = require('../../config/env');
const { decryptSecret } = require('../../utils/encryption');
const { sha256 } = require('../../utils/crypto');
const { sendMarketingEmail } = require('./marketingProvider.adapter');
const {
  personalizeContent,
  injectTracking,
  ensureUnsubscribeLink,
} = require('./marketingTemplateCompiler');

let workerBusy = false;

async function getDecryptedMarketingConfig() {
  let doc = await MarketingProviderSetting.findOne({ key: 'global' })
    .select('+sendgridApiKeyEncrypted +sendgridWebhookSecretEncrypted +sesAccessKeyIdEncrypted +sesSecretAccessKeyEncrypted +sesWebhookSecretEncrypted +smtpPassEncrypted')
    .lean();

  if (!doc) {
    const created = await MarketingProviderSetting.create({ key: 'global' });
    doc = await MarketingProviderSetting.findById(created._id)
      .select('+sendgridApiKeyEncrypted +sendgridWebhookSecretEncrypted +sesAccessKeyIdEncrypted +sesSecretAccessKeyEncrypted +sesWebhookSecretEncrypted +smtpPassEncrypted')
      .lean();
  }

  let smtpHost = doc.smtpHost || '';
  let smtpPort = doc.smtpPort || 587;
  let smtpSecure = Boolean(doc.smtpSecure);
  let smtpUser = doc.smtpUser || '';
  let smtpPass = decryptSecret(doc.smtpPassEncrypted || '');
  let senderEmail = doc.senderEmail || '';
  let senderName = doc.senderName || '';
  let replyToEmail = doc.replyToEmail || '';

  // Fall back to existing CRM SMTP settings only when dedicated marketing SMTP host is empty
  if (doc.activeProvider === 'smtp' && !smtpHost) {
    const crmSmtp = await getDecryptedEmailConfig();
    smtpHost = crmSmtp.smtpHost || '';
    smtpPort = crmSmtp.smtpPort || 587;
    smtpSecure = Boolean(crmSmtp.smtpSecure);
    smtpUser = crmSmtp.smtpUser || '';
    smtpPass = crmSmtp.smtpPass || '';
    senderEmail = senderEmail || crmSmtp.senderEmail || '';
    senderName = senderName || crmSmtp.senderName || '';
    replyToEmail = replyToEmail || crmSmtp.replyToEmail || '';
  }

  const publicBaseUrl = (doc.publicBaseUrl || env.clientOrigins?.[0] || '').replace(/\/+$/, '');

  return {
    ...doc,
    smtpHost,
    smtpPort,
    smtpSecure,
    smtpUser,
    smtpPass,
    senderEmail,
    senderName,
    replyToEmail,
    sendgridApiKey: decryptSecret(doc.sendgridApiKeyEncrypted || ''),
    sendgridWebhookSecret: decryptSecret(doc.sendgridWebhookSecretEncrypted || ''),
    sesAccessKeyId: decryptSecret(doc.sesAccessKeyIdEncrypted || ''),
    sesSecretAccessKey: decryptSecret(doc.sesSecretAccessKeyEncrypted || ''),
    sesWebhookSecret: decryptSecret(doc.sesWebhookSecretEncrypted || ''),
    publicBaseUrl,
  };
}

async function resolveConfigForCampaign(campaign, baseConfig) {
  const profileId = campaign?.senderProfileId?._id || campaign?.senderProfileId || null;
  if (!profileId) return baseConfig;

  const profile = await MarketingSenderProfile.findOne({ _id: profileId, isActive: true })
    .select('+smtpPassEncrypted')
    .lean();
  if (!profile) return baseConfig;

  return {
    ...baseConfig,
    activeProvider: 'smtp',
    smtpHost: profile.smtpHost,
    smtpPort: profile.smtpPort || 465,
    smtpSecure: Boolean(profile.smtpSecure),
    smtpUser: profile.smtpUser || profile.senderEmail,
    smtpPass: decryptSecret(profile.smtpPassEncrypted || ''),
    senderEmail: profile.senderEmail,
    senderName: profile.senderName || baseConfig.senderName,
    replyToEmail: profile.replyToEmail || baseConfig.replyToEmail,
  };
}

async function recalculateCampaignStats(campaignId) {
  const cid = mongoose.Types.ObjectId.isValid(String(campaignId))
    ? new mongoose.Types.ObjectId(String(campaignId))
    : campaignId;
  const agg = await EmailCampaignRecipient.aggregate([
    { $match: { campaignId: cid } },
    {
      $group: {
        _id: null,
        totalRecipients: { $sum: 1 },
        queued: { $sum: { $cond: [{ $in: ['$status', ['queued', 'processing']] }, 1, 0] } },
        sent: {
          $sum: {
            $cond: [
              { $in: ['$status', ['accepted', 'delivered', 'opened', 'clicked', 'bounced', 'complained', 'unsubscribed']] },
              1,
              0,
            ],
          },
        },
        accepted: { $sum: { $cond: [{ $eq: ['$status', 'accepted'] }, 1, 0] } },
        delivered: {
          $sum: {
            $cond: [{ $ne: ['$deliveredAt', null] }, 1, 0],
          },
        },
        opened: { $sum: { $cond: [{ $gt: ['$openCount', 0] }, 1, 0] } },
        clicked: { $sum: { $cond: [{ $gt: ['$clickCount', 0] }, 1, 0] } },
        bounced: { $sum: { $cond: [{ $eq: ['$status', 'bounced'] }, 1, 0] } },
        complained: { $sum: { $cond: [{ $eq: ['$status', 'complained'] }, 1, 0] } },
        failed: { $sum: { $cond: [{ $eq: ['$status', 'failed'] }, 1, 0] } },
        unsubscribed: { $sum: { $cond: [{ $eq: ['$status', 'unsubscribed'] }, 1, 0] } },
        replied: { $sum: { $cond: [{ $ne: ['$repliedAt', null] }, 1, 0] } },
        converted: { $sum: { $cond: [{ $ne: ['$convertedAt', null] }, 1, 0] } },
        conversionRevenue: { $sum: { $ifNull: ['$conversionValue', 0] } },
      },
    },
  ]);

  const row = agg[0] || {
    totalRecipients: 0,
    queued: 0,
    sent: 0,
    accepted: 0,
    delivered: 0,
    opened: 0,
    clicked: 0,
    bounced: 0,
    complained: 0,
    failed: 0,
    unsubscribed: 0,
    replied: 0,
    converted: 0,
    conversionRevenue: 0,
  };

  await EmailCampaign.updateOne(
    { _id: cid },
    {
      $set: {
        'stats.queued': row.queued,
        'stats.sent': row.sent,
        'stats.accepted': row.accepted,
        'stats.delivered': row.delivered,
        'stats.opened': row.opened,
        'stats.clicked': row.clicked,
        'stats.bounced': row.bounced,
        'stats.complained': row.complained,
        'stats.failed': row.failed,
        'stats.unsubscribed': row.unsubscribed,
        'stats.replied': row.replied,
        'stats.converted': row.converted,
        'stats.conversionRevenue': row.conversionRevenue,
      },
    }
  );
  return row;
}

async function activateDueScheduledCampaigns() {
  const now = new Date();
  const due = await EmailCampaign.find({
    status: 'scheduled',
    isDeleted: false,
    scheduledAt: { $lte: now },
  }).select('_id').lean();

  for (const c of due) {
    await EmailCampaign.updateOne(
      { _id: c._id, status: 'scheduled' },
      { $set: { status: 'sending', startedAt: new Date() } }
    );
  }
}

async function recoverStaleLocks() {
  const staleBefore = new Date(Date.now() - 5 * 60 * 1000);
  await EmailCampaignRecipient.updateMany(
    { status: 'processing', lockedAt: { $lt: staleBefore } },
    { $set: { status: 'queued', lockedAt: null } }
  );
}

async function checkAndIncrementDailyQuota(config) {
  const today = new Date().toISOString().slice(0, 10);
  if (config.sentTodayDate !== today) {
    await MarketingProviderSetting.updateOne(
      { key: 'global' },
      { $set: { sentTodayDate: today, sentTodayCount: 1 } }
    );
    return true;
  }
  if ((config.sentTodayCount || 0) >= (config.dailyQuota || 10000)) {
    return false;
  }
  const updated = await MarketingProviderSetting.findOneAndUpdate(
    { key: 'global', sentTodayDate: today, sentTodayCount: { $lt: config.dailyQuota || 10000 } },
    { $inc: { sentTodayCount: 1 } },
    { returnDocument: 'after' }
  ).lean();
  return Boolean(updated);
}

async function processMarketingQueueBatch() {
  if (workerBusy) return { skipped: true };
  workerBusy = true;

  try {
    await activateDueScheduledCampaigns();
    await recoverStaleLocks();

    const activeCampaigns = await EmailCampaign.find({
      status: 'sending',
      isDeleted: false,
    }).lean();

    if (!activeCampaigns.length) return { processed: 0 };

    const config = await getDecryptedMarketingConfig();
    const batchLimit = Math.min(config.batchSize || 25, config.ratePerMinute || 60);
    let processed = 0;

    for (const campaign of activeCampaigns) {
      if (processed >= batchLimit) break;

      const campaignConfig = await resolveConfigForCampaign(campaign, config);
      const remainingSlots = batchLimit - processed;
      for (let i = 0; i < remainingSlots; i += 1) {
        // Re-check campaign is still sending (supports immediate pause/cancel!)
        const stillActive = await EmailCampaign.exists({ _id: campaign._id, status: 'sending', isDeleted: false });
        if (!stillActive) break;

        // Atomic claim prevents duplicate sends across workers
        const recipient = await EmailCampaignRecipient.findOneAndUpdate(
          {
            campaignId: campaign._id,
            status: 'queued',
            nextAttemptAt: { $lte: new Date() },
          },
          {
            $set: { status: 'processing', lockedAt: new Date() },
            $inc: { attempts: 1 },
          },
          { sort: { createdAt: 1 }, returnDocument: 'after' }
        );

        if (!recipient) break;

        // Safety re-check against suppression & opt-out right before sending
        const [suppressed, consent] = await Promise.all([
          EmailSuppression.findOne({ email: recipient.email }).select('reason').lean(),
          config.requireExplicitConsent
            ? EmailConsent.findOne({ email: recipient.email }).select('status').lean()
            : Promise.resolve({ status: 'opted_in' }),
        ]);

        if (suppressed) {
          recipient.status = 'skipped';
          recipient.skipReason = `Suppressed (${suppressed.reason})`;
          recipient.lockedAt = null;
          await recipient.save();
          continue;
        }
        if (config.requireExplicitConsent && consent?.status === 'opted_out') {
          recipient.status = 'skipped';
          recipient.skipReason = 'Unsubscribed';
          recipient.lockedAt = null;
          await recipient.save();
          continue;
        }

        const withinQuota = await checkAndIncrementDailyQuota(config);
        if (!withinQuota) {
          recipient.status = 'queued';
          recipient.lockedAt = null;
          recipient.nextAttemptAt = new Date(Date.now() + 60 * 60 * 1000);
          await recipient.save();
          break;
        }

        // Fresh unpredictable token for unsubscribe & tracking links
        const rawToken = crypto.randomBytes(24).toString('base64url');
        recipient.unsubscribeTokenHash = sha256(rawToken);
        recipient.unsubscribeTokenPrefix = rawToken.slice(0, 8);

        const baseUrl = config.publicBaseUrl || '';
        const unsubscribeUrl = baseUrl
          ? `${baseUrl}/api/v1/email-marketing/unsubscribe/${rawToken}`
          : '';
        const openPixelUrl = baseUrl
          ? `${baseUrl}/api/v1/email-marketing/track/open/${rawToken}`
          : '';
        const clickBaseUrl = baseUrl
          ? `${baseUrl}/api/v1/email-marketing/track/click/${rawToken}`
          : '';

        const subject = personalizeContent(campaign.subject, recipient, { escapeValues: false });
        let html = personalizeContent(campaign.compiledHtml, recipient, {
          unsubscribeUrl,
          escapeValues: true,
        });
        html = ensureUnsubscribeLink(html, unsubscribeUrl);
        const utmCampaign = String(campaign.name || campaign._id)
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-|-$/g, '')
          .slice(0, 60) || String(campaign._id);
        html = injectTracking(html, {
          trackOpens: config.trackOpens !== false,
          trackClicks: config.trackClicks !== false,
          openPixelUrl,
          clickBaseUrl,
          utmParams: config.autoAppendUtm !== false
            ? { utm_source: 'email_campaign', utm_medium: 'email', utm_campaign: utmCampaign }
            : null,
        });
        const text = personalizeContent(campaign.compiledText, recipient, {
          unsubscribeUrl,
          escapeValues: false,
        });

        try {
          const result = await sendMarketingEmail(campaignConfig, {
            to: recipient.email,
            toName: recipient.fullName || recipient.firstName || '',
            fromEmail: campaign.senderEmail || campaignConfig.senderEmail,
            fromName: campaign.senderName || campaignConfig.senderName,
            replyTo: campaign.replyToEmail || campaignConfig.replyToEmail,
            subject,
            html,
            text,
            unsubscribeUrl,
            meta: { campaignId: String(campaign._id), recipientId: String(recipient._id) },
          });

          recipient.status = 'accepted';
          recipient.provider = result.provider || campaignConfig.activeProvider;
          recipient.providerMessageId = result.providerMessageId || null;
          recipient.sentAt = new Date();
          recipient.lastActivityAt = new Date();
          recipient.failureReason = '';
          recipient.lockedAt = null;
          await recipient.save();

          await EmailCampaignEvent.create({
            eventKey: `accepted:${recipient._id}:${recipient.attempts}`,
            campaignId: campaign._id,
            recipientId: recipient._id,
            email: recipient.email,
            type: 'accepted',
            provider: recipient.provider,
            detail: result.summary || 'Accepted by email provider',
          }).catch(() => {});

          processed += 1;
        } catch (err) {
          const maxAttempts = recipient.maxAttempts || config.maxRetries || 3;
          recipient.failureReason = String(err.message || 'Send failed').slice(0, 480);
          recipient.lockedAt = null;
          recipient.lastActivityAt = new Date();

          if (err.retryable && recipient.attempts < maxAttempts) {
            const delaySec = (config.baseRetryDelaySeconds || 60) * Math.pow(2, Math.max(0, recipient.attempts - 1));
            recipient.status = 'queued';
            recipient.nextAttemptAt = new Date(Date.now() + delaySec * 1000);
          } else {
            recipient.status = 'failed';
            await EmailCampaignEvent.create({
              eventKey: `failed:${recipient._id}:${recipient.attempts}`,
              campaignId: campaign._id,
              recipientId: recipient._id,
              email: recipient.email,
              type: 'failed',
              provider: config.activeProvider,
              detail: recipient.failureReason,
            }).catch(() => {});
          }
          await recipient.save();
          processed += 1;
        }
      }

      await recalculateCampaignStats(campaign._id);

      // Mark completed if no queued/processing recipients remain
      const remaining = await EmailCampaignRecipient.countDocuments({
        campaignId: campaign._id,
        status: { $in: ['queued', 'processing'] },
      });
      if (remaining === 0) {
        const finalStats = await recalculateCampaignStats(campaign._id);
        const upd = await EmailCampaign.updateOne(
          { _id: campaign._id, status: 'sending' },
          { $set: { status: 'completed', completedAt: new Date() } }
        );
        if (upd.modifiedCount === 1) {
          const sentCount = finalStats?.sent || 0;
          const failedCount = finalStats?.failed || 0;
          const allFailed = sentCount === 0 && failedCount > 0;
          await notifyAdmins({
            type: 'system',
            title: allFailed ? `Campaign failed: ${campaign.name}` : `Campaign completed: ${campaign.name}`,
            message: `${sentCount} sent, ${failedCount} failed out of ${finalStats?.totalRecipients || 0} recipient(s).`,
            entityType: 'campaign',
            entityId: campaign._id,
          }).catch(() => {});
        }
      }
    }

    return { processed };
  } finally {
    workerBusy = false;
  }
}

module.exports = {
  getDecryptedMarketingConfig,
  resolveConfigForCampaign,
  recalculateCampaignStats,
  processMarketingQueueBatch,
  activateDueScheduledCampaigns,
};
