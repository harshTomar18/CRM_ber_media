/**
 * Decimal-safe monetary calculation engine using integer scaled arithmetic (no float drift).
 * Scale = 10000 (4 internal decimal places), rounded half-up to `precision` (default 2).
 */
const ApiError = require('./ApiError');

const SCALE = 10000n;

function toScaled(value, fieldName = 'amount') {
  if (value === null || value === undefined || value === '') return 0n;
  const str = String(value).trim();
  if (!/^-?\d+(\.\d+)?$/.test(str)) {
    throw new ApiError(400, `Invalid numeric value for ${fieldName}`, null, 'INVALID_MONEY');
  }
  const negative = str.startsWith('-');
  const unsigned = negative ? str.slice(1) : str;
  const [intPart, fracPart = ''] = unsigned.split('.');
  const paddedFrac = (fracPart + '0000').slice(0, 4);
  let scaled = BigInt(intPart) * SCALE + BigInt(paddedFrac);
  // Handle rounding if more than 4 fractional digits supplied
  if (fracPart.length > 4 && Number(fracPart[4]) >= 5) {
    scaled += 1n;
  }
  return negative ? -scaled : scaled;
}

function roundScaled(scaled, precision = 2) {
  const factor = BigInt(10 ** Math.max(0, 4 - precision));
  if (factor === 1n) return scaled;
  const half = factor / 2n;
  const sign = scaled < 0n ? -1n : 1n;
  const abs = scaled < 0n ? -scaled : scaled;
  return sign * (((abs + half) / factor) * factor);
}

function fromScaled(scaled, precision = 2) {
  const rounded = roundScaled(scaled, precision);
  const negative = rounded < 0n;
  const abs = negative ? -rounded : rounded;
  const intPart = abs / SCALE;
  const fracPart = String(abs % SCALE).padStart(4, '0').slice(0, precision);
  const numStr = precision > 0 ? `${negative ? '-' : ''}${intPart}.${fracPart}` : `${negative ? '-' : ''}${intPart}`;
  return Number(numStr);
}

function mulScaled(a, b) {
  const raw = a * b;
  const sign = raw < 0n ? -1n : 1n;
  const abs = raw < 0n ? -raw : raw;
  return sign * ((abs + SCALE / 2n) / SCALE);
}

function divScaled(a, b) {
  if (b === 0n) return 0n;
  const raw = a * SCALE;
  const sign = (raw < 0n) !== (b < 0n) ? -1n : 1n;
  const absN = raw < 0n ? -raw : raw;
  const absD = b < 0n ? -b : b;
  return sign * ((absN + absD / 2n) / absD);
}

/**
 * Authoritative server-side calculation for proposals and quotations.
 * Never trusts client-supplied lineTotal, taxAmount, subtotal, or grandTotal.
 */
