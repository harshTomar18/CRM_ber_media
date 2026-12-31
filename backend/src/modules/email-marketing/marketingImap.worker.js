const { ImapFlow } = require('imapflow');
const { simpleParser } = require('mailparser');
const MarketingProviderSetting = require('./models/marketingProviderSetting.model');
const EmailCampaignRecipient = require('./models/emailCampaignRecipient.model');
const EmailCampaignEvent = require('./models/emailCampaignEvent.model');
const Lead = require('../leads/lead.model');
const Activity = require('../leads/activity.model');
const { getDecryptedMarketingConfig, recalculateCampaignStats } = require('./marketingQueue.worker');
const { createNotification, notifyAdmins } = require('../../services/notification.service');
const { decryptSecret } = require('../../utils/encryption');

let imapBusy = false;

function deriveImapHostFromSmtp(smtpHost = '') {
  const h = String(smtpHost || '').trim().toLowerCase();
  if (!h) return '';
  if (h.includes('gmail.com')) return 'imap.gmail.com';
  if (h.includes('office365') || h.includes('outlook')) return 'outlook.office365.com';
  if (h.includes('zoho.')) return h.replace(/^smtp/, 'imap');
  if (h.startsWith('smtp.')) return h.replace(/^smtp\./, 'imap.');
  return '';
}

function cleanReplySnippet(text = '') {
  const raw = String(text || '').replace(/\r\n/g, '\n');
  const lines = raw.split('\n');
  const kept = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (/^On .+wrote:$/i.test(trimmed)) break;
    if (/^From:\s/i.test(trimmed) && kept.length > 0) break;
    if (/^>/.test(trimmed)) continue;
    if (trimmed) kept.push(trimmed);
    if (kept.join(' ').length >= 260) break;
  }
  return kept.join(' ').slice(0, 260);
}

function normalizeMsgId(id = '') {
  return String(id || '').trim().replace(/^<|>$/g, '').toLowerCase();
}

function isAutomatedBounceOrSystem(fromEmail = '', subject = '') {
  if (/^(mailer-daemon|postmaster|no-?reply)@/i.test(fromEmail)) return true;
  if (/delivery status notification|undelivered mail returned/i.test(subject)) return true;
  return false;
}

async function getDecryptedImapConfig() {
  const doc = await MarketingProviderSetting.findOne({ key: 'global' })
    .select('+imapPassEncrypted +smtpPassEncrypted')
    .lean();
  if (!doc) return null;

  const baseCfg = await getDecryptedMarketingConfig();
  const host = (doc.imapHost || '').trim() || deriveImapHostFromSmtp(baseCfg.smtpHost);
  const port = Number(doc.imapPort) || 993;
  const secure = port === 993 ? true : Boolean(doc.imapSecure);
  const user = (doc.imapUser || '').trim() || baseCfg.smtpUser || baseCfg.senderEmail || '';
  const pass = decryptSecret(doc.imapPassEncrypted || '') || baseCfg.smtpPass || '';

  return {
    imapEnabled: Boolean(doc.imapEnabled),
    host,
    port,
    secure,
    user,
    pass,
  };
}

function createImapClient(cfg) {
  return new ImapFlow({
    host: cfg.host,
    port: cfg.port,
    secure: cfg.secure,
    auth: { user: cfg.user, pass: cfg.pass },
    logger: false,
  });
}

async function testImapConnection() {
  const cfg = await getDecryptedImapConfig();
  if (!cfg || !cfg.host || !cfg.user || !cfg.pass) {
    const message = 'IMAP host, username, and password are required (or configure SMTP credentials first).';
    await MarketingProviderSetting.updateOne(
      { key: 'global' },
      { $set: { imapLastCheckedAt: new Date(), imapLastStatus: 'error', imapLastMessage: message } }
    );
    return { ok: false, message };
  }

  const client = createImapClient(cfg);
  try {
    await client.connect();
    const lock = await client.getMailboxLock('INBOX', { readOnly: true });
    let totalMessages = 0;
    try {
      totalMessages = client.mailbox?.exists || 0;
    } finally {
      lock.release();
    }
    await client.logout();
    const message = `IMAP connected to ${cfg.host}:${cfg.port} (${cfg.user}) — ${totalMessages} message(s) in INBOX`;
    await MarketingProviderSetting.updateOne(
      { key: 'global' },
      { $set: { imapLastCheckedAt: new Date(), imapLastStatus: 'ok', imapLastMessage: message.slice(0, 380) } }
    );
    return { ok: true, message };
  } catch (err) {
    const message = String(err?.responseText || err?.message || 'IMAP connection failed').slice(0, 380);
    await MarketingProviderSetting.updateOne(
      { key: 'global' },
      { $set: { imapLastCheckedAt: new Date(), imapLastStatus: 'error', imapLastMessage: message } }
    );
    return { ok: false, message };
  } finally {
    try { client.close(); } catch { /* ignore */ }
  }
}

