import React, { useEffect, useState } from 'react';
import { Download, Send, FileText, Eye, ExternalLink } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
import { useToast } from '../../../app/providers/ToastProvider';
import { Modal } from '../../../components/modals/Modal';
import { Button } from '../../../components/ui/Button';
import { InvoiceStatusBadge } from './InvoiceStatusBadge';
import { formatCurrency, formatDate, extractErrorMessage } from '../../../utils/format';

export function InvoicePreviewModal({
  open,
  onClose,
  invoiceId,
  invoice = null,
  canDownload = true,
  canSend = false,
  onSendClick = null,
}) {
  const toast = useToast();
  const [mode, setMode] = useState('pdf'); // 'pdf' | 'summary'
  const [pdfUrl, setPdfUrl] = useState('');
  const [pdfBlob, setPdfBlob] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [invData, setInvData] = useState(invoice);

  useEffect(() => {
    setInvData(invoice);
  }, [invoice]);

  useEffect(() => {
    if (!open || !invoiceId) return undefined;
    let active = true;
    let objectUrl = '';

    async function loadPreview() {
      setLoading(true);
      setError('');
      try {
        const requests = [
          apiClient.get(`/invoices/${invoiceId}/pdf?inline=true`, { responseType: 'blob' }),
        ];
        if (!invoice || !invoice.lineItems) {
          requests.push(apiClient.get(`/invoices/${invoiceId}`));
        }
        const results = await Promise.all(requests);
        if (!active) return;

        const blob = new Blob([results[0].data], { type: 'application/pdf' });
        objectUrl = window.URL.createObjectURL(blob);
        setPdfBlob(blob);
        setPdfUrl(objectUrl);

        if (results[1]?.data?.data?.invoice) {
          setInvData(results[1].data.data.invoice);
        }
      } catch (err) {
        if (!active) return;
        setError(extractErrorMessage(err, 'Unable to load invoice PDF preview'));
      } finally {
        if (active) setLoading(false);
      }
    }

    loadPreview();
    return () => {
      active = false;
      if (objectUrl) window.URL.revokeObjectURL(objectUrl);
      setPdfUrl('');
      setPdfBlob(null);
    };
  }, [open, invoiceId, invoice]);

  const handleDownload = () => {
    if (!pdfBlob && !invoiceId) return;
    if (pdfBlob) {
      const url = window.URL.createObjectURL(pdfBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${invData?.invoiceNumber || 'invoice'}.pdf`;
      a.click();
      window.URL.revokeObjectURL(url);
      toast.success('Invoice PDF downloaded');
      return;
    }
    apiClient
      .get(`/invoices/${invoiceId}/pdf`, { responseType: 'blob' })
      .then((res) => {
        const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
        const a = document.createElement('a');
        a.href = url;
        a.download = `${invData?.invoiceNumber || 'invoice'}.pdf`;
        a.click();
        window.URL.revokeObjectURL(url);
        toast.success('Invoice PDF downloaded');
      })
      .catch((err) => toast.error(extractErrorMessage(err)));
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title={`Invoice Preview — ${invData?.invoiceNumber || ''}`}
      description="Live preview of the exact PDF sent to clients. Internal notes are never included."
      footer={
        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
          <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5">
            <button
              type="button"
              onClick={() => setMode('pdf')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                mode === 'pdf' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              <FileText className="w-3.5 h-3.5" /> PDF Preview
            </button>
            <button
              type="button"
              onClick={() => setMode('summary')}
              className={`inline-flex items-center gap-1.5 rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                mode === 'summary' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-700'
              }`}
            >
              <Eye className="w-3.5 h-3.5" /> Summary View
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {pdfUrl && (
              <a
                href={pdfUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-lg border border-slate-300 bg-white text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                <ExternalLink className="w-3.5 h-3.5" /> Open Tab
              </a>
            )}
            {canDownload && (
              <Button size="sm" variant="secondary" icon={Download} onClick={handleDownload}>
                Download PDF
              </Button>
            )}
            {canSend && onSendClick && invData && !['draft', 'cancelled'].includes(invData.status) && (
              <Button size="sm" icon={Send} onClick={() => onSendClick(invData)}>
                Send Invoice
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={onClose}>
              Close
            </Button>
          </div>
        </div>
      }
    >
      {loading ? (
        <div className="h-[62vh] flex flex-col items-center justify-center gap-2 text-slate-500 text-sm">
          <div className="w-7 h-7 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin" />
          Generating invoice PDF preview...
        </div>
      ) : error ? (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</div>
      ) : mode === 'pdf' && pdfUrl ? (
        <div className="rounded-xl border border-slate-200 overflow-hidden bg-slate-100 h-[66vh]">
          <iframe
            src={pdfUrl}
            title={`Invoice ${invData?.invoiceNumber || ''} PDF`}
            className="w-full h-full border-0"
          />
        </div>
      ) : invData ? (
        <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5 max-h-[66vh] overflow-y-auto">
          <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-teal-700">Invoice</p>
              <h2 className="text-2xl font-bold text-slate-900 mt-0.5">{invData.invoiceNumber}</h2>
              <div className="mt-1.5"><InvoiceStatusBadge status={invData.status} /></div>
            </div>
            <div className="text-right text-xs text-slate-600 space-y-1">
              <p><span className="text-slate-400">Issue Date:</span> <strong>{formatDate(invData.issueDate)}</strong></p>
              <p><span className="text-slate-400">Due Date:</span> <strong>{formatDate(invData.dueDate)}</strong></p>
              <p className="text-base font-bold text-teal-700 pt-1">
                Balance Due: {formatCurrency(invData.balanceDue, invData.currency)}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <div>
              <p className="font-semibold uppercase tracking-wide text-slate-400 mb-1">Bill To</p>
              <p className="font-bold text-slate-900 text-sm">{invData.clientContact?.name || invData.clientId?.name || 'Client'}</p>
              {invData.clientContact?.companyName && <p className="text-slate-600">{invData.clientContact.companyName}</p>}
              {invData.clientContact?.email && <p className="text-slate-600">{invData.clientContact.email}</p>}
              {invData.clientContact?.phone && <p className="text-slate-600">{invData.clientContact.phone}</p>}
              {invData.billingAddress && <p className="text-slate-500 mt-1 whitespace-pre-wrap">{invData.billingAddress}</p>}
            </div>
          </div>

          <div className="overflow-x-auto border border-slate-200 rounded-lg">
            <table className="min-w-full text-xs divide-y divide-slate-200">
              <thead className="bg-slate-50">
                <tr>
                  <th className="px-3 py-2 text-left font-semibold text-slate-600">Item</th>
                  <th className="px-3 py-2 text-right font-semibold text-slate-600">Qty</th>
                  <th className="px-3 py-2 text-right font-semibold text-slate-600">Unit Price</th>
                  <th className="px-3 py-2 text-right font-semibold text-slate-600">Tax</th>
                  <th className="px-3 py-2 text-right font-semibold text-slate-600">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {(invData.lineItems || []).map((item, idx) => (
                  <tr key={idx}>
                    <td className="px-3 py-2 font-medium text-slate-900">{item.name}</td>
                    <td className="px-3 py-2 text-right">{item.quantity} {item.unit}</td>
                    <td className="px-3 py-2 text-right">{formatCurrency(item.unitPrice, invData.currency)}</td>
                    <td className="px-3 py-2 text-right">{item.taxRate}%</td>
                    <td className="px-3 py-2 text-right font-semibold">{formatCurrency(item.lineTotal, invData.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="ml-auto max-w-xs space-y-1 text-xs">
            <div className="flex justify-between"><span>Subtotal</span><span>{formatCurrency(invData.subtotal, invData.currency)}</span></div>
            {invData.discountTotal > 0 && <div className="flex justify-between text-emerald-700"><span>Discounts</span><span>- {formatCurrency(invData.discountTotal, invData.currency)}</span></div>}
            <div className="flex justify-between"><span>Tax ({invData.taxMode})</span><span>{formatCurrency(invData.taxTotal, invData.currency)}</span></div>
            {invData.additionalCharges > 0 && <div className="flex justify-between"><span>Additional Charges</span><span>{formatCurrency(invData.additionalCharges, invData.currency)}</span></div>}
            <div className="flex justify-between font-bold text-slate-900 border-t border-slate-200 pt-1.5"><span>Grand Total</span><span>{formatCurrency(invData.grandTotal, invData.currency)}</span></div>
            {invData.creditTotal > 0 && <div className="flex justify-between text-amber-700"><span>Billing Adjustments</span><span>- {formatCurrency(invData.creditTotal, invData.currency)}</span></div>}
            <div className="flex justify-between text-emerald-700"><span>Amount Paid</span><span>{formatCurrency(invData.amountPaid, invData.currency)}</span></div>
            <div className="flex justify-between text-sm font-bold text-teal-700 border-t border-slate-200 pt-1.5"><span>Balance Due</span><span>{formatCurrency(invData.balanceDue, invData.currency)}</span></div>
          </div>
        </div>
      ) : null}
    </Modal>
  );
}