function calculateDocumentTotals({
  items = [],
  documentDiscountType = 'none',
  documentDiscountValue = 0,
  additionalCharges = 0,
  taxMode = 'exclusive',
  precision = 2,
} = {}) {
  if (!Array.isArray(items)) {
    throw new ApiError(400, 'Line items must be an array');
  }

  let subtotalScaled = 0n;
  let itemDiscountTotalScaled = 0n;
  let itemTaxTotalScaled = 0n;
  let maxDiscountPct = 0;

  const calculatedItems = items.map((item, idx) => {
    const qty = toScaled(item.quantity ?? 1, `items[${idx}].quantity`);
    const price = toScaled(item.unitPrice ?? 0, `items[${idx}].unitPrice`);
    if (qty <= 0n) throw new ApiError(400, `Item "${item.name || idx + 1}" quantity must be greater than zero`);
    if (price < 0n) throw new ApiError(400, `Item "${item.name || idx + 1}" unit price cannot be negative`);

    const grossScaled = mulScaled(qty, price);

    const discType = item.discountType || 'none';
    const discVal = toScaled(item.discountValue ?? 0, `items[${idx}].discountValue`);
    if (discVal < 0n) throw new ApiError(400, `Item "${item.name || idx + 1}" discount cannot be negative`);

    let discScaled = 0n;
    if (discType === 'percentage') {
      if (discVal > 100n * SCALE) {
        throw new ApiError(400, `Item "${item.name || idx + 1}" discount percentage cannot exceed 100%`);
      }
      discScaled = divScaled(mulScaled(grossScaled, discVal), 100n * SCALE);
      const pctNum = fromScaled(discVal, 2);
      if (pctNum > maxDiscountPct) maxDiscountPct = pctNum;
    } else if (discType === 'fixed') {
      if (discVal > grossScaled) {
        throw new ApiError(400, `Item "${item.name || idx + 1}" fixed discount exceeds line amount`);
      }
      discScaled = discVal;
      if (grossScaled > 0n) {
        const effPct = fromScaled(divScaled(mulScaled(discScaled, 100n * SCALE), grossScaled), 2);
        if (effPct > maxDiscountPct) maxDiscountPct = effPct;
      }
    }

    const netBeforeTaxScaled = grossScaled - discScaled;
    const taxRateScaled = toScaled(item.taxRate ?? 0, `items[${idx}].taxRate`);
    if (taxRateScaled < 0n || taxRateScaled > 100n * SCALE) {
      throw new ApiError(400, `Item "${item.name || idx + 1}" tax rate must be between 0% and 100%`);
    }

    let taxScaled = 0n;
    let lineTotalScaled = netBeforeTaxScaled;
    if (taxRateScaled > 0n) {
      if (taxMode === 'inclusive') {
        const divisor = 100n * SCALE + taxRateScaled;
        taxScaled = divScaled(mulScaled(netBeforeTaxScaled, taxRateScaled), divisor);
        lineTotalScaled = netBeforeTaxScaled; // tax is already included
      } else {
        taxScaled = divScaled(mulScaled(netBeforeTaxScaled, taxRateScaled), 100n * SCALE);
        lineTotalScaled = netBeforeTaxScaled + taxScaled;
      }
    }

    subtotalScaled += grossScaled;
    itemDiscountTotalScaled += discScaled;
    itemTaxTotalScaled += taxScaled;

    return {
      productServiceId: item.productServiceId || null,
      sku: String(item.sku || ''),
      name: String(item.name || '').trim(),
      description: String(item.description || ''),
      quantity: fromScaled(qty, 2),
      unit: String(item.unit || 'unit'),
      unitPrice: fromScaled(price, precision),
      discountType: discType,
      discountValue: fromScaled(discVal, 2),
      discountAmount: fromScaled(discScaled, precision),
      taxRate: fromScaled(taxRateScaled, 2),
      taxAmount: fromScaled(taxScaled, precision),
      lineTotal: fromScaled(lineTotalScaled, precision),
      isCustom: !item.productServiceId,
    };
  });

  // Document-level discount
  const docDiscVal = toScaled(documentDiscountValue ?? 0, 'documentDiscountValue');
  if (docDiscVal < 0n) throw new ApiError(400, 'Document discount cannot be negative');

  const afterItemDiscScaled = subtotalScaled - itemDiscountTotalScaled;
  let docDiscScaled = 0n;
  if (documentDiscountType === 'percentage') {
    if (docDiscVal > 100n * SCALE) {
      throw new ApiError(400, 'Document discount percentage cannot exceed 100%');
    }
    docDiscScaled = divScaled(mulScaled(afterItemDiscScaled, docDiscVal), 100n * SCALE);
    const pctNum = fromScaled(docDiscVal, 2);
    if (pctNum > maxDiscountPct) maxDiscountPct = pctNum;
  } else if (documentDiscountType === 'fixed') {
    if (docDiscVal > afterItemDiscScaled) {
      throw new ApiError(400, 'Document discount cannot exceed subtotal after line discounts');
    }
    docDiscScaled = docDiscVal;
  }

  const totalDiscountScaled = itemDiscountTotalScaled + docDiscScaled;

  // Adjust tax proportionally if document-level discount applied on exclusive tax
  let effectiveTaxScaled = itemTaxTotalScaled;
  if (docDiscScaled > 0n && afterItemDiscScaled > 0n) {
    const ratio = divScaled(afterItemDiscScaled - docDiscScaled, afterItemDiscScaled);
    effectiveTaxScaled = mulScaled(itemTaxTotalScaled, ratio);
  }

  const extraScaled = toScaled(additionalCharges ?? 0, 'additionalCharges');
  if (extraScaled < 0n) throw new ApiError(400, 'Additional charges cannot be negative');

  const netScaled = subtotalScaled - totalDiscountScaled;
  const taxableScaled = taxMode === 'inclusive' ? netScaled - effectiveTaxScaled : netScaled;
  const grandTotalScaled =
    taxMode === 'inclusive'
      ? netScaled + extraScaled
      : netScaled + effectiveTaxScaled + extraScaled;

  const overallDiscountPct =
    subtotalScaled > 0n
      ? fromScaled(divScaled(mulScaled(totalDiscountScaled, 100n * SCALE), subtotalScaled), 2)
      : 0;

  return {
    lineItems: calculatedItems,
    subtotal: fromScaled(subtotalScaled, precision),
    itemDiscountTotal: fromScaled(itemDiscountTotalScaled, precision),
    documentDiscountAmount: fromScaled(docDiscScaled, precision),
    discountTotal: fromScaled(totalDiscountScaled, precision),
    taxableAmount: fromScaled(taxableScaled, precision),
    taxTotal: fromScaled(effectiveTaxScaled, precision),
    additionalCharges: fromScaled(extraScaled, precision),
    grandTotal: fromScaled(grandTotalScaled, precision),
    effectiveDiscountPercent: Math.max(overallDiscountPct, maxDiscountPct),
    taxMode,
    precision,
  };
}

module.exports = { calculateDocumentTotals, fromScaled, toScaled };