async function syncImapReplies({ force = false, maxMessages = 150 } = {}) {
  if (imapBusy) return { skipped: true, reason: 'sync_in_progress' };
  const cfg = await getDecryptedImapConfig();
  if (!cfg) return { skipped: true, reason: 'no_settings' };
  if (!force && !cfg.imapEnabled) return { skipped: true, reason: 'disabled' };
  if (!cfg.host || !cfg.user || !cfg.pass) {
    const message = 'IMAP host, username, and password are required';
    if (force) {
      await MarketingProviderSetting.updateOne(
        { key: 'global' },
        { $set: { imapLastCheckedAt: new Date(), imapLastStatus: 'error', imapLastMessage: message } }
      );
    }
    return { ok: false, matched: 0, scanned: 0, message };
  }

  imapBusy = true;
  const client = createImapClient(cfg);
  let scanned = 0;
  let matched = 0;
  const affectedCampaignIds = new Set();

  try {
    await client.connect();
    const lock = await client.getMailboxLock('INBOX', { readOnly: true });
    try {
      const total = client.mailbox?.exists || 0;
      if (total > 0) {
        const selfEmail = String(cfg.user || '').toLowerCase();

        // Pre-fetch candidate recipients sent in last 30 days for fast matching
        const recentSentCutoff = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
        const candidates = await EmailCampaignRecipient.find({
          sentAt: { $gte: recentSentCutoff },
          status: { $in: ['accepted', 'delivered', 'opened', 'clicked', 'unsubscribed'] },
        })
          .select('_id campaignId email providerMessageId sentAt repliedAt replyMessageId')
          .sort({ sentAt: -1 })
          .lean();

        const byMsgId = new Map();
        const byEmail = new Map();
        for (const r of candidates) {
          const mid = normalizeMsgId(r.providerMessageId);
          if (mid) byMsgId.set(mid, r);
          if (r.email && !byEmail.has(r.email)) byEmail.set(r.email, r);
        }

        if (byMsgId.size > 0 || byEmail.size > 0) {
          // Use sequence range for the newest N messages (avoids IMAP SINCE timezone gaps & UID/seq confusion!)
          const startSeq = Math.max(1, total - (maxMessages - 1));
          const range = `${startSeq}:${total}`;
          const headersList = await client.fetchAll(range, {
            uid: true,
            envelope: true,
            headers: ['in-reply-to', 'references', 'message-id'],
          });

          // Phase 1: Match headers in memory (never download while fetch stream is open)
          const pendingMatches = [];
          for (const msg of headersList) {
            scanned += 1;
            const fromEmail = String(msg.envelope?.from?.[0]?.address || '').trim().toLowerCase();
            const replySubject = String(msg.envelope?.subject || '').slice(0, 230);
            if (!fromEmail || fromEmail === selfEmail) continue;
            if (isAutomatedBounceOrSystem(fromEmail, replySubject)) continue;

            const rawHeaderStr = msg.headers ? msg.headers.toString('utf8') : '';
            const msgId = normalizeMsgId(msg.envelope?.messageId || '');
            const inReplyTo = normalizeMsgId(msg.envelope?.inReplyTo || '');
            const refIds = [];
            if (inReplyTo) refIds.push(inReplyTo);
            const refMatches = rawHeaderStr.match(/<[^>]+>/g) || [];
            for (const m of refMatches) {
              const nm = normalizeMsgId(m);
              if (nm && nm !== msgId) refIds.push(nm);
            }

            // 1. Exact Message-ID / thread match (catches replies even from an alias / different Gmail!)
            let rec = null;
            for (const rid of refIds) {
              if (byMsgId.has(rid)) {
                rec = byMsgId.get(rid);
                break;
              }
            }
            // 2. Fallback: sender email matched to most recent sent campaign recipient
            if (!rec && byEmail.has(fromEmail)) {
              const candidate = byEmail.get(fromEmail);
              const msgDate = msg.envelope?.date ? new Date(msg.envelope.date) : new Date();
              if (!candidate.sentAt || msgDate >= new Date(candidate.sentAt.getTime() - 60000)) {
                rec = candidate;
              }
            }

            if (!rec) continue;
            if (rec.repliedAt && rec.replyMessageId && msgId && rec.replyMessageId === msgId) continue;

            pendingMatches.push({
              uid: msg.uid,
              msgId: msgId || `uid:${msg.uid}`,
              replyDate: msg.envelope?.date ? new Date(msg.envelope.date) : new Date(),
              replySubject,
              rec,
            });
          }

          // Phase 2: Download full body ONLY for matched replies (clean, no fetch deadlock)
          for (const item of pendingMatches) {
            const { uid, msgId, replyDate, replySubject, rec } = item;
            if (rec.repliedAt && (!msgId || rec.replyMessageId === msgId)) continue;

            let snippet = '';
            try {
              const dl = await client.download(uid, undefined, { uid: true });
              if (dl?.content) {
                const parsed = await simpleParser(dl.content);
                snippet = cleanReplySnippet(parsed.text || '');
              }
            } catch {
              snippet = '';
            }

            // Auto-link & log reply on existing CRM Lead timeline (if found)
            const matchedLead = await Lead.findOne({ email: rec.email })
              .select('_id websiteId assignedTo')
              .sort({ createdAt: -1 })
              .lean();

            await EmailCampaignRecipient.updateOne(
              { _id: rec._id },
              {
                $set: {
                  repliedAt: rec.repliedAt || replyDate,
                  replySubject,
                  replySnippet: snippet,
                  replyMessageId: msgId,
                  replySource: 'imap',
                  lastActivityAt: replyDate,
                  ...(matchedLead ? { crmLeadId: matchedLead._id } : {}),
                },
              }
            );

            if (matchedLead) {
              await Activity.create({
                leadId: matchedLead._id,
                websiteId: matchedLead.websiteId,
                type: 'email',
                title: `Email Campaign Reply: ${replySubject || 'Reply received'}`.slice(0, 195),
                content: snippet || 'Reply received in inbox via IMAP',
                metadata: { campaignId: String(rec.campaignId), recipientId: String(rec._id), source: 'imap' },
              }).catch(() => {});
              await Lead.updateOne({ _id: matchedLead._id }, { $set: { lastActivityAt: replyDate } }).catch(() => {});
            }

            await EmailCampaignEvent.create({
              eventKey: `imap_reply:${rec._id}:${msgId}`,
              campaignId: rec.campaignId,
              recipientId: rec._id,
              email: rec.email,
              type: 'replied',
              provider: 'imap',
              detail: snippet ? `${replySubject} — ${snippet}`.slice(0, 480) : replySubject || 'Reply received in inbox',
              occurredAt: replyDate,
            }).catch(() => {});

            // Push real-time notification via Socket.IO (zero polling!)
            const notifTitle = `Reply received from ${rec.email}`;
            const notifMsg = snippet ? snippet.slice(0, 140) : replySubject || 'Campaign reply received';
            const entityType = matchedLead ? 'lead' : 'campaign';
            const entityId = matchedLead ? matchedLead._id : rec.campaignId;
            await notifyAdmins({ type: 'email_reply', title: notifTitle, message: notifMsg, entityType, entityId }).catch(() => {});
            if (matchedLead?.assignedTo) {
              await createNotification({ userId: matchedLead.assignedTo, type: 'email_reply', title: notifTitle, message: notifMsg, entityType, entityId }).catch(() => {});
            }

            affectedCampaignIds.add(String(rec.campaignId));
            rec.repliedAt = replyDate;
            rec.replyMessageId = msgId;
            matched += 1;
          }
        }
      }
    } finally {
      lock.release();
    }

    await client.logout();

    for (const cid of affectedCampaignIds) {
      await recalculateCampaignStats(cid);
    }

    const message = `Scanned ${scanned} recent inbox message(s) — ${matched} new repl${matched === 1 ? 'y' : 'ies'} matched.`;
    await MarketingProviderSetting.updateOne(
      { key: 'global' },
      { $set: { imapLastCheckedAt: new Date(), imapLastStatus: 'ok', imapLastMessage: message } }
    );
    return { ok: true, scanned, matched, message };
  } catch (err) {
    const message = String(err?.responseText || err?.message || 'IMAP sync failed').slice(0, 380);
    await MarketingProviderSetting.updateOne(
      { key: 'global' },
      { $set: { imapLastCheckedAt: new Date(), imapLastStatus: 'error', imapLastMessage: message } }
    );
    return { ok: false, scanned, matched, message };
  } finally {
    imapBusy = false;
    try { client.close(); } catch { /* ignore */ }
  }
}

module.exports = {
  getDecryptedImapConfig,
  testImapConnection,
  syncImapReplies,
};
