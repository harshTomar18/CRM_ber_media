import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useParams, useNavigate, Link } from 'react-router-dom';
import { ArrowLeft, CheckCircle2, XCircle, RotateCcw, Download, Send } from 'lucide-react';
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
import { formatCurrency, formatDate, formatDateTime, extractErrorMessage } from '../../../utils/format';
import { formatInvoiceStatus, formatPaymentStatus } from '../../../utils/labels';

export function PaymentDetailPage({ basePath, invoicesBasePath }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const { hasPermission } = useAuth();
  const toast = useToast();

  const canVerify = hasPermission('payments.verify');
  const canRefund = hasPermission('payments.refund');
  const canReceipt = hasPermission('payments.download_receipt');

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const [refundModal, setRefundModal] = useState({ open: false, amount: '', reason: '' });
  const [failModal, setFailModal] = useState({ open: false, action: 'fail', reason: '' });
  const refundKeyRef = useRef('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data: res } = await apiClient.get(`/payments/${id}`);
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

  const handleVerify = async (action, reason = '') => {
    setBusy(true);
    try {
      await apiClient.post(`/payments/${id}/verify`, { action, reason });
      toast.success(`Payment updated (${action})`);
      setFailModal({ open: false, action: 'fail', reason: '' });
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRefund = async () => {
    setBusy(true);
    try {
      await apiClient.post(`/payments/${id}/refund`, {
        amount: Number(refundModal.amount),
        reason: refundModal.reason.trim(),
        idempotencyKey: refundKeyRef.current || `ref:${id}:${refundModal.amount}`,
      });
      toast.success('Refund recorded');
      setRefundModal({ open: false, amount: '', reason: '' });
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadReceipt = async () => {
    try {
      const res = await apiClient.get(`/payments/${id}/receipt`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `${data.receipt?.receiptNumber || data.payment.paymentNumber}.pdf`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleSendReceipt = async () => {
    setBusy(true);
    try {
      await apiClient.post(`/payments/${id}/receipt/send`, {});
      toast.success('Receipt email queued via Email Center');
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (loading) return <PageLoader />;
  if (error) return <ErrorBanner message={error} onRetry={load} />;
  if (!data?.payment) return null;

  const { payment: p, allocations = [], refunds = [], receipt } = data;
  const refundable = Math.max(0, Number(p.amount) - Number(p.refundedAmount || 0));

  return (
    <div className="space-y-6">
      <PageHeader
        stacked
        breadcrumb={
          <Link to={basePath} className="inline-flex items-center gap-1.5 text-indigo-600 hover:text-indigo-700 font-medium whitespace-nowrap">
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" /> Back to Payments
          </Link>
        }
        title={p.paymentNumber}
        description={`Status: ${formatPaymentStatus(p.status)} · ${formatDate(p.paymentDate)}`}
        actions={
          <>
            {p.status === 'pending_verification' && canVerify && (
              <>
                <Button size="sm" icon={CheckCircle2} loading={busy} onClick={() => handleVerify('complete')}>Confirm Payment</Button>
                <Button size="sm" variant="danger" icon={XCircle} onClick={() => setFailModal({ open: true, action: 'fail', reason: '' })}>Mark Failed</Button>
              </>
            )}
            {p.status === 'completed' && canVerify && (
              <Button size="sm" variant="secondary" icon={RotateCcw} onClick={() => setFailModal({ open: true, action: 'reverse', reason: '' })}>Reverse</Button>
            )}
            {['completed', 'refunded'].includes(p.status) && canReceipt && (
              <>
                <Button size="sm" variant="secondary" icon={Download} onClick={handleDownloadReceipt}>Receipt PDF</Button>
                <Button size="sm" variant="secondary" icon={Send} loading={busy} onClick={handleSendReceipt}>Email Receipt</Button>
              </>
            )}
            {['completed', 'refunded'].includes(p.status) && refundable > 0 && canRefund && (
              <Button size="sm" variant="danger" icon={RotateCcw} onClick={() => { refundKeyRef.current = crypto.randomUUID(); setRefundModal({ open: true, amount: '', reason: '' }); }}>
                Refund Payment
              </Button>
            )}
          </>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <SectionCard title="Payment Summary">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
              <div>
                <p className="text-slate-400">Amount</p>
                <p className="text-lg font-bold text-slate-900">{formatCurrency(p.amount, p.currency)}</p>
              </div>
              <div>
                <p className="text-slate-400">Refunded</p>
                <p className="text-lg font-bold text-rose-700">{formatCurrency(p.refundedAmount || 0, p.currency)}</p>
              </div>
              <div>
                <p className="text-slate-400">Method</p>
                <p className="font-semibold capitalize mt-1">{String(p.method).replace(/_/g, ' ')}</p>
              </div>
              <div>
                <p className="text-slate-400">Reference #</p>
                <p className="font-semibold mt-1">{p.referenceNumber || '—'}</p>
              </div>
            </div>
            {p.notes && <p className="mt-4 text-xs text-slate-600">{p.notes}</p>}
            {p.failureReason && (
              <div className="mt-4 rounded-lg bg-rose-50 border border-rose-200 p-3 text-xs text-rose-800">
                <strong>Reason:</strong> {p.failureReason}
              </div>
            )}
          </SectionCard>

          <SectionCard title="Payment Distribution">
            {allocations.length === 0 ? (
              <p className="text-xs text-slate-500">Not assigned to any invoice yet.</p>
            ) : (
              <ul className="space-y-2 text-xs">
                {allocations.map((a) => (
                  <li key={a._id} className="flex items-center justify-between border border-slate-200 rounded-lg p-3">
                    <div>
                      <Link to={`${invoicesBasePath}/${a.invoiceId?._id}`} className="font-bold text-indigo-600 hover:underline">
                        {a.invoiceId?.invoiceNumber}
                      </Link>
                      <p className="text-[10px] text-slate-400">Invoice status: {formatInvoiceStatus(a.invoiceId?.status)}</p>
                    </div>
                    <span className="font-bold">{formatCurrency(a.amount, a.currency)}</span>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        </div>

        <div className="space-y-6">
          <SectionCard title="Audit Metadata">
            <div className="space-y-2 text-xs text-slate-700">
              <div className="flex justify-between"><span>Receipt #</span><span className="font-semibold">{receipt?.receiptNumber || 'Not issued yet'}</span></div>
              <div className="flex justify-between"><span>Recorded By</span><span>{p.recordedBy?.name || '—'}</span></div>
              <div className="flex justify-between"><span>Verified By</span><span>{p.verifiedBy?.name || '—'}</span></div>
              <div className="flex justify-between"><span>Verified At</span><span>{p.verifiedAt ? formatDateTime(p.verifiedAt) : '—'}</span></div>
            </div>
          </SectionCard>

          <SectionCard title="Refund History">
            {refunds.length === 0 ? (
              <p className="text-xs text-slate-500">No refunds issued.</p>
            ) : (
              <ul className="space-y-2 text-xs">
                {refunds.map((rf) => (
                  <li key={rf._id} className="rounded-lg bg-purple-50 border border-purple-200 p-2.5">
                    <div className="flex justify-between font-bold text-purple-900">
                      <span>{rf.refundNumber}</span>
                      <span>{formatCurrency(rf.amount, rf.currency)}</span>
                    </div>
                    <p className="text-purple-800 mt-0.5">{rf.reason}</p>
                    <p className="text-[10px] text-purple-600 mt-0.5">{rf.createdBy?.name} · {formatDateTime(rf.createdAt)}</p>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        </div>
      </div>

      <Modal
        open={refundModal.open}
        onClose={() => setRefundModal({ open: false, amount: '', reason: '' })}
        title="Refund Payment"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setRefundModal({ open: false, amount: '', reason: '' })}>Cancel</Button>
            <Button variant="danger" loading={busy} onClick={handleRefund}>Confirm Refund</Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-xs text-slate-600">Original completed payment records are never deleted. Refundable balance: <strong>{formatCurrency(refundable, p.currency)}</strong>.</p>
          <Input label="Refund Amount" type="number" step="0.01" required value={refundModal.amount} onChange={(e) => setRefundModal((m) => ({ ...m, amount: e.target.value }))} />
          <Textarea label="Reason" required rows={3} value={refundModal.reason} onChange={(e) => setRefundModal((m) => ({ ...m, reason: e.target.value }))} />
        </div>
      </Modal>

      <Modal
        open={failModal.open}
        onClose={() => setFailModal({ open: false, action: 'fail', reason: '' })}
        title={failModal.action === 'reverse' ? 'Reverse Payment' : 'Mark Payment Failed'}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setFailModal({ open: false, action: 'fail', reason: '' })}>Cancel</Button>
            <Button variant="danger" loading={busy} onClick={() => handleVerify(failModal.action, failModal.reason)}>Confirm</Button>
          </>
        }
      >
        <Textarea label="Reason" rows={3} value={failModal.reason} onChange={(e) => setFailModal((m) => ({ ...m, reason: e.target.value }))} />
      </Modal>
    </div>
  );
}
