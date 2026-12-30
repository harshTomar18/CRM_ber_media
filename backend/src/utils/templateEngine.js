/**
 * Non-technical dynamic variable catalog, safe value resolver, and safe HTML serializer.
 * Guarantees NO `undefined`, `null`, or unresolved `{{placeholder}}` leaks into outgoing messages.
 */

const VARIABLE_CATALOG = Object.freeze([
  { key: 'lead.name', label: 'Lead Name', group: 'Lead' },
  { key: 'lead.email', label: 'Lead Email', group: 'Lead' },
  { key: 'lead.phone', label: 'Lead Phone', group: 'Lead' },
  { key: 'lead.company', label: 'Lead Company', group: 'Lead' },
  { key: 'lead.source', label: 'Lead Source', group: 'Lead' },
  { key: 'lead.stage', label: 'Lead Stage', group: 'Lead' },
  { key: 'lead.website', label: 'Lead Website', group: 'Lead' },
  { key: 'salesperson.name', label: 'Salesperson Name', group: 'Salesperson' },
  { key: 'salesperson.email', label: 'Salesperson Email', group: 'Salesperson' },
  { key: 'salesperson.phone', label: 'Salesperson Phone', group: 'Salesperson' },
  { key: 'website.name', label: 'Website Name', group: 'Website' },
  { key: 'website.domain', label: 'Website Domain', group: 'Website' },
  { key: 'company.name', label: 'Company Name', group: 'Company' },
  { key: 'company.email', label: 'Company Email', group: 'Company' },
  { key: 'company.phone', label: 'Company Phone', group: 'Company' },
  { key: 'other.currentDate', label: 'Current Date', group: 'Other' },
  { key: 'other.appointmentDate', label: 'Appointment Date', group: 'Other' },
  { key: 'other.followUpDate', label: 'Follow-up Date', group: 'Other' },
]);

const EMAIL_CATEGORIES = Object.freeze([
  'Initial Response',
  'Lead Follow-up',
  'Meeting Confirmation',
  'Meeting Reminder',
  'Proposal',
  'Quotation',
  'Invoice',
  'Payment Reminder',
  'Payment Confirmation',
  'Welcome',
  'Onboarding',
  'Custom',
]);

function formatDateFriendly(val) {
  if (!val) return '';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

function buildVariableContext({ lead = null, salesperson = null, website = null, company = null, followUp = null, appointmentDate = null } = {}) {
  return {
    'lead.name': lead?.name || '',
    'lead.email': lead?.email || '',
    'lead.phone': lead?.phone || '',
    'lead.company': lead?.metadata?.company || lead?.company || '',
    'lead.source': lead?.source || '',
    'lead.stage': lead?.stageId?.name || lead?.stageSlug || '',
    'lead.website': website?.name || lead?.websiteId?.name || '',
    'salesperson.name': salesperson?.name || lead?.assignedTo?.name || '',
    'salesperson.email': salesperson?.email || lead?.assignedTo?.email || '',
    'salesperson.phone': salesperson?.phone || lead?.assignedTo?.phone || '',
    'website.name': website?.name || lead?.websiteId?.name || '',
    'website.domain': website?.domain || lead?.websiteId?.domain || '',
    'company.name': company?.companyName || company?.name || '',
    'company.email': company?.companyEmail || company?.email || '',
    'company.phone': company?.companyPhone || company?.phone || '',
    'other.currentDate': formatDateFriendly(new Date()),
    'other.appointmentDate': formatDateFriendly(appointmentDate),
    'other.followUpDate': formatDateFriendly(followUp?.dueAt),
  };
}

function renderVariables(template, context = {}, { fallback = '' } = {}) {
  if (template === null || template === undefined) return '';
  return String(template).replace(/\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g, (_match, key) => {
    const val = context[key];
    if (val === undefined || val === null || String(val).trim() === '') {
      return fallback;
    }
    return String(val);
  });
}

function extractVariables(text = '') {
  const found = new Set();
  const str = String(text || '');
  let match;
  const rx = /\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g;
  while ((match = rx.exec(str)) !== null) {
    found.add(match[1]);
  }
  return Array.from(found);
}

function escapeHtml(value = '') {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Sanitize structured WYSIWYG HTML strictly to basic safe formatting tags only:
 * b, strong, i, em, u, br, p, div, ul, ol, li.
 * Strips all attributes, scripts, styles, iframes, event handlers, and unknown tags.
 */
function sanitizeEmailHtml(rawHtml = '') {
  if (!rawHtml) return '';
  // Remove script/style blocks entirely
  let clean = String(rawHtml)
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<iframe[\s\S]*?<\/iframe>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '');

  const ALLOWED = new Set(['b', 'strong', 'i', 'em', 'u', 'br', 'p', 'div', 'ul', 'ol', 'li']);
  clean = clean.replace(/<\/?([a-zA-Z0-9]+)(\s[^>]*)?\/?>/g, (full, tagName) => {
    const lower = tagName.toLowerCase();
    if (!ALLOWED.has(lower)) return '';
    if (lower === 'br') return '<br />';
    const isClosing = full.startsWith('</');
    return isClosing ? `</${lower}>` : `<${lower}>`;
  });

  return clean.trim();
}

function htmlToPlainText(html = '') {
  return String(html || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|li)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function renderEmailDocument({ subject = '', bodyHtml = '', bodyText = '', context = {} }) {
  const safeHtmlSource = bodyHtml ? sanitizeEmailHtml(bodyHtml) : escapeHtml(bodyText).replace(/\n/g, '<br />');
  const renderedSubject = renderVariables(subject, context).replace(/\s{2,}/g, ' ').trim();

  // Escape resolved variable values inside HTML context so lead data cannot inject markup
  const htmlContext = {};
  for (const [k, v] of Object.entries(context)) {
    htmlContext[k] = escapeHtml(v);
  }
  const renderedHtml = renderVariables(safeHtmlSource, htmlContext).trim();
  const renderedText = renderVariables(bodyText || htmlToPlainText(safeHtmlSource), context).trim();

  return { subject: renderedSubject, html: renderedHtml, text: renderedText };
}

function formatMoneyFriendly(value, currency = 'INR') {
  const num = Number(value) || 0;
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency: String(currency || 'INR').toUpperCase(),
      maximumFractionDigits: num % 1 === 0 ? 0 : 2,
    }).format(num);
  } catch {
    return `${currency} ${num.toLocaleString('en-US')}`;
  }
}

