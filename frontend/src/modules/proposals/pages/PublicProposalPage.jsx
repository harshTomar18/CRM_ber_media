import React, { useEffect, useState, useCallback } from 'react';
import { useParams } from 'react-router-dom';
import axios from 'axios';
import { Download, CheckCircle2, XCircle, MessageSquare } from 'lucide-react';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Textarea } from '../../../components/ui/Textarea';
import { Modal } from '../../../components/modals/Modal';
import { ProposalStatusBadge } from '../components/ProposalStatusBadge';
import { DocumentLetterhead } from '../components/DocumentLetterhead';
import { formatDate } from '../../../utils/format';

export function PublicProposalPage() {
  const { token } = useParams();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [modal, setModal] = useState({ open: false, decision: 'accepted', clientName: '', clientEmail: '', notes: '' });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data: res } = await axios.get(`/api/public/proposals/${token}`);
      setData(res.data);
    } catch (err) {
      setError(err?.response?.data?.message || 'This proposal link is invalid or has expired.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    load();
  }, [load]);

  const submitDecision = async () => {
    setBusy(true);
    try {
      const endpoint = modal.decision === 'accepted' ? 'accept' : modal.decision === 'rejected' ? 'reject' : 'request-changes';
      await axios.post(`/api/public/proposals/${token}/${endpoint}`, {
        clientName: modal.clientName,
        clientEmail: modal.clientEmail,
        notes: modal.notes,
      });
      setMessage(`Thank you — your response (${modal.decision.replace('_', ' ')}) has been recorded.`);
      setModal({ open: false, decision: 'accepted', clientName: '', clientEmail: '', notes: '' });
      load();
    } catch (err) {
      setError(err?.response?.data?.message || 'Could not record your response.');
    } finally {
      setBusy(false);
    }
  };

  if (loading) {
    return <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6 text-sm text-slate-500">Loading proposal...</div>;
  }

  if (error && !data) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-6">
        <div className="max-w-md w-full rounded-2xl border border-red-200 bg-white p-8 text-center shadow-sm">
          <XCircle className="w-10 h-10 text-red-500 mx-auto mb-3" />
          <h1 className="text-lg font-bold text-slate-900">Link Unavailable</h1>
          <p className="text-sm text-slate-600 mt-1">{error}</p>
        </div>
      </div>
    );
  }

  const { proposal: p, company } = data;

  return (
    <div className="min-h-screen bg-slate-100 py-8 px-4">
      <div className="max-w-4xl mx-auto space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 bg-white rounded-xl border border-slate-200 px-4 py-3 shadow-xs">
          <div className="flex flex-wrap items-center gap-2.5 text-xs text-slate-500">
            <ProposalStatusBadge status={p.status} />
            <span className="font-semibold text-slate-700">{p.proposalNumber} &middot; v{p.versionNumber}</span>
            <span>Issued: {formatDate(p.issueDate)}</span>
          </div>
          <a
            href={`/api/public/proposals/${token}/pdf`}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Download className="w-3.5 h-3.5" /> Download PDF
          </a>
        </div>

        {message && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            {message}
          </div>
        )}

        <DocumentLetterhead docType="PROPOSAL" doc={p} company={company} versionNumber={p.versionNumber}>
          {p.status !== 'accepted' && p.status !== 'rejected' && (
            <div className="flex flex-wrap items-center justify-end gap-3 pt-6 border-t border-slate-200">
              <Button variant="secondary" icon={MessageSquare} onClick={() => setModal({ open: true, decision: 'changes_requested', clientName: '', clientEmail: '', notes: '' })}>
                Request Changes
              </Button>
              <Button variant="danger" icon={XCircle} onClick={() => setModal({ open: true, decision: 'rejected', clientName: '', clientEmail: '', notes: '' })}>
                Decline
              </Button>
              <Button icon={CheckCircle2} onClick={() => setModal({ open: true, decision: 'accepted', clientName: '', clientEmail: '', notes: '' })}>
                Accept Proposal
              </Button>
            </div>
          )}
        </DocumentLetterhead>
      </div>

      <Modal
        open={modal.open}
        onClose={() => setModal((m) => ({ ...m, open: false }))}
        title={modal.decision === 'accepted' ? 'Accept Proposal' : modal.decision === 'rejected' ? 'Decline Proposal' : 'Request Changes'}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setModal((m) => ({ ...m, open: false }))}>Cancel</Button>
            <Button variant={modal.decision === 'rejected' ? 'danger' : 'primary'} loading={busy} onClick={submitDecision}>Submit Response</Button>
          </>
        }
      >
        <div className="space-y-3">
          <Input label="Your Full Name" required value={modal.clientName} onChange={(e) => setModal((m) => ({ ...m, clientName: e.target.value }))} />
          <Input label="Your Email" type="email" value={modal.clientEmail} onChange={(e) => setModal((m) => ({ ...m, clientEmail: e.target.value }))} />
          <Textarea label="Notes / Comments" required={modal.decision !== 'accepted'} rows={3} value={modal.notes} onChange={(e) => setModal((m) => ({ ...m, notes: e.target.value }))} />
        </div>
      </Modal>
    </div>
  );
}
