import React, { useState } from 'react';
import { Plus, Trash2, AlertTriangle } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Select } from '../../../components/ui/Select';
import { formatCurrency } from '../../../utils/format';

export function LineItemsEditor({
  items = [],
  onChange,
  onCurrencyChange = null,
  catalog = [],
  currency = 'INR',
  taxMode = 'exclusive',
  documentDiscountType = 'none',
  documentDiscountValue = 0,
  additionalCharges = 0,
}) {
  const [currencyWarning, setCurrencyWarning] = useState('');

  const addCustomItem = () => {
    setCurrencyWarning('');
    onChange([
      ...items,
      {
        productServiceId: null,
        sku: '',
        name: '',
        description: '',
        quantity: 1,
        unit: 'unit',
        unitPrice: 0,
        discountType: 'none',
        discountValue: 0,
        taxRate: 0,
      },
    ]);
  };

  const addFromCatalog = (catalogId) => {
    if (!catalogId) return;
    const prod = catalog.find((c) => c._id === catalogId);
    if (!prod) return;

    const prodCurrency = String(prod.currency || '').toUpperCase();
    const allowedCurrencies = ['INR', 'USD'];
    if (allowedCurrencies.includes(prodCurrency) && prodCurrency !== String(currency || '').toUpperCase()) {
      if (items.length === 0 && onCurrencyChange) {
        onCurrencyChange(prodCurrency);
        setCurrencyWarning('');
      } else {
        setCurrencyWarning(
          `"${prod.name}" is saved in ${prodCurrency}, while this document uses ${currency}. Please verify the unit price before saving.`
        );
      }
    } else {
      setCurrencyWarning('');
    }

    onChange([
      ...items,
      {
        productServiceId: prod._id,
        sku: prod.sku,
        name: prod.name,
        description: prod.description || '',
        quantity: 1,
        unit: prod.unit || 'unit',
        unitPrice: prod.defaultPrice,
        discountType: 'none',
        discountValue: 0,
        taxRate: prod.taxRate || 0,
      },
    ]);
  };

  const updateRow = (idx, field, val) => {
    const next = items.map((row, i) => (i === idx ? { ...row, [field]: val } : row));
    onChange(next);
  };

  const removeRow = (idx) => {
    onChange(items.filter((_, i) => i !== idx));
  };

  // Client-side preview only — backend ALWAYS recomputes authoritatively with BigInt scaled math
  let subtotal = 0;
  let itemDisc = 0;
  let taxTotal = 0;
  const computedRows = items.map((row) => {
    const qty = Math.max(0, Number(row.quantity) || 0);
    const price = Math.max(0, Number(row.unitPrice) || 0);
    const gross = qty * price;
    const dVal = Math.max(0, Number(row.discountValue) || 0);
    const disc = row.discountType === 'percentage' ? (gross * Math.min(100, dVal)) / 100 : row.discountType === 'fixed' ? Math.min(gross, dVal) : 0;
    const net = gross - disc;
    const tRate = Math.max(0, Math.min(100, Number(row.taxRate) || 0));
    const tax = taxMode === 'inclusive' ? (net * tRate) / (100 + tRate) : (net * tRate) / 100;
    subtotal += gross;
    itemDisc += disc;
    taxTotal += tax;
    return taxMode === 'inclusive' ? net : net + tax;
  });

  const afterItem = subtotal - itemDisc;
  const docDiscVal = Math.max(0, Number(documentDiscountValue) || 0);
  const docDisc = documentDiscountType === 'percentage' ? (afterItem * Math.min(100, docDiscVal)) / 100 : documentDiscountType === 'fixed' ? Math.min(afterItem, docDiscVal) : 0;
  const totalDisc = itemDisc + docDisc;
  const effTax = docDisc > 0 && afterItem > 0 ? taxTotal * ((afterItem - docDisc) / afterItem) : taxTotal;
  const extra = Math.max(0, Number(additionalCharges) || 0);
  const grandTotal = taxMode === 'inclusive' ? subtotal - totalDisc + extra : subtotal - totalDisc + effTax + extra;

  return (
    <div className="space-y-3">
      <div className="flex flex-col sm:flex-row gap-2 sm:items-end justify-between">
        <div className="w-full sm:max-w-xs">
          <Select
            label="Add from Catalog"
            placeholder="Choose product or service..."
            value=""
            onChange={(e) => addFromCatalog(e.target.value)}
            options={catalog.map((c) => ({ value: c._id, label: `${c.name} (${formatCurrency(c.defaultPrice, c.currency)})` }))}
          />
        </div>
        <Button size="sm" variant="secondary" icon={Plus} onClick={addCustomItem}>
          Add Custom Line Item
        </Button>
      </div>

      {currencyWarning && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
          <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <span>{currencyWarning}</span>
        </div>
      )}

      {items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 py-8 text-center text-xs text-slate-500">
          No line items added yet. Pick from your catalog or add a custom item.
        </div>
      ) : (
        <div className="space-y-2.5">
          {items.map((row, idx) => (
            <div key={idx} className="rounded-xl border border-slate-200 bg-slate-50/50 p-3 space-y-2.5">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-start">
                <div className="sm:col-span-4">
                  <Input
                    placeholder="Item name *"
                    value={row.name}
                    onChange={(e) => updateRow(idx, 'name', e.target.value)}
                  />
                </div>
                <div className="sm:col-span-2">
                  <Input
                    type="number"
                    step="0.01"
                    placeholder="Qty"
                    value={row.quantity}
                    onChange={(e) => updateRow(idx, 'quantity', e.target.value)}
                  />
                </div>
                <div className="sm:col-span-2">
                  <Input
                    type="number"
                    step="0.01"
                    placeholder="Unit price"
                    value={row.unitPrice}
                    onChange={(e) => updateRow(idx, 'unitPrice', e.target.value)}
                  />
                </div>
                <div className="sm:col-span-3 flex gap-1.5">
                  <Select
                    value={row.discountType || 'none'}
                    onChange={(e) => updateRow(idx, 'discountType', e.target.value)}
                    options={[
                      { value: 'none', label: 'No disc.' },
                      { value: 'percentage', label: '%' },
                      { value: 'fixed', label: 'Fixed' },
                    ]}
                  />
                  {row.discountType !== 'none' && (
                    <Input
                      type="number"
                      step="0.01"
                      placeholder="Val"
                      value={row.discountValue}
                      onChange={(e) => updateRow(idx, 'discountValue', e.target.value)}
                    />
                  )}
                </div>
                <div className="sm:col-span-1 flex justify-end pt-1">
                  <button
                    type="button"
                    onClick={() => removeRow(idx)}
                    className="p-1.5 rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600 cursor-pointer"
                    aria-label="Remove line item"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center text-xs">
                <div className="sm:col-span-7">
                  <Input
                    placeholder="Description (optional)"
                    value={row.description || ''}
                    onChange={(e) => updateRow(idx, 'description', e.target.value)}
                  />
                </div>
                <div className="sm:col-span-2">
                  <Input
                    type="number"
                    step="0.01"
                    placeholder="Tax %"
                    value={row.taxRate}
                    onChange={(e) => updateRow(idx, 'taxRate', e.target.value)}
                  />
                </div>
                <div className="sm:col-span-3 text-right font-semibold text-slate-900">
                  Line Total: {formatCurrency(computedRows[idx], currency)}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white p-4 ml-auto max-w-sm space-y-1.5 text-xs">
        <div className="flex justify-between text-slate-600"><span>Subtotal</span><span>{formatCurrency(subtotal, currency)}</span></div>
        {totalDisc > 0 && <div className="flex justify-between text-emerald-700"><span>Discounts</span><span>- {formatCurrency(totalDisc, currency)}</span></div>}
        <div className="flex justify-between text-slate-600"><span>Tax ({taxMode})</span><span>{formatCurrency(effTax, currency)}</span></div>
        {extra > 0 && <div className="flex justify-between text-slate-600"><span>Additional Charges</span><span>{formatCurrency(extra, currency)}</span></div>}
        <div className="flex justify-between text-sm font-bold text-slate-900 pt-2 border-t border-slate-200">
          <span>Preview Grand Total</span>
          <span>{formatCurrency(grandTotal, currency)}</span>
        </div>
        <p className="text-[10px] text-slate-400">Final totals are verified and stored server-side.</p>
      </div>
    </div>
  );
}
