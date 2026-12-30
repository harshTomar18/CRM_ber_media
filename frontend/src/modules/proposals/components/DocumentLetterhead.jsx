import React from 'react';
import { Globe, Phone, Mail, Plus, Trash2, ArrowUp, ArrowDown } from 'lucide-react';
import { formatCurrency, formatDate } from '../../../utils/format';

function htmlToEditableText(raw = '') {
  return String(raw || '')
    .replace(/<\/li>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function escapeHtml(str = '') {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

export function editableTextToHtml(text = '') {
  const lines = String(text || '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return '';
  const hasBullets = lines.every((l) => l.startsWith('• ') || l.startsWith('- '));
  if (hasBullets) {
    return `<ul>${lines.map((l) => `<li>${escapeHtml(l.replace(/^[•-]\s+/, ''))}</li>`).join('')}</ul>`;
  }
  const out = [];
  let bullets = [];
  const flushBullets = () => {
    if (bullets.length > 0) {
      out.push(`<ul>${bullets.map((b) => `<li>${escapeHtml(b)}</li>`).join('')}</ul>`);
      bullets = [];
    }
  };
  for (const line of lines) {
    if (line.startsWith('• ') || line.startsWith('- ')) {
      bullets.push(line.replace(/^[•-]\s+/, ''));
    } else {
      flushBullets();
      out.push(`<p>${escapeHtml(line)}</p>`);
    }
  }
  flushBullets();
  return out.join('');
}

const INLINE_INPUT_CLS =
  'w-full rounded border border-indigo-300 bg-indigo-50/40 px-2 py-1 text-xs sm:text-[13px] text-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white transition-colors';

const FOOTER_INPUT_CLS =
  'w-full rounded border border-sky-300/60 bg-white/10 px-2 py-1 text-xs text-white placeholder-slate-300 focus:outline-none focus:ring-1 focus:ring-sky-300 focus:bg-white/20';

/**
 * Branded BER-style letterhead preview & full-template inline editor for Proposals and Quotations.
 * Renders dynamic DB values inside the navy (#1D2B53) & teal (#1484B0) wave template.
 * STRICT SECURITY: Never displays internalNotes.
 */
export function DocumentLetterhead({
  docType = 'PROPOSAL',
  doc,
  company = null,
  versionNumber = null,
  editable = false,
  canEditCompany = false,
  onChange = null,
  onCompanyChange = null,
  children = null,
}) {
  if (!doc) return null;

  const isQuotation = String(docType).toUpperCase().includes('QUOT');
  const number = doc.proposalNumber || doc.quotationNumber || 'DRAFT';
  const ver = versionNumber || doc.currentVersion || doc.versionNumber || 1;
  const currency = doc.currency || 'USD';
  const b = doc.branding || {};

  const defaultPreparedFor = doc.clientId?.companyName || doc.websiteId?.name || doc.clientId?.name || doc.leadId?.name || 'Client';
  const defaultContactPerson = doc.leadId?.name || doc.clientId?.name || 'Client';
  const defaultContactMeta = [doc.leadId?.phone || doc.clientId?.phone, doc.leadId?.email || doc.clientId?.email]
    .filter(Boolean)
    .join(' / ');
  const defaultBusiness = doc.websiteId?.name || defaultPreparedFor;
  const defaultSubtitle = isQuotation ? 'COMMERCIAL QUOTATION' : 'COMMERCIAL PROPOSAL';
  const defaultAcceptance =
    'By signing below, both parties accept the stated scope, fee, payment schedule, timeline assumptions and terms.';

  const clientCompany = (b.preparedFor && b.preparedFor.trim()) || defaultPreparedFor;
  const contactPerson = (b.contactPerson && b.contactPerson.trim()) || defaultContactPerson;
  const contactMeta = (b.contactInfo && b.contactInfo.trim()) || defaultContactMeta;
  const businessLabel = (b.businessName && b.businessName.trim()) || defaultBusiness;
  const subtitleLabel = (b.subtitle && b.subtitle.trim()) || defaultSubtitle;
  const acceptanceText = (b.acceptanceText && b.acceptanceText.trim()) || defaultAcceptance;

  const patch = (updates) => {
    if (editable && onChange) onChange({ ...doc, ...updates });
  };

  const patchBranding = (updates) => {
    patch({ branding: { ...b, ...updates } });
  };

  const patchCompany = (updates) => {
    if (editable && canEditCompany && onCompanyChange) {
      onCompanyChange({ ...(company || {}), ...updates });
    }
  };

  const updateItem = (idx, field, val) => {
    const items = [...(doc.lineItems || [])];
    const next = { ...items[idx], [field]: val };
    const qty = Number(next.quantity) || 0;
    const price = Number(next.unitPrice) || 0;
    const taxRate = Number(next.taxRate) || 0;
    const base = qty * price;
    next.lineTotal = doc.taxMode === 'inclusive' ? base : base + (base * taxRate) / 100;
    items[idx] = next;
    patch({ lineItems: items });
  };

  const addItemRow = () => {
    const items = [
      ...(doc.lineItems || []),
      {
        name: '',
        description: '',
        quantity: 1,
        unit: 'project',
        unitPrice: 0,
        discountType: 'none',
        discountValue: 0,
        taxRate: 0,
        lineTotal: 0,
      },
    ];
    patch({ lineItems: items });
  };

  const removeItemRow = (idx) => {
    patch({ lineItems: (doc.lineItems || []).filter((_, i) => i !== idx) });
  };

  const updateSection = (key, field, value) => {
    const sections = (doc.sections || []).map((s) => (s.key === key ? { ...s, [field]: value } : s));
    patch({ sections });
  };

  const moveSection = (idxInRest, delta) => {
    const sorted = [...(doc.sections || [])].sort((a, z) => (a.order || 0) - (z.order || 0));
    const offset = overviewSection && !doc.introduction ? 1 : 0;
    const from = idxInRest + offset;
    const to = from + delta;
    if (to < offset || to >= sorted.length) return;
    const [moved] = sorted.splice(from, 1);
    sorted.splice(to, 0, moved);
    patch({ sections: sorted.map((s, i) => ({ ...s, order: i })) });
  };

  const addSectionRow = () => {
    const sections = [
      ...(doc.sections || []),
      {
        key: `sec_${Math.random().toString(36).slice(2, 10)}`,
        type: 'custom',
        title: 'New Section',
        content: '',
        order: (doc.sections || []).length,
      },
    ];
    patch({ sections });
  };

  const removeSectionRow = (key) => {
    patch({ sections: (doc.sections || []).filter((s) => s.key !== key) });
  };

  // Compute live display totals while editing inline (authoritative calc happens on backend save)
  const items = doc.lineItems || [];
  const liveSubtotal = editable
    ? items.reduce((sum, it) => sum + (Number(it.quantity) || 0) * (Number(it.unitPrice) || 0), 0)
    : Number(doc.subtotal || 0);
  const liveDocDiscount = editable
    ? doc.documentDiscountType === 'percentage'
      ? (liveSubtotal * (Number(doc.documentDiscountValue) || 0)) / 100
      : doc.documentDiscountType === 'fixed'
      ? Math.min(liveSubtotal, Number(doc.documentDiscountValue) || 0)
      : 0
    : Number(doc.discountTotal || 0);
  const liveTaxTotal = editable
    ? items.reduce((sum, it) => {
        const base = (Number(it.quantity) || 0) * (Number(it.unitPrice) || 0);
        const rate = Number(it.taxRate) || 0;
        if (doc.taxMode === 'inclusive') return sum + (base - base / (1 + rate / 100));
        return sum + (base * rate) / 100;
      }, 0)
    : Number(doc.taxTotal || 0);
  const liveAdditional = Number(doc.additionalCharges || 0);
  const liveGrandTotal = editable
    ? Math.max(0, (doc.taxMode === 'inclusive' ? liveSubtotal : liveSubtotal + liveTaxTotal) - liveDocDiscount + liveAdditional)
    : Number(doc.grandTotal || 0);

  let validityLabel = '—';
  if (doc.expiryDate) {
    const issueBase = doc.issueDate || doc.createdAt;
    const issueMs = issueBase ? new Date(issueBase).getTime() : NaN;
    const expMs = new Date(doc.expiryDate).getTime();
    const days = !Number.isNaN(issueMs) && !Number.isNaN(expMs) ? Math.max(0, Math.round((expMs - issueMs) / 86400000)) : 0;
    validityLabel = days > 0 ? `${formatDate(doc.expiryDate)} (${days} calendar days)` : formatDate(doc.expiryDate);
  }

  const issueInputValue = doc.issueDate ? String(doc.issueDate).slice(0, 10) : '';
  const expiryInputValue = doc.expiryDate ? String(doc.expiryDate).slice(0, 10) : '';

  const sortedSections = Array.isArray(doc.sections)
    ? [...doc.sections].filter((s) => s.type !== 'pricing').sort((a, z) => (a.order || 0) - (z.order || 0))
    : [];

  let overviewSection = null;
  const restSections = [...sortedSections];
  if (!doc.introduction && restSections.length > 0 && /overview|intro/i.test(restSections[0].title || restSections[0].type || '')) {
    overviewSection = restSections.shift();
  }

  const bankFieldDefs = [
    { key: 'bankBeneficiaryName', label: 'Beneficiary Name', fallback: company?.companyName || '' },
    { key: 'bankName', label: 'Bank Name', fallback: '' },
    { key: 'bankAccountNumber', label: 'Account Number', fallback: '' },
    { key: 'bankAccountType', label: 'Account Type', fallback: '' },
    { key: 'bankIfscCode', label: 'IFSC Code', fallback: '' },
    { key: 'bankSwiftCode', label: 'SWIFT Code', fallback: '' },
    { key: 'billingEmail', label: 'Billing Email', fallback: company?.companyEmail || '' },
    { key: 'gstin', label: 'GSTIN', fallback: '' },
  ];

  const visibleBankRows = bankFieldDefs
    .map((f) => ({ ...f, value: company?.[f.key] ?? f.fallback }))
    .filter((f) => Boolean(f.value && String(f.value).trim()));

  const showBankSection =
    (editable && canEditCompany) ||
    (visibleBankRows.length >= 2 && Boolean(company?.bankAccountNumber || company?.bankName));

  const showOverview = Boolean(doc.introduction || overviewSection || editable);
  const showPaymentTerms = Boolean(doc.paymentTerms || editable);
  const showTerms = Boolean(doc.termsAndConditions || editable);
  const showNotes = Boolean(doc.additionalNotes || editable);

  // Precompute deterministic section numbers (pure render, zero mutation after render)
  const nums = {};
  let cursor = 1;
  if (showOverview) { nums.overview = cursor; cursor += 1; }
  nums.quotation = cursor; cursor += 1;
  nums.sections = restSections.map(() => { const n = cursor; cursor += 1; return n; });
  if (showPaymentTerms) { nums.paymentTerms = cursor; cursor += 1; }
  if (showTerms) { nums.terms = cursor; cursor += 1; }
  if (showNotes) { nums.notes = cursor; cursor += 1; }
  if (showBankSection) { nums.bank = cursor; cursor += 1; }
  nums.acceptance = cursor;

  const contactStrip = [company?.companyWebsite, company?.companyPhone, company?.companyEmail].filter(Boolean).join('  |  ');

  const detailRows = [
    {
      key: 'date',
      label: 'Date',
      node: editable ? (
        <input type="date" className={INLINE_INPUT_CLS} value={issueInputValue} onChange={(e) => patch({ issueDate: e.target.value || undefined })} />
      ) : (
        formatDate(doc.issueDate || doc.createdAt)
      ),
    },
    { key: 'no', label: 'Proposal / Quote No.', node: `${number} (v${ver})` },
    {
      key: 'for',
      label: 'Prepared For',
      node: editable ? (
        <input
          type="text"
          className={INLINE_INPUT_CLS}
          value={b.preparedFor ?? defaultPreparedFor}
          onChange={(e) => patchBranding({ preparedFor: e.target.value })}
          placeholder="Client / Company Name"
        />
      ) : (
        clientCompany
      ),
    },
    {
      key: 'person',
      label: 'Contact Person',
      node: editable ? (
        <input
          type="text"
          className={INLINE_INPUT_CLS}
          value={b.contactPerson ?? defaultContactPerson}
          onChange={(e) => patchBranding({ contactPerson: e.target.value })}
          placeholder="Contact Person Name"
        />
      ) : (
        contactPerson
      ),
    },
    {
      key: 'contact',
      label: 'Phone / Email',
      node: editable ? (
        <input
          type="text"
          className={INLINE_INPUT_CLS}
          value={b.contactInfo ?? defaultContactMeta}
          onChange={(e) => patchBranding({ contactInfo: e.target.value })}
          placeholder="Phone / Email"
        />
      ) : (
        contactMeta || '—'
      ),
    },
    {
      key: 'site',
      label: 'Business / Website',
      node: editable ? (
        <input
          type="text"
          className={INLINE_INPUT_CLS}
          value={b.businessName ?? defaultBusiness}
          onChange={(e) => patchBranding({ businessName: e.target.value })}
          placeholder="Business / Brand / Website"
        />
      ) : (
        businessLabel
      ),
    },
    {
      key: 'category',
      label: 'Category / Scope',
      node: editable ? (
        <input
          type="text"
          className={INLINE_INPUT_CLS}
          value={doc.category || ''}
          onChange={(e) => patch({ category: e.target.value })}
          placeholder="e.g. Web Development, SEO, Branding"
        />
      ) : (
        doc.category || 'General'
      ),
    },
    {
      key: 'fee',
      label: isQuotation ? 'Quotation Amount' : 'Project Fee',
      node: editable ? (
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-[#1D2B53]">{formatCurrency(liveGrandTotal, currency)}</span>
          <select
            className={`${INLINE_INPUT_CLS} w-28`}
            value={currency}
            onChange={(e) => patch({ currency: e.target.value })}
          >
            <option value="INR">INR (₹)</option>
            <option value="USD">USD ($)</option>
          </select>
          <select
            className={`${INLINE_INPUT_CLS} w-32`}
            value={doc.taxMode || 'exclusive'}
            onChange={(e) => patch({ taxMode: e.target.value })}
          >
            <option value="exclusive">Tax Exclusive</option>
            <option value="inclusive">Tax Inclusive</option>
          </select>
        </div>
      ) : (
        `${formatCurrency(liveGrandTotal, currency)} (${doc.taxMode === 'inclusive' ? 'tax inclusive' : 'plus applicable taxes'})`
      ),
    },
    {
      key: 'validity',
      label: 'Proposal Validity',
      node: editable ? (
        <input type="date" className={INLINE_INPUT_CLS} value={expiryInputValue} onChange={(e) => patch({ expiryDate: e.target.value || null })} />
      ) : (
        validityLabel
      ),
    },
  ];

  return (
    <div className={`keep-paper bg-white rounded-2xl border shadow-xl overflow-hidden ${editable ? 'border-indigo-400 ring-2 ring-indigo-200' : 'border-white/60'}`}>
      {/* TOP LETTERHEAD WAVE HEADER */}
      <div className="relative bg-white overflow-hidden">
        <svg viewBox="0 0 800 112" preserveAspectRatio="none" className="absolute top-0 right-0 w-full h-24 sm:h-28 pointer-events-none" aria-hidden="true">
          <path d="M 280 0 L 800 0 L 800 100 C 690 106, 490 70, 280 0 Z" fill="#1484B0" />
          <path d="M 298 0 L 800 0 L 800 86 C 682 104, 465 62, 298 0 Z" fill="#1D2B53" />
        </svg>

        <div className="relative z-10 px-6 sm:px-10 pt-4 pb-3 flex items-center justify-between">
          <img
            src="/brand/ber-logo.png"
            alt={company?.companyName || 'Company Logo'}
            className="h-14 sm:h-16 w-auto object-contain"
            onError={(e) => {
              e.currentTarget.style.display = 'none';
            }}
          />
        </div>
        <div className="relative z-10 mx-6 sm:mx-10 border-b-[1.5px] border-[#1484B0]" />
      </div>

      {/* DOCUMENT BODY */}
      <div className="px-6 sm:px-10 py-6 sm:py-8 space-y-6 text-slate-800">
        {/* Title & Subtitle */}
        <div className="text-center space-y-1.5">
          {editable ? (
            <>
              <input
                type="text"
                value={doc.title || ''}
                onChange={(e) => patch({ title: e.target.value })}
                className="w-full text-center text-lg sm:text-xl font-bold uppercase tracking-wide text-[#1D2B53] rounded border border-indigo-300 bg-indigo-50/40 px-3 py-1.5 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white"
                placeholder="Proposal Title"
              />
              <input
                type="text"
                value={b.subtitle ?? defaultSubtitle}
                onChange={(e) => patchBranding({ subtitle: e.target.value })}
                className="w-full max-w-sm mx-auto block text-center text-xs sm:text-sm font-bold uppercase tracking-wider text-[#1484B0] rounded border border-indigo-200 bg-indigo-50/30 px-2 py-1 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white"
                placeholder="COMMERCIAL PROPOSAL"
              />
            </>
          ) : (
            <>
              <h2 className="text-lg sm:text-xl font-bold uppercase tracking-wide text-[#1D2B53]">{doc.title || docType}</h2>
              <p className="text-xs sm:text-sm font-bold uppercase tracking-wider text-[#1484B0]">{subtitleLabel}</p>
            </>
          )}
        </div>

        {/* Proposal Details Table */}
        <div className="overflow-x-auto border border-slate-400">
          <table className="min-w-full text-xs sm:text-[13px] border-collapse">
            <thead>
              <tr className="bg-[#1D2B53] text-white">
                <th className="px-3 py-2 text-left font-semibold w-2/5 sm:w-1/3 border-r border-slate-500">
                  {isQuotation ? 'Quotation Details' : 'Proposal Details'}
                </th>
                <th className="px-3 py-2 text-left font-semibold">Information</th>
              </tr>
            </thead>
            <tbody>
              {detailRows.map((row, i) => (
                <tr key={row.key} className={i % 2 === 1 ? 'bg-slate-50' : 'bg-white'}>
                  <td className="px-3 py-2 font-medium text-slate-900 border-t border-r border-slate-300 align-middle">{row.label}</td>
                  <td className="px-3 py-1.5 text-slate-700 border-t border-slate-300 break-words align-middle">{row.node}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* 1. Project Overview */}
        {showOverview && (
          <section className="space-y-1.5">
            <h3 className="text-sm font-bold text-[#1D2B53]">
              {nums.overview}. {overviewSection?.title?.replace(/^\d+\.\s*/, '') || 'Project Overview'}
            </h3>
            {editable ? (
              overviewSection && !doc.introduction ? (
                <textarea
                  rows={3}
                  className={INLINE_INPUT_CLS}
                  value={overviewSection.editText ?? htmlToEditableText(overviewSection.content)}
                  onChange={(e) => updateSection(overviewSection.key, 'editText', e.target.value)}
                  placeholder="Write project overview..."
                />
              ) : (
                <textarea
                  rows={3}
                  className={INLINE_INPUT_CLS}
                  value={doc.introduction || ''}
                  onChange={(e) => patch({ introduction: e.target.value })}
                  placeholder="Write project overview..."
                />
              )
            ) : doc.introduction ? (
              <div
                className="text-xs sm:text-[13px] leading-relaxed text-slate-700 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5"
                dangerouslySetInnerHTML={{ __html: doc.introduction }}
              />
            ) : (
              <div
                className="text-xs sm:text-[13px] leading-relaxed text-slate-700 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5"
                dangerouslySetInnerHTML={{ __html: overviewSection.content }}
              />
            )}
          </section>
        )}

        {/* 2. Commercial Quotation Table */}
        <section className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-[#1D2B53]">{nums.quotation}. Commercial Quotation</h3>
            {editable && (
              <button
                type="button"
                onClick={addItemRow}
                className="inline-flex items-center gap-1 rounded-md border border-indigo-300 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" /> Add Row
              </button>
            )}
          </div>
          <div className="overflow-x-auto border border-slate-400">
            <table className="min-w-full text-xs sm:text-[13px] border-collapse">
              <thead>
                <tr className="bg-[#1D2B53] text-white">
                  <th className="px-3 py-2 text-left font-semibold w-10 border-r border-slate-500">Sl.</th>
                  <th className="px-3 py-2 text-left font-semibold border-r border-slate-500">Particulars / Scope</th>
                  <th className="px-3 py-2 text-right font-semibold w-32 sm:w-44">Amount</th>
                  {editable && <th className="px-2 py-2 w-10" />}
                </tr>
              </thead>
              <tbody>
                {items.map((item, idx) => (
                  <tr key={idx} className={idx % 2 === 1 ? 'bg-slate-50' : 'bg-white'}>
                    <td className="px-3 py-2.5 align-top border-t border-r border-slate-300">{idx + 1}</td>
                    <td className="px-3 py-2.5 align-top border-t border-r border-slate-300">
                      {editable ? (
                        <div className="space-y-1.5">
                          <input
                            type="text"
                            className={`${INLINE_INPUT_CLS} font-semibold`}
                            value={item.name || ''}
                            onChange={(e) => updateItem(idx, 'name', e.target.value)}
                            placeholder="Item / service name"
                          />
                          <textarea
                            rows={2}
                            className={INLINE_INPUT_CLS}
                            value={item.description || ''}
                            onChange={(e) => updateItem(idx, 'description', e.target.value)}
                            placeholder="Scope bullets (one per line)"
                          />
                          <div className="grid grid-cols-3 gap-1.5 pt-0.5">
                            <div>
                              <label className="text-[10px] font-medium text-slate-500">Qty</label>
                              <input type="number" min="0.01" step="any" className={INLINE_INPUT_CLS} value={item.quantity} onChange={(e) => updateItem(idx, 'quantity', e.target.value)} />
                            </div>
                            <div>
                              <label className="text-[10px] font-medium text-slate-500">Unit</label>
                              <input type="text" className={INLINE_INPUT_CLS} value={item.unit || ''} onChange={(e) => updateItem(idx, 'unit', e.target.value)} />
                            </div>
                            <div>
                              <label className="text-[10px] font-medium text-slate-500">Tax %</label>
                              <input type="number" min="0" max="100" step="any" className={INLINE_INPUT_CLS} value={item.taxRate ?? 0} onChange={(e) => updateItem(idx, 'taxRate', e.target.value)} />
                            </div>
                          </div>
                        </div>
                      ) : (
                        <>
                          <p className="font-semibold text-slate-900">{item.name}</p>
                          <p className="text-[11px] text-slate-500 mt-0.5">
                            Qty: {item.quantity} {item.unit || 'unit'} &times; {formatCurrency(item.unitPrice, currency)}
                          </p>
                          {item.description && <p className="text-xs text-slate-600 mt-1 whitespace-pre-line">{item.description}</p>}
                        </>
                      )}
                    </td>
                    <td className="px-3 py-2.5 align-top text-right font-semibold text-slate-900 border-t border-slate-300 whitespace-nowrap">
                      {editable ? (
                        <div className="space-y-1">
                          <label className="block text-[10px] font-medium text-slate-500 text-left">Unit Price ({currency})</label>
                          <input type="number" min="0" step="any" className={`${INLINE_INPUT_CLS} text-right`} value={item.unitPrice} onChange={(e) => updateItem(idx, 'unitPrice', e.target.value)} />
                          <p className="text-[11px] text-indigo-700 font-bold">{formatCurrency(item.lineTotal, currency)}</p>
                        </div>
                      ) : (
                        formatCurrency(item.lineTotal, currency)
                      )}
                    </td>
                    {editable && (
                      <td className="px-2 py-2.5 align-top text-center border-t border-l border-slate-300">
                        <button type="button" onClick={() => removeItemRow(idx)} className="p-1 text-slate-400 hover:text-red-600 cursor-pointer" title="Remove row">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
                <tr className="bg-white">
                  <td className="border-t border-r border-slate-300" />
                  <td className="px-3 py-1.5 text-slate-700 border-t border-r border-slate-300">Subtotal</td>
                  <td className="px-3 py-1.5 text-right text-slate-900 border-t border-slate-300 whitespace-nowrap">{formatCurrency(liveSubtotal, currency)}</td>
                  {editable && <td className="border-t border-l border-slate-300" />}
                </tr>
                {(liveDocDiscount > 0 || editable) && (
                  <tr className="bg-white">
                    <td className="border-t border-r border-slate-300" />
                    <td className="px-3 py-1.5 text-emerald-700 border-t border-r border-slate-300">
                      {editable ? (
                        <div className="flex items-center gap-2">
                          <span>Discount</span>
                          <select
                            className={`${INLINE_INPUT_CLS} w-28`}
                            value={doc.documentDiscountType || 'none'}
                            onChange={(e) => patch({ documentDiscountType: e.target.value })}
                          >
                            <option value="none">None</option>
                            <option value="fixed">Fixed</option>
                            <option value="percentage">Percent (%)</option>
                          </select>
                        </div>
                      ) : (
                        'Discounts'
                      )}
                    </td>
                    <td className="px-3 py-1.5 text-right text-emerald-700 border-t border-slate-300 whitespace-nowrap">
                      {editable && doc.documentDiscountType !== 'none' ? (
                        <input
                          type="number"
                          min="0"
                          step="any"
                          className={`${INLINE_INPUT_CLS} text-right`}
                          value={doc.documentDiscountValue ?? 0}
                          onChange={(e) => patch({ documentDiscountValue: Number(e.target.value) || 0 })}
                        />
                      ) : (
                        `- ${formatCurrency(liveDocDiscount, currency)}`
                      )}
                    </td>
                    {editable && <td className="border-t border-l border-slate-300" />}
                  </tr>
                )}
                {(liveAdditional > 0 || editable) && (
                  <tr className="bg-white">
                    <td className="border-t border-r border-slate-300" />
                    <td className="px-3 py-1.5 text-slate-700 border-t border-r border-slate-300">Additional Charges</td>
                    <td className="px-3 py-1.5 text-right text-slate-900 border-t border-slate-300 whitespace-nowrap">
                      {editable ? (
                        <input type="number" min="0" step="any" className={`${INLINE_INPUT_CLS} text-right`} value={doc.additionalCharges ?? 0} onChange={(e) => patch({ additionalCharges: Number(e.target.value) || 0 })} />
                      ) : (
                        formatCurrency(liveAdditional, currency)
                      )}
                    </td>
                    {editable && <td className="border-t border-l border-slate-300" />}
                  </tr>
                )}
                <tr className="bg-white">
                  <td className="border-t border-r border-slate-300" />
                  <td className="px-3 py-1.5 text-slate-700 border-t border-r border-slate-300">
                    Applicable Tax / GST ({doc.taxMode === 'inclusive' ? 'included' : 'exclusive'})
                  </td>
                  <td className="px-3 py-1.5 text-right text-slate-900 border-t border-slate-300 whitespace-nowrap">{formatCurrency(liveTaxTotal, currency)}</td>
                  {editable && <td className="border-t border-l border-slate-300" />}
                </tr>
                <tr className="bg-indigo-50/70 font-bold text-[#1D2B53]">
                  <td className="border-t border-r border-slate-300" />
                  <td className="px-3 py-2 border-t border-r border-slate-300">
                    {isQuotation ? 'TOTAL QUOTATION AMOUNT' : 'TOTAL DEVELOPMENT / PROJECT FEE'}
                  </td>
                  <td className="px-3 py-2 text-right border-t border-slate-300 whitespace-nowrap">{formatCurrency(liveGrandTotal, currency)}</td>
                  {editable && <td className="border-t border-l border-slate-300" />}
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        {/* Remaining Dynamic Sections */}
        {restSections.map((s, idx) => (
          <section key={s.key} className="space-y-1.5">
            {editable ? (
              <div className="space-y-1.5 rounded-lg border border-indigo-200 bg-indigo-50/20 p-3">
                <div className="flex items-center gap-2">
                  <span className="text-sm font-bold text-[#1D2B53] shrink-0">{nums.sections[idx]}.</span>
                  <input type="text" className={`${INLINE_INPUT_CLS} font-bold text-[#1D2B53]`} value={s.title || ''} onChange={(e) => updateSection(s.key, 'title', e.target.value)} placeholder="Section heading" />
                  <button type="button" onClick={() => moveSection(idx, -1)} disabled={idx === 0} className="p-1 text-slate-400 hover:text-indigo-600 disabled:opacity-30 cursor-pointer" title="Move up">
                    <ArrowUp className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" onClick={() => moveSection(idx, 1)} disabled={idx === restSections.length - 1} className="p-1 text-slate-400 hover:text-indigo-600 disabled:opacity-30 cursor-pointer" title="Move down">
                    <ArrowDown className="w-3.5 h-3.5" />
                  </button>
                  <button type="button" onClick={() => removeSectionRow(s.key)} className="p-1 text-slate-400 hover:text-red-600 cursor-pointer shrink-0" title="Remove section">
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <textarea rows={3} className={INLINE_INPUT_CLS} value={s.editText ?? htmlToEditableText(s.content)} onChange={(e) => updateSection(s.key, 'editText', e.target.value)} placeholder="Section content (start lines with '- ' for bullets)" />
              </div>
            ) : (
              <>
                <h3 className="text-sm font-bold text-[#1D2B53]">
                  {nums.sections[idx]}. {String(s.title || 'Section').replace(/^\d+\.\s*/, '')}
                </h3>
                <div
                  className="text-xs sm:text-[13px] leading-relaxed text-slate-700 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_table]:w-full [&_table]:border-collapse [&_th]:bg-[#1D2B53] [&_th]:text-white [&_th]:px-2 [&_th]:py-1.5 [&_td]:border [&_td]:border-slate-300 [&_td]:px-2 [&_td]:py-1.5"
                  dangerouslySetInnerHTML={{ __html: s.content }}
                />
              </>
            )}
          </section>
        ))}

        {editable && (
          <button
            type="button"
            onClick={addSectionRow}
            className="inline-flex items-center gap-1 rounded-md border border-dashed border-indigo-400 bg-indigo-50/40 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100/70 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" /> Add Section
          </button>
        )}

        {showPaymentTerms && (
          <section className="space-y-1.5">
            <h3 className="text-sm font-bold text-[#1D2B53]">{nums.paymentTerms}. Commercial and Payment Terms</h3>
            {editable ? (
              <textarea rows={3} className={INLINE_INPUT_CLS} value={doc.paymentTerms || ''} onChange={(e) => patch({ paymentTerms: e.target.value })} placeholder="Payment milestones and terms..." />
            ) : (
              <p className="text-xs sm:text-[13px] text-slate-700 whitespace-pre-wrap leading-relaxed">{doc.paymentTerms}</p>
            )}
          </section>
        )}

        {showTerms && (
          <section className="space-y-1.5">
            <h3 className="text-sm font-bold text-[#1D2B53]">{nums.terms}. Terms &amp; Conditions</h3>
            {editable ? (
              <textarea rows={3} className={INLINE_INPUT_CLS} value={doc.termsAndConditions || ''} onChange={(e) => patch({ termsAndConditions: e.target.value })} placeholder="Terms and conditions..." />
            ) : (
              <p className="text-xs sm:text-[13px] text-slate-700 whitespace-pre-wrap leading-relaxed">{doc.termsAndConditions}</p>
            )}
          </section>
        )}

        {showNotes && (
          <section className="space-y-1.5">
            <h3 className="text-sm font-bold text-[#1D2B53]">{nums.notes}. Additional Notes</h3>
            {editable ? (
              <textarea rows={2} className={INLINE_INPUT_CLS} value={doc.additionalNotes || ''} onChange={(e) => patch({ additionalNotes: e.target.value })} placeholder="Optional client-facing notes..." />
            ) : (
              <p className="text-xs sm:text-[13px] text-slate-700 whitespace-pre-wrap leading-relaxed">{doc.additionalNotes}</p>
            )}
          </section>
        )}

        {/* Bank Details for Payment */}
        {showBankSection && (
          <section className="space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h3 className="text-sm font-bold text-[#1D2B53]">{nums.bank}. Bank Details for Payment</h3>
              {editable && canEditCompany && (
                <span className="text-[11px] font-medium text-amber-700 bg-amber-50 border border-amber-200 rounded px-2 py-0.5">
                  Admin: updates letterhead globally
                </span>
              )}
            </div>
            <div className="overflow-x-auto border border-slate-400">
              <table className="min-w-full text-xs sm:text-[13px] border-collapse">
                <thead>
                  <tr className="bg-[#1D2B53] text-white">
                    <th className="px-3 py-2 text-left font-semibold w-2/5 sm:w-1/3 border-r border-slate-500">Particular</th>
                    <th className="px-3 py-2 text-left font-semibold">Details</th>
                  </tr>
                </thead>
                <tbody>
                  {(editable && canEditCompany ? bankFieldDefs : visibleBankRows).map((f, i) => (
                    <tr key={f.key} className={i % 2 === 1 ? 'bg-slate-50' : 'bg-white'}>
                      <td className="px-3 py-1.5 font-medium text-slate-900 border-t border-r border-slate-300 align-middle">{f.label}</td>
                      <td className="px-3 py-1.5 text-slate-700 border-t border-slate-300 align-middle">
                        {editable && canEditCompany ? (
                          <input
                            type="text"
                            className={INLINE_INPUT_CLS}
                            value={company?.[f.key] ?? f.fallback ?? ''}
                            onChange={(e) => patchCompany({ [f.key]: e.target.value })}
                          />
                        ) : (
                          f.value
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}

        {/* Acceptance & Authorization */}
        <section className="space-y-4 pt-2">
          <div className="space-y-1.5">
            <h3 className="text-sm font-bold text-[#1D2B53]">{nums.acceptance}. Acceptance &amp; Authorization</h3>
            {editable ? (
              <textarea
                rows={2}
                className={INLINE_INPUT_CLS}
                value={b.acceptanceText ?? defaultAcceptance}
                onChange={(e) => patchBranding({ acceptanceText: e.target.value })}
              />
            ) : (
              <p className="text-xs sm:text-[13px] text-slate-700">{acceptanceText}</p>
            )}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 text-xs sm:text-[13px] pt-2">
            <div className="space-y-1.5">
              {editable && canEditCompany ? (
                <>
                  <input type="text" className={`${INLINE_INPUT_CLS} font-bold text-[#1D2B53]`} value={company?.companyName || ''} onChange={(e) => patchCompany({ companyName: e.target.value })} placeholder="Company Name" />
                  <input type="text" className={INLINE_INPUT_CLS} value={company?.signatoryName || ''} onChange={(e) => patchCompany({ signatoryName: e.target.value })} placeholder="Authorized Signatory Name" />
                  <input type="text" className={INLINE_INPUT_CLS} value={company?.signatoryDesignation || ''} onChange={(e) => patchCompany({ signatoryDesignation: e.target.value })} placeholder="Signatory Designation" />
                </>
              ) : (
                <>
                  <p className="font-bold text-[#1D2B53]">For {company?.companyName || 'Company'}</p>
                  <p>Authorized Signatory: <span className="font-bold">{company?.signatoryName || '________________'}</span></p>
                  <p>Name / Designation: {company?.signatoryDesignation || '________________'}</p>
                </>
              )}
              <p>Date: {formatDate(doc.issueDate || doc.createdAt)}</p>
            </div>
            <div className="space-y-1">
              <p className="font-bold text-[#1D2B53]">For {clientCompany}</p>
              <p>Authorized Signatory: ________________________</p>
              <p>Name / Designation: ________________________</p>
              <p>Date: __________________</p>
            </div>
          </div>
        </section>

        {children}

        {contactStrip && <p className="text-center text-xs font-bold text-[#1484B0] pt-4">{contactStrip}</p>}
      </div>

      {/* BOTTOM LETTERHEAD WAVE FOOTER */}
      <div className="relative bg-white pt-10 overflow-hidden">
        <svg viewBox="0 0 800 130" preserveAspectRatio="none" className="absolute inset-0 w-full h-full pointer-events-none" aria-hidden="true">
          <path d="M 0 38 C 115 -10, 230 16, 360 44 L 360 130 L 0 130 Z" fill="#1484B0" />
          <path d="M 0 58 C 180 -6, 470 40, 800 78 L 800 130 L 0 130 Z" fill="#1D2B53" />
        </svg>

        <div className="relative z-10 px-6 sm:px-10 pt-8 pb-6 grid grid-cols-1 sm:grid-cols-2 gap-4 text-white text-xs">
          <div className="space-y-2">
            <div className="flex items-center gap-2.5">
              <span className="w-5 h-5 rounded-full bg-[#1484B0] inline-flex items-center justify-center shrink-0">
                <Globe className="w-3 h-3 text-white" />
              </span>
              {editable && canEditCompany ? (
                <input type="text" className={FOOTER_INPUT_CLS} value={company?.companyWebsite || ''} onChange={(e) => patchCompany({ companyWebsite: e.target.value })} placeholder="www.yourcompany.com" />
              ) : (
                <span>{company?.companyWebsite || '—'}</span>
              )}
            </div>
            <div className="flex items-center gap-2.5">
              <span className="w-5 h-5 rounded-full bg-[#1484B0] inline-flex items-center justify-center shrink-0">
                <Phone className="w-3 h-3 text-white" />
              </span>
              {editable && canEditCompany ? (
                <input type="text" className={FOOTER_INPUT_CLS} value={company?.companyPhone || ''} onChange={(e) => patchCompany({ companyPhone: e.target.value })} placeholder="+91 00000 00000" />
              ) : (
                <span>{company?.companyPhone || '—'}</span>
              )}
            </div>
            <div className="flex items-center gap-2.5">
              <span className="w-5 h-5 rounded-full bg-[#1484B0] inline-flex items-center justify-center shrink-0">
                <Mail className="w-3 h-3 text-white" />
              </span>
              {editable && canEditCompany ? (
                <input type="email" className={FOOTER_INPUT_CLS} value={company?.companyEmail || ''} onChange={(e) => patchCompany({ companyEmail: e.target.value })} placeholder="sales@yourcompany.com" />
              ) : (
                <span>{company?.companyEmail || '—'}</span>
              )}
            </div>
          </div>
          <div className="sm:border-l sm:border-slate-400/60 sm:pl-6 flex flex-col justify-center">
            <p className="font-bold text-white mb-0.5">Office Address :</p>
            {editable && canEditCompany ? (
              <textarea rows={2} className={FOOTER_INPUT_CLS} value={company?.companyAddress || ''} onChange={(e) => patchCompany({ companyAddress: e.target.value })} placeholder="Full office address" />
            ) : (
              <p className="text-slate-200 leading-relaxed">{company?.companyAddress || '—'}</p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
