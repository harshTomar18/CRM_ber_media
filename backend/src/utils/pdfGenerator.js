const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const { htmlToPlainText } = require('./templateEngine');

const LOGO_PATH = path.resolve(__dirname, '../assets/company-logo.png');

const NAVY = '#1D2B53';
const TEAL = '#1484B0';
const BORDER = '#94A3B8';
const LIGHT_BORDER = '#CBD5E1';
const ROW_ALT = '#F8FAFC';
const TEXT_DARK = '#0F172A';
const TEXT_BODY = '#1E293B';
const TEXT_MUTED = '#475569';

const PAGE_LEFT = 48;
const PAGE_RIGHT = 547;
const CONTENT_W = PAGE_RIGHT - PAGE_LEFT; // 499
const CONTENT_TOP = 108;
const CONTENT_BOTTOM = 706;

function formatMoney(amount, currency = 'USD', precision = 2) {
  const num = Number(amount) || 0;
  try {
    return new Intl.NumberFormat('en-US', {
      style: 'currency',
      currency,
      minimumFractionDigits: precision,
      maximumFractionDigits: precision,
    }).format(num);
  } catch {
    return `${currency} ${num.toFixed(precision)}`;
  }
}

/**
 * Helvetica in PDFKit lacks the U+20B9 Rupee glyph. Render safe ASCII currency labels
 * on PDF documents so amounts never display garbled glyphs on Windows or Linux servers.
 */
function formatMoneyPdf(amount, currency = 'USD', precision = 2) {
  const num = Number(amount) || 0;
  const code = String(currency || 'USD').toUpperCase();
  if (code === 'INR') {
    const formatted = new Intl.NumberFormat('en-IN', {
      minimumFractionDigits: precision % 1 === 0 && Number.isInteger(num) ? 0 : precision,
      maximumFractionDigits: precision,
    }).format(num);
    return `Rs. ${formatted}`;
  }
  return formatMoney(num, code, precision).replace(/₹/g, 'Rs. ');
}

function formatDate(d) {
  if (!d) return '—';
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return '—';
  return dt.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });
}

function sanitizePdfText(text) {
  return String(text ?? '')
    .replace(/₹/g, 'Rs. ')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2013|\u2014/g, '-')
    .replace(/\u2022/g, '•')
    .replace(/\u00A0/g, ' ');
}

function extractStructuredBlocks(htmlOrText) {
  const raw = String(htmlOrText || '');
  if (!raw.trim()) return [];
  const normalized = raw
    .replace(/<\/li>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<\/(p|div|h[1-6]|tr)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(td|th)>/gi, ' | ')
    .replace(/<[^>]+>/g, '');

  const decoded = htmlToPlainText(normalized);
  return decoded
    .split(/\n+/)
    .map((line) => sanitizePdfText(line).replace(/\s*\|\s*$/, '').trim())
    .filter(Boolean);
}

function drawVectorIcon(pdf, type, cx, cy, r = 9) {
  pdf.save();
  pdf.circle(cx, cy, r).fill(TEAL);
  pdf.strokeColor('#FFFFFF').fillColor('#FFFFFF').lineWidth(0.95);

  if (type === 'globe') {
    pdf.circle(cx, cy, r * 0.56).stroke();
    pdf.moveTo(cx - r * 0.56, cy).lineTo(cx + r * 0.56, cy).stroke();
    pdf.ellipse(cx, cy, r * 0.28, r * 0.56).stroke();
  } else if (type === 'phone') {
    pdf.moveTo(cx - 2.6, cy - 3.6)
      .lineTo(cx - 1.2, cy - 3.6)
      .lineTo(cx - 0.8, cy - 1.7)
      .lineTo(cx - 1.8, cy - 0.8)
      .quadraticCurveTo(cx - 0.8, cy + 1.2, cx + 1.1, cy + 2.0)
      .lineTo(cx + 2.0, cy + 1.0)
      .lineTo(cx + 3.8, cy + 1.6)
      .lineTo(cx + 3.5, cy + 3.2)
      .quadraticCurveTo(cx + 1.8, cy + 4.4, cx - 0.9, cy + 2.1)
      .quadraticCurveTo(cx - 3.6, cy - 0.5, cx - 2.6, cy - 3.6)
      .fill();
  } else if (type === 'mail') {
    const w = r * 1.12;
    const h = r * 0.78;
    pdf.rect(cx - w / 2, cy - h / 2, w, h).fill('#FFFFFF');
    pdf.strokeColor(TEAL).lineWidth(0.9)
      .moveTo(cx - w / 2, cy - h / 2)
      .lineTo(cx, cy + 0.8)
      .lineTo(cx + w / 2, cy - h / 2)
      .stroke();
  }
  pdf.restore();
}

