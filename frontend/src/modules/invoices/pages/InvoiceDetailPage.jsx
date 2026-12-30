import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { ArrowLeft, Download, Send, Edit2, CheckCircle2, Ban, FileMinus, CreditCard, Eye } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useToast } from '../../../app/providers/ToastProvider';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SectionCard } from '../../../components/ui/Card';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Textarea } from '../../../components/ui/Textarea';
import { Modal } from '../../../components/modals/Modal';
import { PageLoader } from '../../../components/feedback/LoadingSkeleton';
import { ErrorBanner } from '../../../components/feedback/ErrorBanner';
import { InvoiceStatusBadge } from '../components/InvoiceStatusBadge';
import { InvoicePreviewModal } from '../components/InvoicePreviewModal';
import { SendInvoiceModal } from '../components/SendInvoiceModal';
import { formatCurrency, formatDate, formatDateTime, extractErrorMessage } from '../../../utils/format';
import { formatPaymentStatus } from '../../../utils/labels';

export function InvoiceDetailPage({ basePath, paymentsBasePath }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const toast = useToast();

  const canEdit = hasPermission('invoices.edit');
  const canApprove = hasPermission('invoices.approve');
  const canSend = hasPermission('invoices.send');
  const canDownload = hasPermission('invoices.download');
  const canCancel = hasPermission('invoices.cancel');
  const canCreditNote = hasPermission('invoices.create_credit_note');
  const canRecordPayment = hasPermission('payments.record');

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const [cancelModal, setCancelModal] = useState({ open: false, reason: '' });
  const [cnModal, setCnModal] = useState({ open: false, amount: '', reason: '' });
  const [previewOpen, setPreviewOpen] = useState(false);
  const [sendOpen, setSendOpen] = useState(false);
  const cnKeyRef = useRef('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data: res } = await apiClient.get(`/invoices/${id}`);
      setData(res.data);
    } catch (err) {
      if (err?.response?.status === 403 || err?.response?.status === 404) {
        toast.error(extractErrorMessage(err));
        navigate(basePath, { replace: true });
        return;
      }
      setError(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [id, basePath, navigate, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const handleDownloadPdf = async () => {
    try {
      const res = await apiClient.get(`/invoices/${id}/pdf`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `${data.invoice.invoiceNumber}.pdf`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleIssue = async () => {
    setBusy(true);
    try {
      await apiClient.post(`/invoices/${id}/issue`);
      toast.success('Invoice finalized and locked');
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCancel = async () => {
    if (cancelModal.reason.trim().length < 3) return toast.error('Provide a cancellation reason');
    setBusy(true);
    try {
      await apiClient.post(`/invoices/${id}/cancel`, { reason: cancelModal.reason.trim() });
      toast.success('Invoice cancelled');
      setCancelModal({ open: false, reason: '' });
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleCreditNote = async () => {
    setBusy(true);
    try {
      await apiClient.post(`/invoices/${id}/credit-notes`, {
        amount: Number(cnModal.amount),
        reason: cnModal.reason.trim(),
        idempotencyKey: cnKeyRef.current || `cn:${id}:${cnModal.amount}`,
      });
      toast.success('Billing adjustment created');
      setCnModal({ open: false, amount: '', reason: '' });
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <PageLoader />;
  if (error) return <ErrorBanner message={error} onRetry={load} />;
  if (!data?.invoice) return null;

  const { invoice: inv, creditNotes = [], allocations = [] } = data;
  const isDraft = inv.status === 'draft';
  const isFinal = !['draft', 'cancelled'].includes(inv.status);

  return (
    <div className="space-y-6">
      <PageHeader
        stacked
        breadcrumb={
          <Link to={basePath} className="inline-flex items-center gap-1.5 text-indigo-600 hover:text-indigo-700 font-medium whitespace-nowrap">
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" /> Back to Invoices
          </Link>
        }
        title={inv.invoiceNumber}
        badge={<InvoiceStatusBadge status={inv.status} />}
        description={`Client: ${inv.clientContact?.name || inv.clientId?.name || '—'} · Website: ${inv.websiteId?.name || '—'}`}
        actions={
          <>
            {canDownload && <Button size="sm" variant="secondary" icon={Eye} onClick={() => setPreviewOpen(true)}>Preview</Button>}
            {canDownload && <Button size="sm" variant="secondary" icon={Download} onClick={handleDownloadPdf}>Download PDF</Button>}
            {isDraft && canEdit && <Button size="sm" variant="secondary" icon={Edit2} onClick={() => navigate(`${basePath}/${inv._id}/edit`)}>Edit Draft</Button>}
            {isDraft && canApprove && <Button size="sm" icon={CheckCircle2} loading={busy} onClick={handleIssue}>Finalize Invoice</Button>}
            {isFinal && canSend && (
              <Button size="sm" variant="secondary" icon={Send} onClick={() => setSendOpen(true)}>
                Send Invoice
              </Button>
            )}
            {isFinal && inv.balanceDue > 0 && canRecordPayment && (
              <Button size="sm" icon={CreditCard} onClick={() => navigate(`${paymentsBasePath}/record?invoiceId=${inv._id}`)}>
                Add Payment
              </Button>
            )}
            {isFinal && inv.balanceDue > 0 && canCreditNote && (
              <Button size="sm" variant="secondary" icon={FileMinus} onClick={() => { cnKeyRef.current = crypto.randomUUID(); setCnModal({ open: true, amount: '', reason: '' }); }}>
                Create Billing Adjustment
              </Button>
            )}
            {inv.status !== 'cancelled' && inv.amountPaid === 0 && canCancel && (
              <Button size="sm" variant="danger" icon={Ban} onClick={() => setCancelModal({ open: true, reason: '' })}>Cancel</Button>
            )}
          </>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <SectionCard title="Line Items & Totals">
            <div className="overflow-x-auto border rounded-lg border-slate-200">
              <table className="min-w-full text-xs divide-y divide-slate-200">
                <thead className="bg-slate-50">
                  <tr>
                    <th className="px-3 py-2 text-left font-semibold text-slate-600">Item</th>
                    <th className="px-3 py-2 text-right font-semibold text-slate-600">Qty</th>
                    <th className="px-3 py-2 text-right font-semibold text-slate-600">Unit Price</th>
                    <th className="px-3 py-2 text-right font-semibold text-slate-600">Tax</th>
                    <th className="px-3 py-2 text-right font-semibold text-slate-600">Line Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {(inv.lineItems || []).map((item, idx) => (
                    <tr key={idx}>
                      <td className="px-3 py-2 font-medium text-slate-900">{item.name}</td>
                      <td className="px-3 py-2 text-right">{item.quantity} {item.unit}</td>
                      <td className="px-3 py-2 text-right">{formatCurrency(item.unitPrice, inv.currency)}</td>
                      <td className="px-3 py-2 text-right">{item.taxRate}%</td>
                      <td className="px-3 py-2 text-right font-semibold">{formatCurrency(item.lineTotal, inv.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-4 ml-auto max-w-xs space-y-1 text-xs">
              <div className="flex justify-between"><span>Subtotal</span><span>{formatCurrency(inv.subtotal, inv.currency)}</span></div>
              {inv.discountTotal > 0 && <div className="flex justify-between text-emerald-700"><span>Discounts</span><span>- {formatCurrency(inv.discountTotal, inv.currency)}</span></div>}
              <div className="flex justify-between"><span>Tax ({inv.taxMode})</span><span>{formatCurrency(inv.taxTotal, inv.currency)}</span></div>
              {inv.additionalCharges > 0 && <div className="flex justify-between"><span>Additional Charges</span><span>{formatCurrency(inv.additionalCharges, inv.currency)}</span></div>}
              <div className="flex justify-between font-bold text-slate-900 border-t border-slate-200 pt-1.5"><span>Grand Total</span><span>{formatCurrency(inv.grandTotal, inv.currency)}</span></div>
              {inv.creditTotal > 0 && <div className="flex justify-between text-amber-700"><span>Billing Adjustments</span><span>- {formatCurrency(inv.creditTotal, inv.currency)}</span></div>}
              <div className="flex justify-between text-emerald-700 font-semibold"><span>Amount Paid</span><span>{formatCurrency(inv.amountPaid, inv.currency)}</span></div>
              <div className="flex justify-between text-sm font-bold text-indigo-700 border-t border-slate-200 pt-1.5"><span>Balance Due</span><span>{formatCurrency(inv.balanceDue, inv.currency)}</span></div>
            </div>
          </SectionCard>

          <SectionCard title="Payment History">
            {allocations.length === 0 ? (
              <p className="text-xs text-slate-500">No payments allocated to this invoice yet.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="min-w-full text-xs divide-y divide-slate-200">
                  <thead className="bg-slate-50">
                    <tr>
                      <th className="px-3 py-2 text-left font-semibold text-slate-600">Payment #</th>
                      <th className="px-3 py-2 text-left font-semibold text-slate-600">Method</th>
                      <th className="px-3 py-2 text-left font-semibold text-slate-600">Status</th>
                      <th className="px-3 py-2 text-right font-semibold text-slate-600">Allocated</th>
                      <th className="px-3 py-2 text-left font-semibold text-slate-600">Date</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {allocations.map((a) => (
                      <tr key={a._id}>
                        <td className="px-3 py-2 font-semibold text-indigo-600">
                          <Link to={`${paymentsBasePath}/${a.paymentId?._id}`}>{a.paymentId?.paymentNumber || '—'}</Link>
                        </td>
                        <td className="px-3 py-2 capitalize">{String(a.paymentId?.method || '').replace(/_/g, ' ')}</td>
                        <td className="px-3 py-2">{formatPaymentStatus(a.paymentId?.status)}</td>
                        <td className="px-3 py-2 text-right font-semibold">{formatCurrency(a.amount, a.currency)}</td>
                        <td className="px-3 py-2 text-slate-500">{formatDate(a.paymentId?.paymentDate)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </SectionCard>
        </div>

        <div className="space-y-6">
          <SectionCard title="Invoice Details">
            <div className="space-y-2 text-xs text-slate-700">
              <div className="flex justify-between"><span>Issue Date</span><span>{formatDate(inv.issueDate)}</span></div>
              <div className="flex justify-between"><span>Due Date</span><span>{formatDate(inv.dueDate)}</span></div>
              <div className="flex justify-between"><span>Issued At</span><span>{inv.issuedAt ? formatDateTime(inv.issuedAt) : '—'}</span></div>
              <div className="flex justify-between"><span>Sent At</span><span>{inv.sentAt ? formatDateTime(inv.sentAt) : '—'}</span></div>
              <div className="flex justify-between"><span>Deal</span><span>{inv.dealId?.dealNumber || '—'}</span></div>
              <div className="flex justify-between"><span>Proposal</span><span>{inv.proposalId?.proposalNumber || '—'}</span></div>
              <div className="flex justify-between"><span>Owner</span><span>{inv.ownerId?.name || '—'}</span></div>
            </div>
            {inv.cancelReason && (
              <div className="mt-3 rounded-lg bg-slate-100 p-2.5 text-xs text-slate-700">
                <strong>Cancel Reason:</strong> {inv.cancelReason}
              </div>
            )}
          </SectionCard>

          {creditNotes.length > 0 && (
            <SectionCard title="Billing Adjustments">
              <ul className="space-y-2 text-xs">
                {creditNotes.map((cn) => (
                  <li key={cn._id} className="rounded-lg border border-amber-200 bg-amber-50 p-2.5">
                    <div className="flex justify-between font-bold text-amber-900">
                      <span>{cn.creditNoteNumber}</span>
                      <span>- {formatCurrency(cn.amount, cn.currency)}</span>
                    </div>
                    <p className="text-amber-800 mt-0.5">{cn.reason}</p>
                    <p className="text-[10px] text-amber-700 mt-0.5">{formatDateTime(cn.createdAt)}</p>
                  </li>
                ))}
              </ul>
            </SectionCard>
          )}

          {inv.internalNotes && (
            <SectionCard title="Internal Notes" subtitle="Excluded from PDF & emails">
              <p className="text-xs text-slate-700 whitespace-pre-wrap">{inv.internalNotes}</p>
            </SectionCard>
          )}
        </div>
      </div>

      <Modal
        open={cancelModal.open}
        onClose={() => setCancelModal({ open: false, reason: '' })}
        title="Cancel Invoice"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCancelModal({ open: false, reason: '' })}>Back</Button>
            <Button variant="danger" loading={busy} onClick={handleCancel}>Confirm Cancel</Button>
          </>
        }
      >
        <p className="text-xs text-slate-600 mb-3">Cancelled invoice numbers are never reused and full history is retained.</p>
        <Textarea label="Reason" required rows={3} value={cancelModal.reason} onChange={(e) => setCancelModal((m) => ({ ...m, reason: e.target.value }))} />
      </Modal>

      <Modal
        open={cnModal.open}
        onClose={() => setCnModal({ open: false, amount: '', reason: '' })}
        title="Create Billing Adjustment"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setCnModal({ open: false, amount: '', reason: '' })}>Cancel</Button>
            <Button loading={busy} onClick={handleCreditNote}>Create Adjustment</Button>
          </>
        }
      >
        <div className="space-y-3">
          <Input label={`Amount (Max ${formatCurrency(inv.balanceDue, inv.currency)})`} type="number" step="0.01" required value={cnModal.amount} onChange={(e) => setCnModal((m) => ({ ...m, amount: e.target.value }))} />
          <Textarea label="Reason" required rows={3} value={cnModal.reason} onChange={(e) => setCnModal((m) => ({ ...m, reason: e.target.value }))} />
        </div>
      </Modal>

      <InvoicePreviewModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        invoiceId={inv._id}
        invoice={inv}
        canDownload={canDownload}
        canSend={canSend}
        onSendClick={() => {
          setPreviewOpen(false);
          setSendOpen(true);
        }}
      />

      <SendInvoiceModal
        open={sendOpen}
        onClose={() => setSendOpen(false)}
        invoice={inv}
        onSent={() => load()}
      />
    </div>
  );
}
