import React, { useEffect, useState, useCallback } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, ArrowRight, Send, CalendarClock, Save, CheckCircle2, Mail } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
import { useAuth } from '../../../app/providers/AuthProvider';
import { useToast } from '../../../app/providers/ToastProvider';
import { PageHeader } from '../../../components/ui/PageHeader';
import { SectionCard } from '../../../components/ui/Card';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Select } from '../../../components/ui/Select';
import { Textarea } from '../../../components/ui/Textarea';
import { StatusBadge } from '../../../components/ui/Badge';
import { ConfirmDialog } from '../../../components/modals/ConfirmDialog';
import { extractErrorMessage } from '../../../utils/format';

const STEPS = ['Details', 'Template', 'Audience', 'Review & Test', 'Schedule / Send'];

export function CampaignWizardPage({ basePath }) {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const toast = useToast();
  const { user, hasPermission } = useAuth();

  const canSend = user?.role === 'ADMIN' || hasPermission('email_marketing.send');
  const canSchedule = user?.role === 'ADMIN' || hasPermission('email_marketing.schedule');

  const [step, setStep] = useState(0);
  const [campaignId, setCampaignId] = useState(id || null);
  const [templates, setTemplates] = useState([]);
  const [lists, setLists] = useState([]);
  const [groups, setGroups] = useState([]);
  const [senderProfiles, setSenderProfiles] = useState([]);
  const [websites, setWebsites] = useState([]);
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    name: '',
    description: '',
    subject: '',
    previewText: '',
    senderProfileId: '',
    senderName: '',
    senderEmail: '',
    replyToEmail: '',
    templateId: '',
    websiteId: '',
    listIds: [],
    groupIds: [],
    includeCrmLeads: false,
    includeCrmCustomers: false,
    audienceFilters: { websiteId: '', stageSlug: '', company: '' },
  });

  const [audienceSummary, setAudienceSummary] = useState(null);
  const [checkingAudience, setCheckingAudience] = useState(false);
  const [testEmail, setTestEmail] = useState(user?.email || '');
  const [sendingTest, setSendingTest] = useState(false);
  const [scheduleMode, setScheduleMode] = useState('send'); // 'send' | 'schedule' | 'draft'
  const [scheduledAt, setScheduledAt] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);

  const loadMeta = useCallback(async () => {
    try {
      const [tRes, lRes, gRes, spRes, wRes] = await Promise.all([
        apiClient.get('/v1/email-marketing/templates?limit=100'),
        apiClient.get('/v1/email-marketing/lists?limit=100'),
        apiClient.get('/v1/email-marketing/groups?limit=100'),
        apiClient.get('/v1/email-marketing/sender-profiles').catch(() => ({ data: { data: { items: [] } } })),
        apiClient.get('/websites/options'),
      ]);
      setTemplates(tRes.data?.data?.items || []);
      setLists(lRes.data?.data?.items || []);
      setGroups(gRes.data?.data?.items || []);
      setSenderProfiles((spRes.data?.data?.items || []).filter((p) => p.isActive !== false));
      setWebsites(wRes.data?.data?.items || []);
      if (isEdit) {
        const cRes = await apiClient.get(`/v1/email-marketing/campaigns/${id}`);
        const c = cRes.data?.data?.campaign;
        if (c) {
          setForm({
            name: c.name || '',
            description: c.description || '',
            subject: c.subject || '',
            previewText: c.previewText || '',
            senderProfileId: c.senderProfileId?._id || c.senderProfileId || '',
            senderName: c.senderName || '',
            senderEmail: c.senderEmail || '',
            replyToEmail: c.replyToEmail || '',
            templateId: c.templateId?._id || c.templateId || '',
            websiteId: c.websiteId?._id || c.websiteId || '',
            listIds: (c.listIds || []).map((x) => x._id || x),
            groupIds: (c.groupIds || []).map((x) => x._id || x),
            includeCrmLeads: Boolean(c.includeCrmLeads),
            includeCrmCustomers: Boolean(c.includeCrmCustomers),
            audienceFilters: c.audienceFilters || { websiteId: '', stageSlug: '', company: '' },
          });
        }
      }
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  }, [id, isEdit, toast]);

  useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  const saveDraft = async (silent = false) => {
    if (!form.name.trim()) {
      toast.error('Campaign name is required');
      return null;
    }
    setSaving(true);
    try {
      const payload = { ...form, senderProfileId: form.senderProfileId || null, websiteId: form.websiteId || null, templateId: form.templateId || null };
      if (campaignId) {
        const { data } = await apiClient.patch(`/v1/email-marketing/campaigns/${campaignId}`, payload);
        if (!silent) toast.success('Draft saved');
        return data.data.campaign._id;
      }
      const { data } = await apiClient.post('/v1/email-marketing/campaigns', payload);
      setCampaignId(data.data.campaign._id);
      if (!silent) toast.success('Draft created');
      return data.data.campaign._id;
    } catch (err) {
      toast.error(extractErrorMessage(err));
      return null;
    } finally {
      setSaving(false);
    }
  };

  const checkAudience = async () => {
    setCheckingAudience(true);
    try {
      const { data } = await apiClient.post('/v1/email-marketing/audience/preview', {
        listIds: form.listIds,
        groupIds: form.groupIds,
        includeCrmLeads: form.includeCrmLeads,
        includeCrmCustomers: form.includeCrmCustomers,
        audienceFilters: form.audienceFilters,
      });
      setAudienceSummary(data.data);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setCheckingAudience(false);
    }
  };

  const handleNext = async () => {
    if (step === 0 && (!form.name.trim() || !form.subject.trim())) {
      return toast.error('Campaign name and email subject are required');
    }
    if (step === 1 && !form.templateId) {
      return toast.error('Please select an email template');
    }
    if (step === 2) {
      await checkAudience();
    }
    if (step < STEPS.length - 1) setStep((s) => s + 1);
  };

  const handleSendTest = async () => {
    const cid = await saveDraft(true);
    if (!cid) return;
    setSendingTest(true);
    try {
      await apiClient.post(`/v1/email-marketing/campaigns/${cid}/test`, { to: testEmail.trim() });
      toast.success(`Test email accepted for ${testEmail}`);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSendingTest(false);
    }
  };

  const handleFinalSubmit = async () => {
    const cid = await saveDraft(true);
    if (!cid) return;
    if (scheduleMode === 'draft') {
      toast.success('Campaign saved as draft');
      navigate(`${basePath}/campaigns`);
      return;
    }
    setSaving(true);
    try {
      const submissionKey = `launch:${cid}:${Date.now()}`;
      const endpoint = scheduleMode === 'schedule' ? 'schedule' : 'launch';
      await apiClient.post(`/v1/email-marketing/campaigns/${cid}/${endpoint}`, {
        mode: scheduleMode,
        scheduledAt: scheduleMode === 'schedule' ? scheduledAt : null,
        submissionKey,
      });
      toast.success(scheduleMode === 'schedule' ? 'Campaign scheduled!' : 'Campaign queued for background sending!');
      setConfirmOpen(false);
      navigate(`${basePath}/campaigns/${cid}/report`);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const toggleList = (lid) => {
    setForm((f) => ({
      ...f,
      listIds: f.listIds.includes(lid) ? f.listIds.filter((x) => x !== lid) : [...f.listIds, lid],
    }));
  };

  const toggleGroup = (gid) => {
    setForm((f) => ({
      ...f,
      groupIds: f.groupIds.includes(gid) ? f.groupIds.filter((x) => x !== gid) : [...f.groupIds, gid],
    }));
  };

  const selectedTpl = templates.find((t) => t._id === form.templateId) || null;

  return (
    <div className="space-y-6">
      <PageHeader
        title={isEdit ? 'Edit Email Campaign' : 'Create Email Campaign'}
        description="Step-by-step workflow to design, review, test, schedule, and launch your bulk email campaign."
        actions={<Button variant="secondary" icon={ArrowLeft} onClick={() => navigate(`${basePath}/campaigns`)}>All Campaigns</Button>}
      />

      {/* Step Indicator */}
      <div className="flex flex-wrap gap-2">
        {STEPS.map((label, idx) => (
          <button
            key={label}
            type="button"
            onClick={() => idx <= step && setStep(idx)}
            className={`px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer flex items-center gap-2 ${
              idx === step
                ? 'bg-indigo-600 text-white shadow-sm'
                : idx < step
                  ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                  : 'liquid-glass-subtle text-slate-500'
            }`}
          >
            <span>{idx < step ? <CheckCircle2 className="w-3.5 h-3.5" /> : `${idx + 1}.`}</span>
            {label}
          </button>
        ))}
      </div>

      {/* Step 1: Details */}
      {step === 0 && (
        <SectionCard title="Step 1: Campaign Details">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Input label="Campaign Name" required placeholder="e.g. December Promotion" value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
            <Select label="Website Scope (optional)" placeholder="All / General" value={form.websiteId} onChange={(e) => setForm((f) => ({ ...f, websiteId: e.target.value }))} options={websites.map((w) => ({ value: w._id, label: w.name }))} />
            <Input label="Email Subject" required placeholder="e.g. Special Year-End Offer for {{firstName}}" value={form.subject} onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))} />
            <Input label="Preview Text" placeholder="Short text shown beside subject in inbox..." value={form.previewText} onChange={(e) => setForm((f) => ({ ...f, previewText: e.target.value }))} />
            <Select
              label="Send From (SMTP / Sender Account)"
              placeholder="Default Sending Provider (SES / SendGrid / SMTP)"
              value={form.senderProfileId}
              onChange={(e) => {
                const pid = e.target.value;
                const prof = senderProfiles.find((p) => p._id === pid);
                setForm((f) => ({
                  ...f,
                  senderProfileId: pid,
                  ...(prof
                    ? {
                        senderName: prof.senderName || f.senderName,
                        senderEmail: prof.senderEmail || f.senderEmail,
                        replyToEmail: prof.replyToEmail || f.replyToEmail,
                      }
                    : {}),
                }));
              }}
              options={senderProfiles.map((p) => ({
                value: p._id,
                label: `${p.label} — ${p.senderEmail}${p.isDefault ? ' (Default)' : ''}`,
              }))}
            />
            <Input label="Sender Name (optional override)" placeholder="Uses selected SMTP default" value={form.senderName} onChange={(e) => setForm((f) => ({ ...f, senderName: e.target.value }))} />
            <Input label="Sender Email (optional override)" type="email" placeholder="Uses Sending Settings default" value={form.senderEmail} onChange={(e) => setForm((f) => ({ ...f, senderEmail: e.target.value }))} />
            <Input label="Reply-To Email (optional)" type="email" placeholder="replies@yourdomain.com" value={form.replyToEmail} onChange={(e) => setForm((f) => ({ ...f, replyToEmail: e.target.value }))} />
            <Textarea label="Campaign Description" rows={2} placeholder="Internal note about this campaign..." value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
          </div>
        </SectionCard>
      )}

      {/* Step 2: Select Template */}
      {step === 1 && (
        <SectionCard
          title="Step 2: Select Email Template"
          action={<Button size="sm" variant="secondary" onClick={() => navigate(`${basePath}/templates`)}>Open Template Builder</Button>}
        >
          {templates.length === 0 ? (
            <p className="text-sm text-slate-500">No marketing templates yet. Open the Template Builder to create one first.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
              {templates.map((t) => {
                const active = form.templateId === t._id;
                return (
                  <button
                    key={t._id}
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, templateId: t._id, subject: f.subject || t.subject || '' }))}
                    className={`text-left rounded-xl border p-4 cursor-pointer transition-all ${
                      active ? 'border-indigo-500 ring-2 ring-indigo-200 bg-indigo-50/50' : 'border-slate-200 hover:border-indigo-300'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-semibold text-slate-900">{t.name}</p>
                      <StatusBadge tone={active ? 'indigo' : 'slate'}>{active ? 'Selected' : t.category}</StatusBadge>
                    </div>
                    <p className="text-xs text-slate-500 mt-1 truncate">{t.subject || 'No default subject'}</p>
                    <p className="text-[11px] text-slate-400 mt-2">{(t.blocks || []).length} blocks</p>
                  </button>
                );
              })}
            </div>
          )}
        </SectionCard>
      )}

      {/* Step 3: Audience */}
      {step === 2 && (
        <SectionCard title="Step 3: Select Audience" subtitle="Existing CRM contacts are checked for explicit consent and suppression rules automatically.">
          <div className="space-y-5">
            {groups.length > 0 && (
              <div>
                <p className="text-sm font-semibold text-slate-900 mb-2">Contact Groups (1-Click Select)</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {groups.map((g) => (
                    <label key={g._id} className="flex items-center gap-2.5 rounded-xl border border-indigo-200 bg-indigo-50/30 p-3 cursor-pointer hover:border-indigo-400">
                      <input type="checkbox" checked={form.groupIds.includes(g._id)} onChange={() => toggleGroup(g._id)} className="rounded border-slate-300 text-indigo-600" />
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: g.color || '#4f46e5' }} />
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">{g.name}</p>
                        <p className="text-xs text-slate-500">{(g.listIds || []).length} lists · {g.subscribedContacts || 0} opted-in</p>
                      </div>
                    </label>
                  ))}
                </div>
              </div>
            )}

            <div>
              <p className="text-sm font-semibold text-slate-900 mb-2">Contact Lists</p>
              {lists.length === 0 ? (
                <p className="text-xs text-slate-500">No contact lists created yet. Go to Contact Lists to create or import CSV contacts.</p>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {lists.map((l) => (
                    <label key={l._id} className="flex items-center gap-2.5 rounded-xl border border-slate-200 p-3 cursor-pointer hover:border-indigo-300">
                      <input type="checkbox" checked={form.listIds.includes(l._id)} onChange={() => toggleList(l._id)} className="rounded border-slate-300 text-indigo-600" />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 truncate">{l.name}</p>
                        <p className="text-xs text-slate-500">{l.subscribedContacts || 0} opted-in / {l.totalContacts || 0} total</p>
                      </div>
                    </label>
                  ))}
                </div>
              )}
            </div>

            <div className="border-t border-slate-100 pt-4 space-y-3">
              <p className="text-sm font-semibold text-slate-900">Additional CRM Sources (Consent Checked)</p>
              <div className="flex flex-wrap gap-5">
                <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                  <input type="checkbox" checked={form.includeCrmLeads} onChange={(e) => setForm((f) => ({ ...f, includeCrmLeads: e.target.checked }))} className="rounded border-slate-300 text-indigo-600" />
                  Include CRM Leads
                </label>
                <label className="inline-flex items-center gap-2 text-sm text-slate-700 cursor-pointer">
                  <input type="checkbox" checked={form.includeCrmCustomers} onChange={(e) => setForm((f) => ({ ...f, includeCrmCustomers: e.target.checked }))} className="rounded border-slate-300 text-indigo-600" />
                  Include CRM Customers
                </label>
              </div>
              {(form.includeCrmLeads || form.includeCrmCustomers) && (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <Select
                    label="Filter by Website"
                    placeholder="All Websites"
                    value={form.audienceFilters.websiteId}
                    onChange={(e) => setForm((f) => ({ ...f, audienceFilters: { ...f.audienceFilters, websiteId: e.target.value } }))}
                    options={websites.map((w) => ({ value: w._id, label: w.name }))}
                  />
                  <Input
                    label="Stage Slug (Leads)"
                    placeholder="e.g. won / new / in_progress"
                    value={form.audienceFilters.stageSlug}
                    onChange={(e) => setForm((f) => ({ ...f, audienceFilters: { ...f.audienceFilters, stageSlug: e.target.value } }))}
                  />
                  <Input
                    label="Company Filter"
                    placeholder="Optional company keyword"
                    value={form.audienceFilters.company}
                    onChange={(e) => setForm((f) => ({ ...f, audienceFilters: { ...f.audienceFilters, company: e.target.value } }))}
                  />
                </div>
              )}
            </div>
          </div>
        </SectionCard>
      )}

      {/* Step 4: Review & Test */}
      {step === 3 && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <SectionCard title="Audience Eligibility Summary" action={<Button size="sm" variant="secondary" loading={checkingAudience} onClick={checkAudience}>Refresh Check</Button>}>
            {audienceSummary ? (
              <dl className="space-y-2.5 text-sm">
                <div className="flex justify-between"><dt className="text-slate-600">Total Found</dt><dd className="font-semibold">{audienceSummary.totalFound}</dd></div>
                <div className="flex justify-between"><dt className="text-emerald-700 font-medium">Eligible to Receive</dt><dd className="font-bold text-emerald-700 text-lg">{audienceSummary.eligible}</dd></div>
                <div className="flex justify-between text-xs"><dt className="text-slate-500">Duplicates Excluded</dt><dd>{audienceSummary.skippedDuplicates}</dd></div>
                <div className="flex justify-between text-xs"><dt className="text-slate-500">Invalid Emails Excluded</dt><dd>{audienceSummary.skippedInvalid}</dd></div>
                <div className="flex justify-between text-xs"><dt className="text-slate-500">Unsubscribed Excluded</dt><dd>{audienceSummary.skippedUnsubscribed}</dd></div>
                <div className="flex justify-between text-xs"><dt className="text-slate-500">Suppressed (Bounce/Complaint)</dt><dd>{audienceSummary.skippedSuppressed}</dd></div>
                <div className="flex justify-between text-xs"><dt className="text-slate-500">Missing Marketing Consent</dt><dd>{audienceSummary.skippedNoConsent}</dd></div>
              </dl>
            ) : (
              <p className="text-xs text-slate-500">Click Refresh Check to inspect duplicates, invalid emails, and consent status.</p>
            )}
          </SectionCard>

          <SectionCard title="Send Test Email" subtitle={`Template: ${selectedTpl?.name || 'None selected'}`}>
            <div className="space-y-3">
              <Input label="Test Recipient Email" type="email" value={testEmail} onChange={(e) => setTestEmail(e.target.value)} placeholder="you@company.com" />
              <Button icon={Mail} loading={sendingTest} onClick={handleSendTest}>Send Test Email</Button>
              <p className="text-[11px] text-slate-500">Every marketing email automatically appends a working unsubscribe link.</p>
            </div>
          </SectionCard>
        </div>
      )}

      {/* Step 5: Schedule or Send */}
      {step === 4 && (
        <SectionCard title="Step 5: Schedule or Launch Campaign">
          <div className="space-y-4 max-w-xl">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {canSend && (
                <button type="button" onClick={() => setScheduleMode('send')} className={`rounded-xl border p-3.5 text-left cursor-pointer ${scheduleMode === 'send' ? 'border-indigo-500 ring-2 ring-indigo-200 bg-indigo-50/40' : 'border-slate-200'}`}>
                  <Send className="w-4 h-4 text-indigo-600 mb-1.5" />
                  <p className="text-sm font-semibold">Send Now</p>
                  <p className="text-[11px] text-slate-500">Queues background worker</p>
                </button>
              )}
              {canSchedule && (
                <button type="button" onClick={() => setScheduleMode('schedule')} className={`rounded-xl border p-3.5 text-left cursor-pointer ${scheduleMode === 'schedule' ? 'border-indigo-500 ring-2 ring-indigo-200 bg-indigo-50/40' : 'border-slate-200'}`}>
                  <CalendarClock className="w-4 h-4 text-blue-600 mb-1.5" />
                  <p className="text-sm font-semibold">Schedule</p>
                  <p className="text-[11px] text-slate-500">Pick date & time</p>
                </button>
              )}
              <button type="button" onClick={() => setScheduleMode('draft')} className={`rounded-xl border p-3.5 text-left cursor-pointer ${scheduleMode === 'draft' ? 'border-indigo-500 ring-2 ring-indigo-200 bg-indigo-50/40' : 'border-slate-200'}`}>
                <Save className="w-4 h-4 text-slate-600 mb-1.5" />
                <p className="text-sm font-semibold">Save Draft</p>
                <p className="text-[11px] text-slate-500">Send later</p>
              </button>
            </div>

            {scheduleMode === 'schedule' && (
              <Input label="Schedule Date & Time" type="datetime-local" required value={scheduledAt} onChange={(e) => setScheduledAt(e.target.value)} />
            )}

            <Button
              size="lg"
              loading={saving}
              icon={scheduleMode === 'schedule' ? CalendarClock : scheduleMode === 'draft' ? Save : Send}
              onClick={() => (scheduleMode === 'draft' ? handleFinalSubmit() : setConfirmOpen(true))}
            >
              {scheduleMode === 'schedule' ? 'Schedule Campaign' : scheduleMode === 'draft' ? 'Save as Draft' : 'Launch Campaign Now'}
            </Button>
          </div>
        </SectionCard>
      )}

      {/* Footer Nav */}
      <div className="flex items-center justify-between">
        <Button variant="secondary" icon={ArrowLeft} disabled={step === 0} onClick={() => setStep((s) => Math.max(0, s - 1))}>
          Previous
        </Button>
        <div className="flex gap-2">
          <Button variant="ghost" icon={Save} loading={saving} onClick={() => saveDraft(false)}>Save Draft</Button>
          {step < STEPS.length - 1 && (
            <Button onClick={handleNext}>
              Next <ArrowRight className="w-4 h-4" />
            </Button>
          )}
        </div>
      </div>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={handleFinalSubmit}
        loading={saving}
        title={scheduleMode === 'schedule' ? 'Confirm Schedule Campaign?' : 'Confirm Send Campaign?'}
        message={`This will queue "${form.name}" for ${audienceSummary?.eligible ?? 'eligible'} verified recipient(s). Duplicates, invalid, suppressed, and unsubscribed contacts are excluded automatically.`}
        confirmLabel={scheduleMode === 'schedule' ? 'Schedule Now' : 'Send Now'}
      />
    </div>
  );
}