function drawLetterheadHeader(pdf, company, hasLogo) {
  const w = pdf.page.width;
  pdf.save();

  // Top-right curved teal secondary accent wave
  pdf.moveTo(w * 0.35, 0)
    .lineTo(w, 0)
    .lineTo(w, 82)
    .bezierCurveTo(w * 0.88, 86, w * 0.62, 58, w * 0.35, 0)
    .closePath()
    .fill(TEAL);

  // Top-right deep navy sweeping wave
  pdf.moveTo(w * 0.37, 0)
    .lineTo(w, 0)
    .lineTo(w, 72)
    .bezierCurveTo(w * 0.86, 86, w * 0.58, 50, w * 0.37, 0)
    .closePath()
    .fill(NAVY);

  // Left logo or clean text fallback
  if (hasLogo) {
    try {
      pdf.image(LOGO_PATH, PAGE_LEFT - 2, 12, { fit: [148, 70] });
    } catch {
      pdf.fillColor(NAVY).font('Helvetica-Bold').fontSize(18).text(sanitizePdfText(company?.companyName || 'PROPOSAL'), PAGE_LEFT, 32);
    }
  } else {
    pdf.fillColor(NAVY).font('Helvetica-Bold').fontSize(18).text(sanitizePdfText(company?.companyName || 'COMMERCIAL PROPOSAL'), PAGE_LEFT, 32, { width: 240 });
  }

  // Thin teal horizontal divider rule below logo
  pdf.moveTo(PAGE_LEFT, 91).lineTo(PAGE_RIGHT, 91).strokeColor(TEAL).lineWidth(1.2).stroke();
  pdf.restore();
}

function drawLetterheadFooter(pdf, company, pageNum, totalPages) {
  const w = pdf.page.width;
  const h = pdf.page.height;
  const prevBottom = pdf.page.margins.bottom;
  pdf.page.margins.bottom = 0;
  pdf.save();

  // Left teal wave crest peeking above navy wave
  pdf.moveTo(0, h - 98)
    .bezierCurveTo(w * 0.14, h - 144, w * 0.28, h - 116, w * 0.44, h - 92)
    .lineTo(w * 0.44, h)
    .lineTo(0, h)
    .closePath()
    .fill(TEAL);

  // Main sweeping navy bottom wave
  pdf.moveTo(0, h - 78)
    .bezierCurveTo(w * 0.22, h - 140, w * 0.58, h - 94, w, h - 54)
    .lineTo(w, h)
    .lineTo(0, h)
    .closePath()
    .fill(NAVY);

  const website = sanitizePdfText(company?.companyWebsite || '').trim();
  const phone = sanitizePdfText(company?.companyPhone || '').trim();
  const email = sanitizePdfText(company?.companyEmail || '').trim();
  const address = sanitizePdfText(company?.companyAddress || '').trim();

  const items = [
    website ? { type: 'globe', text: website } : null,
    phone ? { type: 'phone', text: phone } : null,
    email ? { type: 'mail', text: email } : null,
  ].filter(Boolean);

  let rowY = h - 78;
  for (const item of items) {
    drawVectorIcon(pdf, item.type, 64, rowY + 6, 8.5);
    pdf.fillColor('#F8FAFC').font('Helvetica').fontSize(9.5).text(item.text, 80, rowY, {
      width: 158,
      lineBreak: false,
    });
    rowY += 23;
  }

  if (address) {
    pdf.moveTo(240, h - 78).lineTo(240, h - 18).strokeColor('#CBD5E1').lineWidth(0.75).stroke();
    pdf.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(10.5).text('Office Address :', 254, h - 66, { lineBreak: false });
    pdf.fillColor('#E2E8F0').font('Helvetica').fontSize(9).text(address, 254, h - 49, {
      width: 280,
      lineGap: 2,
    });
  }

  // Subtle page number in bottom-right corner
  pdf.fillColor('#CBD5E1').font('Helvetica').fontSize(7.5).text(
    `Page ${pageNum} of ${totalPages}`,
    w - 110,
    h - 16,
    { width: 64, align: 'right', lineBreak: false }
  );

  pdf.restore();
  pdf.page.margins.bottom = prevBottom;
}

function drawKeyValueTable(pdf, { col1Label, col2Label, rows, col1Width = 175 }) {
  const col2Width = CONTENT_W - col1Width;
  const headerH = 22;

  const ensureSpace = (needed) => {
    if (pdf.y + needed > CONTENT_BOTTOM) {
      pdf.addPage();
      pdf.y = CONTENT_TOP;
      drawHeaderRow();
    }
  };

  const drawHeaderRow = () => {
    const hy = pdf.y;
    pdf.rect(PAGE_LEFT, hy, CONTENT_W, headerH).fill(NAVY);
    pdf.rect(PAGE_LEFT, hy, CONTENT_W, headerH).strokeColor(NAVY).lineWidth(0.6).stroke();
    pdf.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(8.8);
    pdf.text(col1Label, PAGE_LEFT + 7, hy + 6.5, { width: col1Width - 12 });
    pdf.text(col2Label, PAGE_LEFT + col1Width + 7, hy + 6.5, { width: col2Width - 12 });
    pdf.y = hy + headerH;
  };

  drawHeaderRow();

  rows.forEach(([label, value], idx) => {
    const safeLabel = sanitizePdfText(label || '');
    const safeVal = sanitizePdfText(value || '—');
    pdf.font('Helvetica').fontSize(9.2);
    const valH = pdf.heightOfString(safeVal, { width: col2Width - 14, lineGap: 1.5 });
    const lblH = pdf.heightOfString(safeLabel, { width: col1Width - 14, lineGap: 1.5 });
    const rowH = Math.max(22, Math.max(valH, lblH) + 10);

    ensureSpace(rowH);

    const ry = pdf.y;
    if (idx % 2 === 1) {
      pdf.rect(PAGE_LEFT, ry, CONTENT_W, rowH).fill(ROW_ALT);
    }
    pdf.rect(PAGE_LEFT, ry, col1Width, rowH).strokeColor(BORDER).lineWidth(0.55).stroke();
    pdf.rect(PAGE_LEFT + col1Width, ry, col2Width, rowH).strokeColor(BORDER).lineWidth(0.55).stroke();

    pdf.fillColor(TEXT_DARK).font('Helvetica').fontSize(9.2).text(safeLabel, PAGE_LEFT + 7, ry + 5.5, {
      width: col1Width - 14,
      lineGap: 1.5,
    });
    pdf.fillColor(TEXT_BODY).font('Helvetica').fontSize(9.2).text(safeVal, PAGE_LEFT + col1Width + 7, ry + 5.5, {
      width: col2Width - 14,
      lineGap: 1.5,
    });
    pdf.y = ry + rowH;
  });
}

