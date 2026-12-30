import { formatCurrency, formatDate } from './format';

/**
 * Converts simple email template HTML into clean multi-line readable text
 * while preserving paragraph breaks and bullet points.
 */
export function htmlToReadableLines(html = '') {
  return String(html || '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6])>/gi, '\n\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<\/li>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function plainLinesToHtml(text = '') {
  const clean = String(text || '').trim();
  if (!clean) return '';
  const escape = (s) =>
    s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return clean
    .split(/\n{2,}/)
    .map((block) => `<p>${escape(block).replace(/\n/g, '<br/>')}</p>`)
    .join('');
}

/**
 * Resolves CRM & Quotation/Proposal variables (both dot & underscore styles)
 * so the user immediately sees real Lead Name, Website, Quote #, Dates & Amounts.
 */
export function resolveDocumentVariables(template = '', { doc = null, company = null, salesperson = null } = {}) {
  if (!template) return '';
  const lead = doc?.leadId || {};
  const client = doc?.clientId || {};
  const website = doc?.websiteId || {};
  const owner = salesperson || doc?.ownerId || {};
  const currency = doc?.currency || 'INR';
  const docNum = doc?.quotationNumber || doc?.proposalNumber || '';
  const issueStr = formatDate(doc?.issueDate || doc?.createdAt);
  const validStr = doc?.expiryDate ? formatDate(doc.expiryDate) : '—';
  const totalStr = formatCurrency(doc?.grandTotal || 0, currency);
  const subStr = formatCurrency(doc?.subtotal || 0, currency);
  const taxStr = formatCurrency(doc?.taxTotal || 0, currency);
  const discStr = formatCurrency(doc?.discountTotal || 0, currency);
  const todayStr = formatDate(new Date());

  const map = {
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
    // Quotation variables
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
    // Proposal variables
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
    // Financial totals
    title: doc?.title || '',
    currency,
    subtotal: subStr,
    discount: discStr,
    tax: taxStr,
    tax_amount: taxStr,
    total_amount: totalStr,
    grand_total: totalStr,
  };

  return String(template).replace(/\{\{\s*([a-zA-Z0-9_.]+)\s*\}\}/g, (full, key) => {
    if (Object.prototype.hasOwnProperty.call(map, key)) {
      return map[key];
    }
    return full;
  });
}
