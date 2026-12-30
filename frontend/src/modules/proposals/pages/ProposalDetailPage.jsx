import React, { useEffect, useState, useCallback } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { ArrowLeft, Download, Send, Copy, Check, X, GitBranch, Edit2, Link2Off, Briefcase, Receipt, FileText, Save } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useToast } from '../../../app/providers/ToastProvider';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SectionCard } from '../../../components/ui/Card';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Select } from '../../../components/ui/Select';
import { Textarea } from '../../../components/ui/Textarea';
import { Modal } from '../../../components/modals/Modal';
import { PageLoader } from '../../../components/feedback/LoadingSkeleton';
import { ErrorBanner } from '../../../components/feedback/ErrorBanner';
import { ProposalStatusBadge } from '../components/ProposalStatusBadge';
import { DocumentLetterhead, editableTextToHtml } from '../components/DocumentLetterhead';
import { formatDate, formatDateTime, extractErrorMessage } from '../../../utils/format';
import { htmlToReadableLines, plainLinesToHtml, resolveDocumentVariables } from '../../../utils/resolveTemplate';

export function ProposalDetailPage({ basePath, dealsBasePath = null, invoicesBasePath = null }) {
  const { id } = useParams();
  const navigate = useNavigate();
  const { user, hasPermission } = useAuth();
  const toast = useToast();
  const isAdmin = user?.role === 'ADMIN';
  const canApprove = hasPermission('proposals:approve');
  const canCreateDeal = hasPermission('deals.create');
  const canCreateInvoice = hasPermission('invoices.create');

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const [rejectModal, setRejectModal] = useState({ open: false, mode: 'reject', comment: '' });
  const [sendModal, setSendModal] = useState({ open: false, to: '', emailTemplateId: '', subject: '', bodyText: '' });
  const [emailTemplates, setEmailTemplates] = useState([]);
  const [shareUrl, setShareUrl] = useState('');
  const [previewMode, setPreviewMode] = useState('template');
  const [pdfBlobUrl, setPdfBlobUrl] = useState('');
  const [pdfLoading, setPdfLoading] = useState(false);
  const [inlineEditing, setInlineEditing] = useState(false);
  const [inlineDraft, setInlineDraft] = useState(null);
  const [inlineCompanyDraft, setInlineCompanyDraft] = useState(null);
  const [inlineSaving, setInlineSaving] = useState(false);

  useEffect(() => {
    if (previewMode !== 'pdf' || !id) return undefined;
    let active = true;
    let url = '';
    setPdfLoading(true);
    apiClient
      .get(`/proposals/${id}/pdf?inline=true`, { responseType: 'blob' })
      .then((res) => {
        if (!active) return;
        url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
        setPdfBlobUrl(url);
      })
      .catch((err) => {
        if (active) toast.error(extractErrorMessage(err, 'Could not load PDF preview'));
      })
      .finally(() => {
        if (active) setPdfLoading(false);
      });
    return () => {
      active = false;
      if (url) window.URL.revokeObjectURL(url);
    };
  }, [previewMode, id, toast]);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data: res } = await apiClient.get(`/proposals/${id}`);
      setData(res.data);
    } catch (err) {
      const st = err?.response?.status;
      if (st === 403 || st === 404) {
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

  const act = async (fn, okMsg) => {
    setBusy(true);
    try {
      await fn();
      toast.success(okMsg);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadPdf = async (version = null) => {
    try {
      const q = version ? `?version=${version}` : '';
      const res = await apiClient.get(`/proposals/${id}/pdf${q}`, { responseType: 'blob' });
      const url = window.URL.createObjectURL(new Blob([res.data], { type: 'application/pdf' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `${data.proposal.proposalNumber}-v${version || data.proposal.currentVersion}.pdf`;
      a.click();
      window.URL.revokeObjectURL(url);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleSend = async () => {
    setBusy(true);
    try {
      const ctx = { doc: data?.proposal, company: data?.company };
      const finalSubject = resolveDocumentVariables(sendModal.subject.trim(), ctx);
      const finalBodyHtml = plainLinesToHtml(resolveDocumentVariables(sendModal.bodyText.trim(), ctx));
      const { data: res } = await apiClient.post(`/proposals/${id}/send`, {
        to: sendModal.to || undefined,
        emailTemplateId: sendModal.emailTemplateId || null,
        subject: finalSubject || undefined,
        bodyHtml: finalBodyHtml || undefined,
        portalBaseUrl: window.location.origin,
      });
      setShareUrl(res.data.shareUrl);
      setSendModal({ open: false, to: '', emailTemplateId: '', subject: '', bodyText: '' });
      toast.success('Proposal share link generated');
      if (res.data.emailResult?.status === 'not_sent') {
        toast.info(`Link created (email not sent: ${res.data.emailResult.error})`);
      }
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const handleDecision = async () => {
    if (!rejectModal.comment.trim()) return toast.error('Reason/comment is required');
    const path = rejectModal.mode === 'reject' ? 'reject' : 'request-changes';
    await act(
      () => apiClient.post(`/proposals/${id}/${path}`, { comment: rejectModal.comment.trim() }),
      rejectModal.mode === 'reject' ? 'Proposal rejected' : 'Changes requested'
    );
    setRejectModal({ open: false, mode: 'reject', comment: '' });
  };

  if (loading) return <PageLoader />;
  if (error) return <ErrorBanner message={error} onRetry={load} />;
  if (!data?.proposal) return null;

  const { proposal: p, versions = [], approvals = [], acceptances = [], comments = [], activities = [], company = null } = data;
  const canEdit = ['draft', 'changes_requested'].includes(p.status);
  const canSubmit = ['draft', 'changes_requested'].includes(p.status);
  const startInlineEdit = () => {
    setInlineDraft(JSON.parse(JSON.stringify(p)));
    setInlineCompanyDraft(JSON.parse(JSON.stringify(company || {})));
    setPreviewMode('template');
    setInlineEditing(true);
  };

  const cancelInlineEdit = () => {
    setInlineEditing(false);
    setInlineDraft(null);
    setInlineCompanyDraft(null);
  };

  const saveInlineEdit = async () => {
    if (!inlineDraft) return;
    if (!String(inlineDraft.title || '').trim()) {
      toast.error('Proposal title is required');
      return;
    }
    setInlineSaving(true);
    try {
      const payload = {
        title: String(inlineDraft.title).trim(),
        category: String(inlineDraft.category || 'General').trim(),
        issueDate: inlineDraft.issueDate ? String(inlineDraft.issueDate).slice(0, 10) : undefined,
        expiryDate: inlineDraft.expiryDate ? String(inlineDraft.expiryDate).slice(0, 10) : null,
        currency: inlineDraft.currency || 'USD',
        taxMode: inlineDraft.taxMode || 'exclusive',
        documentDiscountType: inlineDraft.documentDiscountType || 'none',
        documentDiscountValue: Math.max(0, Number(inlineDraft.documentDiscountValue) || 0),
        introduction: inlineDraft.introduction || '',
        additionalCharges: Number(inlineDraft.additionalCharges) || 0,
        paymentTerms: inlineDraft.paymentTerms || '',
        termsAndConditions: inlineDraft.termsAndConditions || '',
        additionalNotes: inlineDraft.additionalNotes || '',
        branding: {
          brandColor: inlineDraft.branding?.brandColor || '#4F46E5',
          logoUrl: inlineDraft.branding?.logoUrl || '',
          headerText: inlineDraft.branding?.headerText || '',
          footerText: inlineDraft.branding?.footerText || '',
          subtitle: inlineDraft.branding?.subtitle ?? '',
          preparedFor: inlineDraft.branding?.preparedFor ?? '',
          contactPerson: inlineDraft.branding?.contactPerson ?? '',
          contactInfo: inlineDraft.branding?.contactInfo ?? '',
          businessName: inlineDraft.branding?.businessName ?? '',
          acceptanceText: inlineDraft.branding?.acceptanceText ?? '',
        },
        lineItems: (inlineDraft.lineItems || [])
          .filter((i) => String(i.name || '').trim().length > 0)
          .map((i) => ({
            productServiceId: i.productServiceId || null,
            sku: i.sku || '',
            name: String(i.name).trim(),
            description: i.description || '',
            quantity: Math.max(0.01, Number(i.quantity) || 1),
            unit: i.unit || 'unit',
            unitPrice: Math.max(0, Number(i.unitPrice) || 0),
            discountType: i.discountType || 'none',
            discountValue: Math.max(0, Number(i.discountValue) || 0),
            taxRate: Math.min(100, Math.max(0, Number(i.taxRate) || 0)),
          })),
        sections: (inlineDraft.sections || []).map((s, idx) => ({
          key: String(s.key || `sec_${idx}`),
          type: String(s.type || 'custom'),
          title: String(s.title || 'Section').trim(),
          content: s.editText !== undefined ? editableTextToHtml(s.editText) : (s.content || ''),
          order: idx,
        })),
        changeSummary: 'Full template inline edit',
      };

      const reqs = [apiClient.patch(`/proposals/${p._id}`, payload)];
      if (isAdmin && inlineCompanyDraft && JSON.stringify(inlineCompanyDraft) !== JSON.stringify(company || {})) {
        reqs.push(
          apiClient.patch('/settings', {
            companyName: inlineCompanyDraft.companyName || '',
            companyEmail: inlineCompanyDraft.companyEmail || '',
            companyPhone: inlineCompanyDraft.companyPhone || '',
            companyWebsite: inlineCompanyDraft.companyWebsite || '',
            companyAddress: inlineCompanyDraft.companyAddress || '',
            bankBeneficiaryName: inlineCompanyDraft.bankBeneficiaryName || '',
            bankName: inlineCompanyDraft.bankName || '',
            bankAccountNumber: inlineCompanyDraft.bankAccountNumber || '',
            bankAccountType: inlineCompanyDraft.bankAccountType || '',
            bankIfscCode: inlineCompanyDraft.bankIfscCode || '',
            bankSwiftCode: inlineCompanyDraft.bankSwiftCode || '',
            billingEmail: inlineCompanyDraft.billingEmail || '',
            gstin: inlineCompanyDraft.gstin || '',
            signatoryName: inlineCompanyDraft.signatoryName || '',
            signatoryDesignation: inlineCompanyDraft.signatoryDesignation || '',
          })
        );
      }

      await Promise.all(reqs);
      toast.success('Proposal template updated & totals recalculated');
      setInlineEditing(false);
      setInlineDraft(null);
      setInlineCompanyDraft(null);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setInlineSaving(false);
    }
  };

  const canSend = (!p.requiresApproval && ['draft', 'approved', 'sent', 'viewed'].includes(p.status)) || ['approved', 'sent', 'viewed'].includes(p.status);

  return (
    <div className="space-y-6">
      <PageHeader
        stacked
        breadcrumb={
          <button type="button" onClick={() => navigate(basePath)} className="inline-flex items-center gap-1.5 text-indigo-600 hover:text-indigo-700 font-medium whitespace-nowrap cursor-pointer">
            <ArrowLeft className="w-3.5 h-3.5 shrink-0" /> Back to proposals
          </button>
        }
        title={`${p.proposalNumber} — ${p.title}`}
        badge={<ProposalStatusBadge status={p.status} />}
        description={`Version v${p.currentVersion} · Lead: ${p.leadId?.name || '—'} · Website: ${p.websiteId?.name || '—'}`}
        actions={
          <>
            <Button size="sm" variant="secondary" icon={Download} onClick={() => handleDownloadPdf()}>PDF</Button>
            {canEdit && <Button size="sm" variant="secondary" icon={Edit2} onClick={() => navigate(`${basePath}/${p._id}/edit`)}>Edit</Button>}
            {!canEdit && <Button size="sm" variant="secondary" icon={GitBranch} loading={busy} onClick={() => act(() => apiClient.post(`/proposals/${p._id}/versions`), 'New revision version created')}>New Version</Button>}
            <Button size="sm" variant="secondary" icon={Copy} loading={busy} onClick={() => act(async () => { const r = await apiClient.post(`/proposals/${p._id}/duplicate`); navigate(`${basePath}/${r.data.data.proposal._id}`); }, 'Proposal duplicated')}>Duplicate</Button>
            {canSubmit && <Button size="sm" loading={busy} onClick={() => act(() => apiClient.post(`/proposals/${p._id}/submit-approval`), 'Submitted for approval')}>Submit for Approval</Button>}
            {canApprove && p.status === 'pending_approval' && (
              <>
                <Button size="sm" icon={Check} loading={busy} onClick={() => act(() => apiClient.post(`/proposals/${p._id}/approve`), 'Proposal approved')}>Approve</Button>
                <Button size="sm" variant="secondary" onClick={() => setRejectModal({ open: true, mode: 'changes', comment: '' })}>Request Changes</Button>
                <Button size="sm" variant="danger" icon={X} onClick={() => setRejectModal({ open: true, mode: 'reject', comment: '' })}>Reject</Button>
              </>
            )}
            {canSend && (
              <Button
                size="sm"
                icon={Send}
                onClick={async () => {
                  setSendModal({
                    open: true,
                    to: p.leadId?.email || '',
                    emailTemplateId: '',
                    subject: `Proposal ${p.proposalNumber}: ${p.title}`,
                    bodyText: '',
                  });
                  try {
                    const { data: tRes } = await apiClient.get('/email-templates?isActive=true&limit=100');
                    const tpls = tRes?.data?.items || [];
                    tpls.sort((a, b) => (/proposal/i.test(a.category || a.name || '') ? 0 : 1) - (/proposal/i.test(b.category || b.name || '') ? 0 : 1));
                    setEmailTemplates(tpls);
                  } catch {
                    setEmailTemplates([]);
                  }
                }}
              >
                Send / Share
              </Button>
            )}
            {p.status === 'accepted' && canCreateDeal && dealsBasePath && (
              <Button
                size="sm"
                variant="secondary"
                icon={Briefcase}
                loading={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    const { data: res } = await apiClient.post(`/deals/from-proposal/${p._id}`);
                    toast.success(res.data.duplicate ? 'Opened existing linked deal' : 'Deal created from accepted proposal');
                    navigate(`${dealsBasePath}/${res.data.deal._id}`);
                  } catch (err) {
                    toast.error(extractErrorMessage(err));
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Add Sale
              </Button>
            )}
            {p.status === 'accepted' && canCreateInvoice && invoicesBasePath && (
              <Button size="sm" variant="secondary" icon={Receipt} onClick={() => navigate(`${invoicesBasePath}/new?proposalId=${p._id}`)}>
                Create Invoice
              </Button>
            )}
          </>
        }
      />

      {shareUrl && (
        <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs font-semibold text-indigo-900">Secure Client Portal Link</p>
            <code className="text-xs text-indigo-800 break-all">{shareUrl}</code>
          </div>
          <Button size="sm" variant="secondary" onClick={() => { navigator.clipboard.writeText(shareUrl); toast.success('Link copied'); }}>Copy Link</Button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 space-y-6">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div>
              <h2 className="text-sm font-semibold text-slate-900">Branded Proposal Preview</h2>
              <p className="text-xs text-slate-500">
                {inlineEditing
                  ? 'Inline edit mode ON — edit any highlighted row below, then click Save Changes.'
                  : canEdit
                  ? 'Draft proposal — enable Edit Inline to update rows directly inside the template.'
                  : 'Internal notes are never shown in client links or PDFs. Click New Version to edit sent/viewed proposals.'}
              </p>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {canEdit && !inlineEditing && (
                <Button size="sm" variant="secondary" icon={Edit2} onClick={startInlineEdit}>
                  Edit Inline
                </Button>
              )}
              {inlineEditing && (
                <>
                  <Button size="sm" variant="secondary" onClick={cancelInlineEdit} disabled={inlineSaving}>
                    Cancel
                  </Button>
                  <Button size="sm" icon={Save} loading={inlineSaving} onClick={saveInlineEdit}>
                    Save Changes
                  </Button>
                </>
              )}
              <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-xs font-medium">
                <button
                  type="button"
                  onClick={() => {
                    if (inlineEditing) cancelInlineEdit();
                    setPreviewMode('template');
                  }}
                  className={`px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
                    previewMode === 'template' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-700'
                  }`}
                >
                  Template View
                </button>
                <button
                  type="button"
                  onClick={() => {
                    if (inlineEditing) cancelInlineEdit();
                    setPreviewMode('pdf');
                  }}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md transition-colors cursor-pointer ${
                    previewMode === 'pdf' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-700'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" /> Exact PDF
                </button>
              </div>
            </div>
          </div>

          {previewMode === 'template' ? (
            <DocumentLetterhead
              docType="PROPOSAL"
              doc={inlineEditing ? inlineDraft : p}
              company={inlineEditing && isAdmin ? inlineCompanyDraft : company}
              versionNumber={p.currentVersion}
              editable={canEdit && inlineEditing}
              canEditCompany={isAdmin}
              onChange={setInlineDraft}
              onCompanyChange={setInlineCompanyDraft}
            />
          ) : (
            <div className="rounded-xl border border-slate-200 bg-slate-50 overflow-hidden h-[780px] flex items-center justify-center">
              {pdfLoading ? (
                <p className="text-sm text-slate-500">Rendering branded PDF…</p>
              ) : pdfBlobUrl ? (
                <iframe title="Proposal PDF Preview" src={pdfBlobUrl} className="w-full h-full border-0" />
              ) : (
                <p className="text-sm text-slate-500">PDF preview unavailable.</p>
              )}
            </div>
          )}

          <SectionCard title="Client Comments & Responses">
            {comments.length === 0 ? (
              <p className="text-xs text-slate-500">No client comments yet.</p>
            ) : (
              <ul className="space-y-2.5 text-xs">
                {comments.map((c) => (
                  <li key={c._id} className="rounded-lg border border-slate-200 p-3">
                    <p className="font-semibold text-slate-900">{c.authorName} <span className="text-slate-400 font-normal">· v{c.versionNumber} · {formatDateTime(c.createdAt)}</span></p>
                    <p className="text-slate-700 mt-1">{c.body}</p>
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>
        </div>

        <div className="space-y-6">
          <SectionCard title="Summary">
            <div className="space-y-2 text-xs text-slate-700">
              <div className="flex justify-between"><span>Issue Date</span><span>{formatDate(p.issueDate)}</span></div>
              <div className="flex justify-between"><span>Expiry Date</span><span>{formatDate(p.expiryDate)}</span></div>
              <div className="flex justify-between"><span>Views</span><span>{p.viewCount || 0}</span></div>
              <div className="flex justify-between"><span>Owner</span><span>{p.ownerId?.name || '—'}</span></div>
              {p.clientId && (
                <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-emerald-800 mt-2">
                  Converted Client: <strong>{p.clientId.name}</strong> (onboarding: {p.clientId.onboardingStatus})
                </div>
              )}
              {p.publicTokenPrefix && !p.publicAccessRevoked && (
                <Button size="sm" variant="secondary" icon={Link2Off} onClick={() => act(() => apiClient.post(`/proposals/${p._id}/revoke-link`), 'Public link revoked')} className="w-full mt-2">
                  Revoke Share Link
                </Button>
              )}
            </div>
          </SectionCard>

          {p.internalNotes && (
            <SectionCard title="Internal Notes" subtitle="Private — excluded from client portal & PDFs">
              <p className="text-xs text-slate-700 whitespace-pre-wrap">{p.internalNotes}</p>
            </SectionCard>
          )}

          <SectionCard title="Versions">
            <ul className="space-y-2 text-xs">
              {versions.map((v) => (
                <li key={v._id} className="flex items-center justify-between gap-2 py-1.5 border-b border-slate-100 last:border-0">
                  <div>
                    <p className="font-semibold text-slate-800">v{v.versionNumber}</p>
                    <p className="text-slate-400">{v.changeSummary}</p>
                  </div>
                  <Button size="sm" variant="ghost" icon={Download} onClick={() => handleDownloadPdf(v.versionNumber)}>PDF</Button>
                </li>
              ))}
            </ul>
          </SectionCard>

          <SectionCard title="Approval History">
            {approvals.length === 0 ? <p className="text-xs text-slate-500">No approval actions yet.</p> : (
              <ul className="space-y-2 text-xs">
                {approvals.map((a) => (
                  <li key={a._id} className="border-l-2 border-indigo-200 pl-2.5">
                    <p className="font-semibold capitalize">{a.action.replace('_', ' ')} (v{a.versionNumber})</p>
                    <p className="text-slate-500">{a.actorId?.name} · {formatDateTime(a.createdAt)}</p>
                    {a.comment && <p className="text-slate-600 mt-0.5">{a.comment}</p>}
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>

          {acceptances.length > 0 && (
            <SectionCard title="Client Responses">
              <ul className="space-y-2 text-xs">
                {acceptances.map((a) => (
                  <li key={a._id} className="rounded-lg bg-slate-50 p-2.5">
                    <p className="font-semibold capitalize">{a.decision.replace('_', ' ')} (v{a.versionNumber})</p>
                    <p className="text-slate-500">{a.clientName} · {formatDateTime(a.acceptedAt)}</p>
                    {a.notes && <p className="text-slate-600 mt-0.5">{a.notes}</p>}
                  </li>
                ))}
              </ul>
            </SectionCard>
          )}

          <SectionCard title="Activity Timeline">
            <ul className="space-y-2 text-xs">
              {activities.map((a) => (
                <li key={a._id} className="border-b border-slate-100 pb-1.5 last:border-0">
                  <p className="font-medium text-slate-800">{a.summary}</p>
                  <p className="text-slate-400">{a.actorName} · {formatDateTime(a.createdAt)}</p>
                </li>
              ))}
            </ul>
          </SectionCard>
        </div>
      </div>

      <Modal
        open={sendModal.open}
        onClose={() => setSendModal({ open: false, to: '', emailTemplateId: '', subject: '', bodyText: '' })}
        title="Send Proposal PDF & Share Link"
        description="Attaches the branded proposal PDF and includes a secure client portal link. Sends via your configured SMTP provider."
        size="md"
        footer={
          <>
            <Button variant="secondary" onClick={() => setSendModal({ open: false, to: '', emailTemplateId: '', subject: '', bodyText: '' })}>Cancel</Button>
            <Button loading={busy} icon={Send} onClick={handleSend}>Send PDF & Share Link</Button>
          </>
        }
      >
        <div className="space-y-3">
          <p className="text-xs text-slate-600 rounded-lg bg-indigo-50 border border-indigo-100 px-3 py-2">
            Branded PDF (<strong>{p.proposalNumber}-v{p.currentVersion}.pdf</strong>) aur secure online review link automatically email ke saath jayenge.
          </p>
          <Select
            label="Email Template (optional)"
            placeholder="Choose saved email template..."
            value={sendModal.emailTemplateId}
            onChange={(e) => {
              const tid = e.target.value;
              const tpl = emailTemplates.find((t) => t._id === tid);
              if (!tpl) {
                setSendModal((m) => ({ ...m, emailTemplateId: '' }));
                return;
              }
              const ctx = { doc: data?.proposal, company: data?.company };
              setSendModal((m) => ({
                ...m,
                emailTemplateId: tid,
                subject: resolveDocumentVariables(tpl.subject || '', ctx) || m.subject,
                bodyText: resolveDocumentVariables(htmlToReadableLines(tpl.bodyHtml || tpl.bodyText || ''), ctx),
              }));
            }}
            options={emailTemplates.map((t) => ({
              value: t._id,
              label: `${t.name}${t.category ? ` (${t.category})` : ''}`,
            }))}
          />
          <Input label="Recipient Email" type="email" value={sendModal.to} onChange={(e) => setSendModal((m) => ({ ...m, to: e.target.value }))} />
          <Input label="Email Subject" value={sendModal.subject} onChange={(e) => setSendModal((m) => ({ ...m, subject: e.target.value }))} />
          <Textarea
            label="Message Body (auto-filled with real lead & proposal details)"
            rows={8}
            value={sendModal.bodyText}
            onChange={(e) => setSendModal((m) => ({ ...m, bodyText: e.target.value }))}
            placeholder="Select a template above or write a message..."
          />
        </div>
      </Modal>

      <Modal
        open={rejectModal.open}
        onClose={() => setRejectModal({ open: false, mode: 'reject', comment: '' })}
        title={rejectModal.mode === 'reject' ? 'Reject Proposal' : 'Request Modifications'}
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={() => setRejectModal({ open: false, mode: 'reject', comment: '' })}>Cancel</Button>
            <Button variant={rejectModal.mode === 'reject' ? 'danger' : 'primary'} loading={busy} onClick={handleDecision}>Confirm</Button>
          </>
        }
      >
        <Textarea label="Reason / Feedback" required rows={3} value={rejectModal.comment} onChange={(e) => setRejectModal((m) => ({ ...m, comment: e.target.value }))} />
      </Modal>
    </div>
  );
}