/**
 * Generates a multi-page branded PDF Buffer matching the BER Services letterhead template
 * for both Proposals and Quotations.
 * STRICT SECURITY: Never renders `internalNotes` or internal CRM metadata.
 */
function generateDocumentPdf({ docType = 'PROPOSAL', doc, company = null, versionNumber = 1 }) {
  return new Promise((resolve, reject) => {
    const pdf = new PDFDocument({
      size: 'A4',
      margins: { top: CONTENT_TOP, bottom: 132, left: PAGE_LEFT, right: PAGE_LEFT },
      bufferPages: true,
    });
    const chunks = [];
    pdf.on('data', (chunk) => chunks.push(chunk));
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
    pdf.on('error', reject);

    const hasLogo = fs.existsSync(LOGO_PATH);
    const currency = doc.currency || 'USD';
    const precision = Number.isInteger(doc.precision) ? doc.precision : 2;
    const isQuotation = String(docType || '').toUpperCase().includes('QUOT');
    const number = doc.proposalNumber || doc.quotationNumber || 'DRAFT';
    const b = doc.branding || {};
    const clientCompany =
      (b.preparedFor && b.preparedFor.trim()) ||
      doc.clientId?.companyName ||
      doc.websiteId?.name ||
      doc.clientId?.name ||
      doc.leadId?.name ||
      'Client';
    const contactPerson =
      (b.contactPerson && b.contactPerson.trim()) || doc.leadId?.name || doc.clientId?.name || 'Client';
    const contactMeta =
      (b.contactInfo && b.contactInfo.trim()) ||
      [doc.leadId?.phone || doc.clientId?.phone, doc.leadId?.email || doc.clientId?.email].filter(Boolean).join(' / ');
    const businessLabel = (b.businessName && b.businessName.trim()) || doc.websiteId?.name || clientCompany;
    const subtitleLabel =
      (b.subtitle && b.subtitle.trim()) || (isQuotation ? 'COMMERCIAL QUOTATION' : 'COMMERCIAL PROPOSAL');
    const acceptanceIntro =
      (b.acceptanceText && b.acceptanceText.trim()) ||
      'By signing below, both parties accept the stated scope, fee, payment schedule, timeline assumptions and terms.';

    let validityLabel = '—';
    if (doc.expiryDate) {
      const issueMs = new Date(doc.issueDate || doc.createdAt || Date.now()).getTime();
      const expMs = new Date(doc.expiryDate).getTime();
      const days = Math.max(0, Math.round((expMs - issueMs) / 86400000));
      validityLabel = days > 0 ? `${formatDate(doc.expiryDate)} (${days} calendar days)` : formatDate(doc.expiryDate);
    }

    const ensureSpace = (needed) => {
      if (pdf.y + needed > CONTENT_BOTTOM) {
        pdf.addPage();
        pdf.y = CONTENT_TOP;
      }
    };

    // ----- PAGE 1: TITLE & DETAILS TABLE -----
    pdf.y = CONTENT_TOP;
    pdf.fillColor(NAVY)
      .font('Helvetica-Bold')
      .fontSize(15.5)
      .text(sanitizePdfText(doc.title || docType).toUpperCase(), PAGE_LEFT, pdf.y, {
        width: CONTENT_W,
        align: 'center',
      });
    pdf.moveDown(0.25);
    pdf.fillColor(TEAL)
      .font('Helvetica-Bold')
      .fontSize(10.5)
      .text(sanitizePdfText(subtitleLabel).toUpperCase(), PAGE_LEFT, pdf.y, {
        width: CONTENT_W,
        align: 'center',
      });
    pdf.moveDown(0.9);

    const detailRows = [
      ['Date', formatDate(doc.issueDate || doc.createdAt)],
      ['Proposal / Quote No.', `${number} (v${versionNumber})`],
      ['Prepared For', clientCompany],
      ['Contact Person', contactPerson],
      ['Phone / Email', contactMeta || '—'],
      ['Business / Website', businessLabel],
    ];
    if (doc.category) {
      detailRows.push(['Category / Scope', doc.category]);
    }
    detailRows.push([
      isQuotation ? 'Quotation Amount' : 'Project Fee',
      `${formatMoneyPdf(doc.grandTotal, currency, precision)} (${doc.taxMode === 'inclusive' ? 'tax inclusive' : 'plus applicable taxes'})`,
    ]);
    detailRows.push(['Proposal Validity', validityLabel]);

    drawKeyValueTable(pdf, {
      col1Label: isQuotation ? 'Quotation Details' : 'Proposal Details',
      col2Label: 'Information',
      rows: detailRows,
      col1Width: 165,
    });

    // Helper for numbered headings & rich blocks
    let sectionNum = 1;
    const renderNumberedSection = (heading, bodyHtmlOrText, skipIfEmpty = true) => {
      const lines = extractStructuredBlocks(bodyHtmlOrText);
      if (skipIfEmpty && lines.length === 0) return;

      ensureSpace(46);
      pdf.y += 14;
      const cleanHeading = String(heading || 'Section').replace(/^\d+\.\s*/, '').trim();
      pdf.fillColor(NAVY)
        .font('Helvetica-Bold')
        .fontSize(11.5)
        .text(`${sectionNum}. ${sanitizePdfText(cleanHeading)}`, PAGE_LEFT, pdf.y, { width: CONTENT_W });
      sectionNum += 1;
      pdf.y += 5;

      for (const line of lines) {
        const isBullet = line.startsWith('• ');
        pdf.font('Helvetica').fontSize(9.5).fillColor(TEXT_BODY);
        const h = pdf.heightOfString(line, { width: isBullet ? CONTENT_W - 14 : CONTENT_W, lineGap: 2.2 });
        ensureSpace(h + 6);
        pdf.text(line, isBullet ? PAGE_LEFT + 12 : PAGE_LEFT, pdf.y, {
          width: isBullet ? CONTENT_W - 14 : CONTENT_W,
          lineGap: 2.2,
        });
        pdf.y += isBullet ? 3 : 5;
      }
    };

    // ----- 1. Project Overview (lead section before Commercial Quotation) -----
    const sortedSections = Array.isArray(doc.sections)
      ? [...doc.sections].filter((s) => s.type !== 'pricing').sort((a, b) => (a.order || 0) - (b.order || 0))
      : [];

    if (doc.introduction && String(doc.introduction).trim()) {
      renderNumberedSection('Project Overview', doc.introduction);
    } else if (sortedSections.length > 0 && /overview|intro/i.test(sortedSections[0].title || sortedSections[0].type || '')) {
      const first = sortedSections.shift();
      renderNumberedSection(first.title || 'Project Overview', first.content);
    } else if (doc.executiveSummary && String(doc.executiveSummary).trim()) {
      renderNumberedSection('Project Overview', doc.executiveSummary);
    }

    // ----- 2. Commercial Quotation Table (Sl. | Particulars / Scope | Amount) -----
    ensureSpace(120);
    pdf.y += 16;
    pdf.fillColor(NAVY)
      .font('Helvetica-Bold')
      .fontSize(11.5)
      .text(`${sectionNum}. Commercial Quotation`, PAGE_LEFT, pdf.y, { width: CONTENT_W });
    sectionNum += 1;
    pdf.y += 7;

    const cSl = 34;
    const cAmt = 112;
    const cDesc = CONTENT_W - cSl - cAmt;

    const drawQuotationHeader = () => {
      const hy = pdf.y;
      pdf.rect(PAGE_LEFT, hy, CONTENT_W, 22).fill(NAVY);
      pdf.rect(PAGE_LEFT, hy, CONTENT_W, 22).strokeColor(NAVY).lineWidth(0.6).stroke();
      pdf.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(8.8);
      pdf.text('Sl.', PAGE_LEFT + 6, hy + 6.5, { width: cSl - 10 });
      pdf.text('Particulars / Scope', PAGE_LEFT + cSl + 7, hy + 6.5, { width: cDesc - 12 });
      pdf.text('Amount', PAGE_LEFT + cSl + cDesc + 6, hy + 6.5, { width: cAmt - 12, align: 'right' });
      pdf.y = hy + 22;
    };

    drawQuotationHeader();

    const items = Array.isArray(doc.lineItems) ? doc.lineItems : [];
    if (items.length === 0) {
      const ry = pdf.y;
      pdf.rect(PAGE_LEFT, ry, CONTENT_W, 26).strokeColor(BORDER).lineWidth(0.55).stroke();
      pdf.fillColor(TEXT_MUTED).font('Helvetica-Oblique').fontSize(9)
        .text('No line items added yet.', PAGE_LEFT + cSl + 7, ry + 8, { width: cDesc - 12 });
      pdf.y = ry + 26;
    } else {
      items.forEach((item, idx) => {
        const titleStr = sanitizePdfText(item.name || 'Item');
        const descLines = extractStructuredBlocks(item.description || '');
        const qtyStr =
          Number(item.quantity) !== 1 || item.unit
            ? `Qty: ${item.quantity} ${item.unit || 'unit'} × ${formatMoneyPdf(item.unitPrice, currency, precision)}`
            : '';
        const bodyLines = [];
        if (qtyStr) bodyLines.push(qtyStr);
        descLines.forEach((l) => bodyLines.push(l.startsWith('• ') ? l : `• ${l}`));
        const bodyText = bodyLines.join('\n');

        pdf.font('Helvetica-Bold').fontSize(9.2);
        const titleH = pdf.heightOfString(titleStr, { width: cDesc - 14 });
        pdf.font('Helvetica').fontSize(8.6);
        const descH = bodyText ? pdf.heightOfString(bodyText, { width: cDesc - 14, lineGap: 1.5 }) + 3 : 0;
        const rowH = Math.max(24, titleH + descH + 11);

        if (pdf.y + rowH > CONTENT_BOTTOM) {
          pdf.addPage();
          pdf.y = CONTENT_TOP;
          drawQuotationHeader();
        }

        const ry = pdf.y;
        if (idx % 2 === 1) pdf.rect(PAGE_LEFT, ry, CONTENT_W, rowH).fill(ROW_ALT);
        pdf.rect(PAGE_LEFT, ry, cSl, rowH).strokeColor(BORDER).lineWidth(0.55).stroke();
        pdf.rect(PAGE_LEFT + cSl, ry, cDesc, rowH).strokeColor(BORDER).lineWidth(0.55).stroke();
        pdf.rect(PAGE_LEFT + cSl + cDesc, ry, cAmt, rowH).strokeColor(BORDER).lineWidth(0.55).stroke();

        pdf.fillColor(TEXT_DARK).font('Helvetica').fontSize(9.2).text(String(idx + 1), PAGE_LEFT + 6, ry + 6, { width: cSl - 10 });
        pdf.fillColor(TEXT_DARK).font('Helvetica-Bold').fontSize(9.2).text(titleStr, PAGE_LEFT + cSl + 7, ry + 6, { width: cDesc - 14 });
        if (bodyText) {
          pdf.fillColor(TEXT_BODY).font('Helvetica').fontSize(8.6).text(bodyText, PAGE_LEFT + cSl + 7, ry + 6 + titleH + 3, {
            width: cDesc - 14,
            lineGap: 1.5,
          });
        }
        pdf.fillColor(TEXT_DARK).font('Helvetica-Bold').fontSize(9.2).text(
          formatMoneyPdf(item.lineTotal, currency, precision),
          PAGE_LEFT + cSl + cDesc + 6,
          ry + 6,
          { width: cAmt - 12, align: 'right' }
        );
        pdf.y = ry + rowH;
      });
    }

    // Summary rows inside the quotation table
    const summaryRows = [['Subtotal', formatMoneyPdf(doc.subtotal, currency, precision), false]];
    if (Number(doc.discountTotal) > 0) {
      summaryRows.push(['Discounts', `- ${formatMoneyPdf(doc.discountTotal, currency, precision)}`, false]);
    }
    if (Number(doc.additionalCharges) > 0) {
      summaryRows.push(['Additional Charges', formatMoneyPdf(doc.additionalCharges, currency, precision), false]);
    }
    summaryRows.push([
      `Applicable Tax / GST (${doc.taxMode === 'inclusive' ? 'included' : 'exclusive'})`,
      formatMoneyPdf(doc.taxTotal, currency, precision),
      false,
    ]);
    summaryRows.push([
      isQuotation ? 'TOTAL QUOTATION AMOUNT' : 'TOTAL DEVELOPMENT / PROJECT FEE',
      formatMoneyPdf(doc.grandTotal, currency, precision),
      true,
    ]);

    summaryRows.forEach(([label, val, isTotal]) => {
      const rowH = isTotal ? 24 : 21;
      if (pdf.y + rowH > CONTENT_BOTTOM) {
        pdf.addPage();
        pdf.y = CONTENT_TOP;
      }
      const ry = pdf.y;
      if (isTotal) {
        pdf.rect(PAGE_LEFT, ry, CONTENT_W, rowH).fill('#EEF2FF');
      }
      pdf.rect(PAGE_LEFT, ry, cSl, rowH).strokeColor(BORDER).lineWidth(0.55).stroke();
      pdf.rect(PAGE_LEFT + cSl, ry, cDesc, rowH).strokeColor(BORDER).lineWidth(0.55).stroke();
      pdf.rect(PAGE_LEFT + cSl + cDesc, ry, cAmt, rowH).strokeColor(BORDER).lineWidth(0.55).stroke();

      pdf.fillColor(isTotal ? NAVY : TEXT_BODY)
        .font(isTotal ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(isTotal ? 9.4 : 9)
        .text(label, PAGE_LEFT + cSl + 7, ry + (isTotal ? 7 : 6), { width: cDesc - 12 });
      pdf.fillColor(isTotal ? NAVY : TEXT_DARK)
        .font(isTotal ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(isTotal ? 9.6 : 9)
        .text(val, PAGE_LEFT + cSl + cDesc + 6, ry + (isTotal ? 7 : 6), { width: cAmt - 12, align: 'right' });
      pdf.y = ry + rowH;
    });

    // ----- REMAINING DYNAMIC SECTIONS -----
    if (sortedSections.length > 0) {
      for (const sec of sortedSections) {
        renderNumberedSection(sec.title || 'Section', sec.content);
      }
    } else {
      renderNumberedSection('Executive Summary', doc.executiveSummary);
      renderNumberedSection('Scope of Work', doc.scopeOfWork);
      renderNumberedSection('Deliverables', doc.deliverables);
      renderNumberedSection('Estimated Timeline', doc.projectTimeline);
    }

    renderNumberedSection('Commercial and Payment Terms', doc.paymentTerms);
    renderNumberedSection('Terms & Conditions', doc.termsAndConditions);
    renderNumberedSection('Additional Notes', doc.additionalNotes);

    // ----- BANK DETAILS TABLE (only if configured in Settings) -----
    const bankRows = [
      ['Beneficiary Name', company?.bankBeneficiaryName || company?.companyName],
      ['Bank Name', company?.bankName],
      ['Account Number', company?.bankAccountNumber],
      ['Account Type', company?.bankAccountType],
      ['IFSC Code', company?.bankIfscCode],
      ['SWIFT Code', company?.bankSwiftCode],
      ['Billing Email', company?.billingEmail || company?.companyEmail],
      ['GSTIN', company?.gstin],
    ].filter(([, v]) => Boolean(v && String(v).trim()));

    if (bankRows.length >= 2 && (company?.bankAccountNumber || company?.bankName)) {
      ensureSpace(160);
      pdf.y += 16;
      pdf.fillColor(NAVY)
        .font('Helvetica-Bold')
        .fontSize(11.5)
        .text(`${sectionNum}. Bank Details for Payment`, PAGE_LEFT, pdf.y, { width: CONTENT_W });
      sectionNum += 1;
      pdf.y += 7;
      drawKeyValueTable(pdf, {
        col1Label: 'Particular',
        col2Label: 'Details',
        rows: bankRows,
        col1Width: 165,
      });
    }

    // ----- ACCEPTANCE & AUTHORIZATION BLOCK -----
    ensureSpace(240);
    pdf.y += 16;
    pdf.fillColor(NAVY)
      .font('Helvetica-Bold')
      .fontSize(11.5)
      .text(`${sectionNum}. Acceptance & Authorization`, PAGE_LEFT, pdf.y, { width: CONTENT_W });
    pdf.y += 5;
    pdf.fillColor(TEXT_BODY)
      .font('Helvetica')
      .fontSize(9.2)
      .text(sanitizePdfText(acceptanceIntro), PAGE_LEFT, pdf.y, { width: CONTENT_W, lineGap: 2 });

    pdf.y += 18;
    pdf.fillColor(NAVY).font('Helvetica-Bold').fontSize(9.6).text(`For ${sanitizePdfText(company?.companyName || 'Company')}`, PAGE_LEFT, pdf.y);
    pdf.y += 13;
    pdf.fillColor(TEXT_DARK).font('Helvetica').fontSize(9.2);
    pdf.text('Authorized Signatory: ', PAGE_LEFT, pdf.y, { continued: true });
    pdf.font('Helvetica-Bold').text(sanitizePdfText(company?.signatoryName || '____________________________'));
    pdf.y += 13;
    pdf.font('Helvetica').text(`Name / Designation: ${sanitizePdfText(company?.signatoryDesignation || '________________________')}`, PAGE_LEFT, pdf.y);
    pdf.y += 13;
    pdf.text(`Date: ${formatDate(doc.issueDate || doc.createdAt)}`, PAGE_LEFT, pdf.y);

    pdf.y += 20;
    pdf.fillColor(NAVY).font('Helvetica-Bold').fontSize(9.6).text(`For ${sanitizePdfText(clientCompany)}`, PAGE_LEFT, pdf.y);
    pdf.y += 14;
    pdf.fillColor(TEXT_DARK).font('Helvetica').fontSize(9.2);
    pdf.text('Authorized Signatory: ____________________________', PAGE_LEFT, pdf.y);
    pdf.y += 14;
    pdf.text('Name / Designation: ____________________________', PAGE_LEFT, pdf.y);
    pdf.y += 14;
    pdf.text('Date: __________________', PAGE_LEFT, pdf.y);

    // Centered contact line above bottom wave on last page (no orphan page break)
    const contactStrip = [company?.companyWebsite, company?.companyPhone, company?.companyEmail].filter(Boolean).map(sanitizePdfText).join('  |  ');
    if (contactStrip) {
      const prevBottom = pdf.page.margins.bottom;
      pdf.page.margins.bottom = 0;
      const stripY = Math.min(706, Math.max(pdf.y + 16, 694));
      pdf.fillColor(TEAL).font('Helvetica-Bold').fontSize(9.2).text(contactStrip, PAGE_LEFT, stripY, {
        width: CONTENT_W,
        align: 'center',
        lineBreak: false,
      });
      pdf.page.margins.bottom = prevBottom;
    }

    // Apply branded wave letterhead header & footer to EVERY page
    const range = pdf.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i += 1) {
      pdf.switchToPage(i);
      drawLetterheadHeader(pdf, company, hasLogo);
      drawLetterheadFooter(pdf, company, i - range.start + 1, range.count);
    }

    pdf.end();
  });
}

/**
 * Generates a professional PDF invoice using PDFKit.
 * STRICT SECURITY: Never renders `internalNotes`.
 */
function generateInvoicePdf({ invoice, company = null }) {
  return new Promise((resolve, reject) => {
    const pdf = new PDFDocument({ size: 'A4', margin: 48, bufferPages: true });
    const chunks = [];
    pdf.on('data', (chunk) => chunks.push(chunk));
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
    pdf.on('error', reject);

    const accent = '#0F766E';
    const currency = invoice.currency || 'USD';
    const precision = Number.isInteger(invoice.precision) ? invoice.precision : 2;
    const statusLabel = String(invoice.status || 'draft').replace(/_/g, ' ').toUpperCase();

    pdf.rect(0, 0, pdf.page.width, 8).fill(accent);
    pdf.fillColor('#0F172A').font('Helvetica-Bold').fontSize(22).text('INVOICE', 48, 34);
    pdf.fillColor('#475569').font('Helvetica').fontSize(10).text(`${invoice.invoiceNumber}  •  ${statusLabel}`, 48, 62);

    if (company?.companyName) {
      pdf.fillColor('#0F172A').font('Helvetica-Bold').fontSize(11).text(company.companyName, 310, 34, { align: 'right', width: 237 });
      const infoLines = [company.companyEmail, company.companyPhone, company.companyAddress].filter(Boolean);
      pdf.fillColor('#64748B').font('Helvetica').fontSize(8.5).text(infoLines.join('\n'), 310, 50, { align: 'right', width: 237 });
    }

    const metaY = Math.max(pdf.y, 96);
    pdf.moveTo(48, metaY).lineTo(547, metaY).strokeColor('#E2E8F0').lineWidth(1).stroke();

    // Bill To
    pdf.font('Helvetica-Bold').fontSize(8.5).fillColor('#64748B').text('BILL TO', 48, metaY + 14);
    const contact = invoice.clientContact || {};
    pdf.font('Helvetica-Bold').fontSize(10.5).fillColor('#0F172A').text(contact.name || invoice.clientId?.name || 'Client', 48, metaY + 26);
    const billLines = [
      contact.companyName || invoice.clientId?.companyName,
      contact.email || invoice.clientId?.email,
      contact.phone || invoice.clientId?.phone,
      invoice.billingAddress,
    ].filter(Boolean);
    pdf.font('Helvetica').fontSize(9).fillColor('#475569').text(billLines.join('\n'), 48, metaY + 41, { width: 250 });

    // Dates
    pdf.font('Helvetica-Bold').fontSize(8.5).fillColor('#64748B').text('INVOICE DATE', 345, metaY + 14);
    pdf.font('Helvetica').fontSize(9.5).fillColor('#0F172A').text(formatDate(invoice.issueDate), 345, metaY + 26);
    pdf.font('Helvetica-Bold').fontSize(8.5).fillColor('#64748B').text('DUE DATE', 450, metaY + 14);
    pdf.font('Helvetica').fontSize(9.5).fillColor('#0F172A').text(formatDate(invoice.dueDate), 450, metaY + 26);

    pdf.font('Helvetica-Bold').fontSize(8.5).fillColor('#64748B').text('BALANCE DUE', 345, metaY + 50);
    pdf.font('Helvetica-Bold').fontSize(14).fillColor(accent).text(formatMoney(invoice.balanceDue, currency, precision), 345, metaY + 62);

    const tableTop = Math.max(pdf.y + 24, metaY + 104);
    pdf.rect(48, tableTop, 499, 22).fill('#F1F5F9');
    pdf.fillColor('#475569').font('Helvetica-Bold').fontSize(8.5);
    pdf.text('ITEM / DESCRIPTION', 54, tableTop + 7);
    pdf.text('QTY', 278, tableTop + 7, { width: 42, align: 'right' });
    pdf.text('UNIT PRICE', 328, tableTop + 7, { width: 72, align: 'right' });
    pdf.text('TAX', 408, tableTop + 7, { width: 48, align: 'right' });
    pdf.text('TOTAL', 462, tableTop + 7, { width: 78, align: 'right' });

    let y = tableTop + 28;
    for (const item of invoice.lineItems || []) {
      if (y > 720) {
        pdf.addPage();
        y = 50;
      }
      pdf.fillColor('#0F172A').font('Helvetica-Bold').fontSize(9).text(item.name || 'Item', 54, y, { width: 215 });
      pdf.font('Helvetica').fontSize(9).fillColor('#334155');
      pdf.text(`${item.quantity} ${item.unit || ''}`.trim(), 278, y, { width: 42, align: 'right' });
      pdf.text(formatMoney(item.unitPrice, currency, precision), 328, y, { width: 72, align: 'right' });
      pdf.text(`${item.taxRate || 0}%`, 408, y, { width: 48, align: 'right' });
      pdf.font('Helvetica-Bold').text(formatMoney(item.lineTotal, currency, precision), 462, y, { width: 78, align: 'right' });
      y += 14;
      if (item.description) {
        pdf.font('Helvetica').fontSize(8).fillColor('#64748B').text(item.description, 54, y, { width: 215 });
        y = pdf.y + 4;
      }
      pdf.moveTo(48, y).lineTo(547, y).strokeColor('#E2E8F0').lineWidth(0.5).stroke();
      y += 6;
    }

    y += 10;
    if (y > 650) {
      pdf.addPage();
      y = 50;
    }

    const row = (label, value, bold = false, color = '#0F172A') => {
      pdf.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(bold ? 10.5 : 9.5).fillColor(bold ? color : '#475569');
      pdf.text(label, 330, y, { width: 125, align: 'right' });
      pdf.fillColor(color).text(value, 460, y, { width: 82, align: 'right' });
      y += bold ? 19 : 15;
    };

    row('Subtotal', formatMoney(invoice.subtotal, currency, precision));
    if (Number(invoice.discountTotal) > 0) row('Discounts', `- ${formatMoney(invoice.discountTotal, currency, precision)}`);
    row(`Tax (${invoice.taxMode === 'inclusive' ? 'included' : 'exclusive'})`, formatMoney(invoice.taxTotal, currency, precision));
    if (Number(invoice.additionalCharges) > 0) row('Additional Charges', formatMoney(invoice.additionalCharges, currency, precision));
    pdf.moveTo(340, y).lineTo(547, y).strokeColor('#CBD5E1').lineWidth(1).stroke();
    y += 6;
    row('Grand Total', formatMoney(invoice.grandTotal, currency, precision), true);
    if (Number(invoice.creditTotal) > 0) row('Credit Notes', `- ${formatMoney(invoice.creditTotal, currency, precision)}`, false, '#B45309');
    row('Amount Paid', formatMoney(invoice.amountPaid, currency, precision), false, '#047857');
    row('Outstanding Balance', formatMoney(invoice.balanceDue, currency, precision), true, accent);

    pdf.y = y + 14;
    const renderNotes = (heading, text) => {
      const clean = String(text || '').trim();
      if (!clean) return;
      if (pdf.y > 700) pdf.addPage();
      pdf.fillColor(accent).font('Helvetica-Bold').fontSize(10).text(heading, 48, pdf.y + 6);
      pdf.fillColor('#334155').font('Helvetica').fontSize(9).text(clean, 48, pdf.y + 2, { width: 499, lineGap: 2 });
      pdf.moveDown(0.5);
    };

    renderNotes('Payment Instructions', invoice.paymentInstructions);
    renderNotes('Notes', invoice.notes);
    renderNotes('Terms & Conditions', invoice.termsAndConditions);

    const range = pdf.bufferedPageRange();
    for (let i = range.start; i < range.start + range.count; i += 1) {
      pdf.switchToPage(i);
      pdf.font('Helvetica').fontSize(8).fillColor('#94A3B8').text(
        `${invoice.invoiceNumber}  |  Page ${i + 1} of ${range.count}`,
        48,
        pdf.page.height - 32,
        { align: 'center', width: 499 }
      );
    }

    pdf.end();
  });
}

/**
 * Generates a PDF payment receipt referencing the payment, invoice, and remaining balance.
 */
function generateReceiptPdf({ receipt, payment, invoice, client, company = null }) {
  return new Promise((resolve, reject) => {
    const pdf = new PDFDocument({ size: 'A4', margin: 48, bufferPages: true });
    const chunks = [];
    pdf.on('data', (chunk) => chunks.push(chunk));
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
    pdf.on('error', reject);

    const accent = '#047857';
    const currency = payment.currency || 'USD';
    const precision = 2;

    pdf.rect(0, 0, pdf.page.width, 8).fill(accent);
    pdf.fillColor('#0F172A').font('Helvetica-Bold').fontSize(22).text('PAYMENT RECEIPT', 48, 34);
    pdf.fillColor('#475569').font('Helvetica').fontSize(10).text(`${receipt.receiptNumber}  •  Payment ${payment.paymentNumber}`, 48, 62);

    if (company?.companyName) {
      pdf.fillColor('#0F172A').font('Helvetica-Bold').fontSize(11).text(company.companyName, 310, 34, { align: 'right', width: 237 });
      const infoLines = [company.companyEmail, company.companyPhone, company.companyAddress].filter(Boolean);
      pdf.fillColor('#64748B').font('Helvetica').fontSize(8.5).text(infoLines.join('\n'), 310, 50, { align: 'right', width: 237 });
    }

    const metaY = Math.max(pdf.y, 100);
    pdf.moveTo(48, metaY).lineTo(547, metaY).strokeColor('#E2E8F0').lineWidth(1).stroke();

    // Summary Box
    pdf.roundedRect(48, metaY + 18, 499, 68, 6).fillAndStroke('#ECFDF5', '#A7F3D0');
    pdf.fillColor('#065F46').font('Helvetica-Bold').fontSize(9).text('AMOUNT RECEIVED', 66, metaY + 32);
    pdf.fillColor('#047857').font('Helvetica-Bold').fontSize(22).text(formatMoney(payment.amount, currency, precision), 66, metaY + 46);
    pdf.fillColor('#065F46').font('Helvetica-Bold').fontSize(9).text('STATUS', 380, metaY + 32);
    pdf.fillColor('#047857').font('Helvetica-Bold').fontSize(13).text(String(payment.status || '').replace(/_/g, ' ').toUpperCase(), 380, metaY + 48);

    let y = metaY + 110;
    const field = (label, value) => {
      pdf.fillColor('#64748B').font('Helvetica-Bold').fontSize(8.5).text(label, 48, y, { width: 170 });
      pdf.fillColor('#0F172A').font('Helvetica').fontSize(10).text(String(value || '—'), 225, y, { width: 320 });
      y += 22;
      pdf.moveTo(48, y - 5).lineTo(547, y - 5).strokeColor('#F1F5F9').lineWidth(0.75).stroke();
    };

    field('Received From', client?.name || receipt.clientName || 'Client');
    field('Client Email', client?.email || '');
    field('Invoice Reference', invoice?.invoiceNumber || receipt.invoiceNumber || 'Multiple / Unallocated');
    field('Payment Date', formatDate(payment.paymentDate));
    field('Payment Method', String(payment.method || '').replace(/_/g, ' ').toUpperCase());
    field('Transaction / Reference #', payment.referenceNumber || '—');
    if (invoice) {
      field('Remaining Invoice Balance', formatMoney(receipt.remainingBalance ?? invoice.balanceDue, currency, precision));
    }

    pdf.font('Helvetica').fontSize(8.5).fillColor('#64748B').text(
      `Receipt issued on ${formatDate(receipt.issuedAt || new Date())}. Thank you for your payment.`,
      48,
      y + 24,
      { width: 499 }
    );

    pdf.end();
  });
}

module.exports = { generateDocumentPdf, generateInvoicePdf, generateReceiptPdf };