/**
 * Builds both dot-style (`lead.name`) and underscore-style (`quotation_number`, `total_amount`)
 * variables for Proposal and Quotation emails so direct API calls also resolve everything cleanly.
 */
function buildDocumentVariableContext({ doc = null, company = null, salesperson = null, extra = null } = {}) {
  const lead = doc?.leadId || {};
  const client = doc?.clientId || {};
  const website = doc?.websiteId || {};
  const owner = salesperson || doc?.ownerId || {};
  const currency = doc?.currency || 'INR';
  const docNum = doc?.quotationNumber || doc?.proposalNumber || '';
  const issueStr = formatDateFriendly(doc?.issueDate || doc?.createdAt);
  const validStr = doc?.expiryDate ? formatDateFriendly(doc.expiryDate) : '—';
  const totalStr = formatMoneyFriendly(doc?.grandTotal || 0, currency);
  const subStr = formatMoneyFriendly(doc?.subtotal || 0, currency);
  const taxStr = formatMoneyFriendly(doc?.taxTotal || 0, currency);
  const discStr = formatMoneyFriendly(doc?.discountTotal || 0, currency);
  const todayStr = formatDateFriendly(new Date());

  return {
    'lead.name': lead.name || client.name || '',
    lead_name: lead.name || client.name || '',
    client_name: client.name || lead.name || '',
    'lead.email': lead.email || client.email || '',
    lead_email: lead.email || client.email || '',
    client_email: client.email || lead.email || '',
    'lead.phone': lead.phone || client.phone || '',
    lead_phone: lead.phone || client.phone || '',
    'lead.company': client.companyName || lead.metadata?.company || '',
    'lead.website': website.name || '',
    'website.name': website.name || company?.companyName || '',
    website_name: website.name || company?.companyName || '',
    'website.domain': website.domain || company?.companyWebsite || '',
    website_domain: website.domain || company?.companyWebsite || '',
    'salesperson.name': owner.name || '',
    salesperson_name: owner.name || '',
    'salesperson.email': owner.email || '',
    salesperson_email: owner.email || '',
    'salesperson.phone': owner.phone || '',
    'company.name': company?.companyName || website.name || '',
    company_name: company?.companyName || website.name || '',
    'company.email': company?.companyEmail || '',
    company_email: company?.companyEmail || '',
    'company.phone': company?.companyPhone || '',
    company_phone: company?.companyPhone || '',
    'other.currentDate': todayStr,
    current_date: todayStr,
    quotation_number: docNum,
    'quotation.number': docNum,
    quotation_date: issueStr,
    'quotation.date': issueStr,
    quotation_valid_until: validStr,
    quotation_expiry_date: validStr,
    'quotation.validUntil': validStr,
    quotation_amount: totalStr,
    'quotation.amount': totalStr,
    quotation_total: totalStr,
    'quotation.total': totalStr,
    quotation_subtotal: subStr,
    quotation_tax: taxStr,
    quotation_discount: discStr,
    quotation_title: doc?.title || '',
    proposal_number: docNum,
    'proposal.number': docNum,
    proposal_date: issueStr,
    'proposal.date': issueStr,
    proposal_valid_until: validStr,
    expiry_date: validStr,
    proposal_amount: totalStr,
    'proposal.amount': totalStr,
    proposal_total: totalStr,
    'proposal.total': totalStr,
    proposal_subtotal: subStr,
    proposal_tax: taxStr,
    proposal_discount: discStr,
    proposal_title: doc?.title || '',
    title: doc?.title || '',
    currency,
    subtotal: subStr,
    discount: discStr,
    tax: taxStr,
    tax_amount: taxStr,
    total_amount: totalStr,
    grand_total: totalStr,
    ...(extra && typeof extra === 'object' ? extra : {}),
  };
}

module.exports = {
  VARIABLE_CATALOG,
  EMAIL_CATEGORIES,
  buildVariableContext,
  buildDocumentVariableContext,
  renderVariables,
  extractVariables,
  escapeHtml,
  sanitizeEmailHtml,
  htmlToPlainText,
  renderEmailDocument,
};
