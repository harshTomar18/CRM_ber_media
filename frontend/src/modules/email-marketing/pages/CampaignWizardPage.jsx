import React, { useEffect, useState, useCallback, useRef } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  ArrowRight,
  Send,
  CalendarClock,
  Save,
  CheckCircle2,
  Mail,
  Zap,
  SlidersHorizontal,
  Users,
  FileText,
  AtSign,
  Eye,
  Monitor,
  Smartphone,
  AlertCircle,
} from 'lucide-react';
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
import { Modal } from '../../../components/modals/Modal';
import { ConfirmDialog } from '../../../components/modals/ConfirmDialog';
import { extractErrorMessage } from '../../../utils/format';

const STEPS = ['Details', 'Template', 'Audience', 'Review & Test', 'Schedule / Send'];

function suggestCampaignName(tplName = '') {
  const shortDate = new Date().toLocaleDateString('en-IN', { day: '2-digit', month: 'short' });
  return tplName ? `${tplName} — ${shortDate}` : `Campaign — ${shortDate}`;
}

export function CampaignWizardPage({ basePath }) {
  const { id } = useParams();
  const isEdit = Boolean(id);
  const navigate = useNavigate();
  const toast = useToast();
  const { user, hasPermission } = useAuth();

  const canSend = user?.role === 'ADMIN' || hasPermission('email_marketing.send');
  const canSchedule = user?.role === 'ADMIN' || hasPermission('email_marketing.schedule');

  const [mode, setMode] = useState('quick'); // 'quick' | 'advanced'
  const [step, setStep] = useState(0);
  const [campaignId, setCampaignId] = useState(id || null);
  const [templates, setTemplates] = useState([]);
  const [lists, setLists] = useState([]);
  const [groups, setGroups] = useState([]);
  const [senderProfiles, setSenderProfiles] = useState([]);
  const [websites, setWebsites] = useState([]);
  const [saving, setSaving] = useState(false);

  const autoNameRef = useRef('');
  const autoSubjectRef = useRef('');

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
  const [scheduleMode, setScheduleMode] = useState(canSend ? 'send' : canSchedule ? 'schedule' : 'draft');
  const [scheduledAt, setScheduledAt] = useState('');
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [previewTpl, setPreviewTpl] = useState(null);
  const [previewTplMode, setPreviewTplMode] = useState('desktop');

  const loadMeta = useCallback(async () => {
    try {
      const [tRes, lRes, gRes, spRes, wRes] = await Promise.all([
        apiClient.get('/v1/email-marketing/templates?limit=100'),
        apiClient.get('/v1/email-marketing/lists?limit=100'),
        apiClient.get('/v1/email-marketing/groups?limit=100'),
        apiClient.get('/v1/email-marketing/sender-profiles').catch(() => ({ data: { data: { items: [] } } })),
        apiClient.get('/websites/options'),
      ]);
      const loadedTemplates = tRes.data?.data?.items || [];
      const loadedLists = lRes.data?.data?.items || [];
      const loadedGroups = gRes.data?.data?.items || [];
      const loadedProfiles = (spRes.data?.data?.items || []).filter((p) => p.isActive !== false);
      setTemplates(loadedTemplates);
      setLists(loadedLists);
      setGroups(loadedGroups);
      setSenderProfiles(loadedProfiles);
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
      } else {
        // Preselect default active SMTP profile so user doesn't have to pick it every time
        const defaultProf = loadedProfiles.find((p) => p.isDefault);
        if (defaultProf) {
          setForm((f) =>
            f.senderProfileId
              ? f
              : {
                  ...f,
                  senderProfileId: defaultProf._id,
                  senderName: defaultProf.senderName || '',
                  senderEmail: defaultProf.senderEmail || '',
                  replyToEmail: defaultProf.replyToEmail || '',
                }
          );
        }
      }
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  }, [id, isEdit, toast]);

  useEffect(() => {
    loadMeta();
  }, [loadMeta]);

  const hasAudienceSelected =
    form.listIds.length > 0 ||
    form.groupIds.length > 0 ||
    form.includeCrmLeads ||
    form.includeCrmCustomers;

  const checkAudience = useCallback(async () => {
    if (!hasAudienceSelected) {
      setAudienceSummary(null);
      return;
    }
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
  }, [form.listIds, form.groupIds, form.includeCrmLeads, form.includeCrmCustomers, form.audienceFilters, hasAudienceSelected, toast]);

  // Live audience count in Quick Send mode (debounced)
  useEffect(() => {
    if (mode !== 'quick') return undefined;
    if (!hasAudienceSelected) {
      setAudienceSummary(null);
      return undefined;
    }
    const timer = setTimeout(() => {
      checkAudience();
    }, 300);
    return () => clearTimeout(timer);
  }, [mode, hasAudienceSelected, checkAudience]);

  const selectTemplate = (t) => {
    setForm((f) => {
      const shouldFillName = !f.name.trim() || f.name === autoNameRef.current;
      const shouldFillSubject = !f.subject.trim() || f.subject === autoSubjectRef.current;
      const nextName = shouldFillName ? suggestCampaignName(t.name) : f.name;
      const nextSubject = shouldFillSubject ? t.subject || '' : f.subject;
      if (shouldFillName) autoNameRef.current = nextName;
      if (shouldFillSubject) autoSubjectRef.current = nextSubject;
      return {
        ...f,
        templateId: t._id,
        name: nextName,
        subject: nextSubject,
        previewText: f.previewText || t.previewText || '',
      };
    });
  };

  const selectSenderProfile = (pid) => {
    const prof = senderProfiles.find((p) => p._id === pid);
    setForm((f) => ({
      ...f,
      senderProfileId: pid,
      senderName: prof ? prof.senderName || '' : '',
      senderEmail: prof ? prof.senderEmail || '' : '',
      replyToEmail: prof ? prof.replyToEmail || '' : '',
    }));
  };

  const validateBeforeSave = (forLaunch = false) => {
    if (!form.name.trim()) {
      toast.error('Please enter a campaign name');
      return false;
    }
    if (forLaunch) {
      if (!hasAudienceSelected) {
        toast.error('Please select at least one contact list or group');
        return false;
      }
      if (!form.templateId) {
        toast.error('Please select an email template');
        return false;
      }
      if (!form.subject.trim()) {
        toast.error('Please enter an email subject');
        return false;
      }
      if (scheduleMode === 'schedule' && !scheduledAt) {
        toast.error('Please choose a schedule date & time');
        return false;
      }
    }
    return true;
  };

  const saveDraft = async (silent = false) => {
    if (!form.name.trim()) {
      toast.error('Campaign name is required');
      return null;
    }
    setSaving(true);
    try {
      const payload = {
        ...form,
        senderProfileId: form.senderProfileId || null,
        websiteId: form.websiteId || null,
        templateId: form.templateId || null,
      };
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
    if (!form.templateId) return toast.error('Select a template first to send a test email');
    if (!testEmail.trim()) return toast.error('Enter a test email address');
    if (!form.name.trim()) {
      const tpl = templates.find((t) => t._id === form.templateId);
      setForm((f) => ({ ...f, name: suggestCampaignName(tpl?.name) }));
    }
    const cid = await saveDraft(true);
    if (!cid) return;
    setSendingTest(true);
    try {
      await apiClient.post(`/v1/email-marketing/campaigns/${cid}/test`, { to: testEmail.trim() });
      toast.success(`Test email sent to ${testEmail}`);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSendingTest(false);
    }
  };

  const handleFinalSubmit = async () => {
    if (scheduleMode !== 'draft' && !validateBeforeSave(true)) return;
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
      toast.success(scheduleMode === 'schedule' ? 'Campaign scheduled!' : 'Campaign queued for sending!');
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
  const selectedSender = senderProfiles.find((p) => p._id === form.senderProfileId) || null;
  const selectedAudienceLabel = [
    ...groups.filter((g) => form.groupIds.includes(g._id)).map((g) => g.name),
    ...lists.filter((l) => form.listIds.includes(l._id)).map((l) => l.name),
    ...(form.includeCrmLeads ? ['CRM Leads'] : []),
    ...(form.includeCrmCustomers ? ['CRM Customers'] : []),
  ].join(', ');

  return (
    <div className="space-y-6">
      <PageHeader
        title={isEdit ? 'Edit Email Campaign' : 'Send Email Campaign'}
        description={
          mode === 'quick'
            ? 'Pick list → pick template → pick sender → send. All duplicate, suppression & consent checks run automatically.'
            : 'Advanced 5-step workflow with custom sender overrides and CRM audience filters.'
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex rounded-xl p-1 liquid-glass-subtle gap-0.5">
              <button
                type="button"
                onClick={() => setMode('quick')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer flex items-center gap-1.5 transition-all ${
                  mode === 'quick' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <Zap className="w-3.5 h-3.5" /> Quick Send
              </button>
              <button
                type="button"
                onClick={() => setMode('advanced')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer flex items-center gap-1.5 transition-all ${
                  mode === 'advanced' ? 'bg-indigo-600 text-white shadow-sm' : 'text-slate-600 dark:text-slate-300'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" /> Advanced
              </button>
            </div>
            <Button variant="secondary" icon={ArrowLeft} onClick={() => navigate(`${basePath}/campaigns`)}>
              All Campaigns
            </Button>
          </div>
        }
      />

      {/* =================================================================
          QUICK SEND MODE (1 SCREEN)
          ================================================================= */}
      {mode === 'quick' && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
          {/* Left 2 Columns: 3 Simple Cards */}
          <div className="xl:col-span-2 space-y-5">
            {/* 1. Select Audience */}
            <SectionCard
              title="1. Select List / Group"
              subtitle="Choose who should receive this campaign"
              action={
                <div className="flex items-center gap-2">
                  {hasAudienceSelected && (
                    <StatusBadge tone={checkingAudience ? 'slate' : audienceSummary?.eligible > 0 ? 'green' : 'amber'}>
                      {checkingAudience ? 'Checking...' : `${audienceSummary?.eligible ?? 0} eligible`}
                    </StatusBadge>
                  )}
                  <Button size="sm" variant="ghost" onClick={() => navigate(`${basePath}/lists`)}>
                    Manage Lists
                  </Button>
                </div>
              }
            >
              <div className="space-y-4">
                {groups.length > 0 && (
                  <div>
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">
                      Groups
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {groups.map((g) => {
                        const checked = form.groupIds.includes(g._id);
                        return (
                          <button
                            key={g._id}
                            type="button"
                            onClick={() => toggleGroup(g._id)}
                            className={`inline-flex items-center gap-2 rounded-xl border px-3 py-2 text-xs font-medium cursor-pointer transition-all ${
                              checked
                                ? 'border-indigo-500 bg-indigo-500/12 text-indigo-700 dark:text-indigo-200 ring-1 ring-indigo-400/40'
                                : 'border-slate-200 dark:border-white/15 bg-white/50 dark:bg-slate-900/35 text-slate-700 dark:text-slate-200 hover:border-indigo-300'
                            }`}
                          >
                            <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: g.color || '#4f46e5' }} />
                            <span>{g.name}</span>
                            <span className="opacity-65">({g.subscribedContacts || 0})</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div>
                  {groups.length > 0 && (
                    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400 mb-2">
                      Contact Lists
                    </p>
                  )}
                  {lists.length === 0 ? (
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-dashed border-slate-300 dark:border-white/20 p-3.5 text-xs text-slate-500 dark:text-slate-400">
                      <span>No contact lists yet. Upload CSV, Excel, or PDF first.</span>
                      <Button size="sm" variant="secondary" onClick={() => navigate(`${basePath}/lists`)}>
                        Go to Contact Lists
                      </Button>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {lists.map((l) => {
                        const checked = form.listIds.includes(l._id);
                        return (
                          <button
                            key={l._id}
                            type="button"
                            onClick={() => toggleList(l._id)}
                            className={`text-left rounded-xl border px-3.5 py-2.5 cursor-pointer transition-all flex items-start justify-between gap-2 ${
                              checked
                                ? 'border-indigo-500 bg-indigo-500/12 ring-1 ring-indigo-400/40'
                                : 'border-slate-200 dark:border-white/15 bg-white/50 dark:bg-slate-900/35 hover:border-indigo-300'
                            }`}
                          >
                            <div className="min-w-0">
                              <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">{l.name}</p>
                              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                                {l.subscribedContacts || 0} opted-in / {l.totalContacts || 0} total
                              </p>
                            </div>
                            {checked && <CheckCircle2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-5 pt-2 border-t border-slate-100 dark:border-white/10">
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.includeCrmLeads}
                      onChange={(e) => setForm((f) => ({ ...f, includeCrmLeads: e.target.checked }))}
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    Also include CRM Leads
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.includeCrmCustomers}
                      onChange={(e) => setForm((f) => ({ ...f, includeCrmCustomers: e.target.checked }))}
                      className="rounded border-slate-300 text-indigo-600"
                    />
                    Also include CRM Customers
                  </label>
                </div>

                {audienceSummary && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Found <strong>{audienceSummary.totalFound}</strong> →{' '}
                    <strong className="text-emerald-600 dark:text-emerald-400">{audienceSummary.eligible} eligible</strong>
                    {audienceSummary.skippedDuplicates > 0 ? ` · ${audienceSummary.skippedDuplicates} duplicates` : ''}
                    {audienceSummary.skippedInvalid > 0 ? ` · ${audienceSummary.skippedInvalid} invalid` : ''}
                    {audienceSummary.skippedUnsubscribed > 0 ? ` · ${audienceSummary.skippedUnsubscribed} unsubscribed` : ''}
                    {audienceSummary.skippedSuppressed > 0 ? ` · ${audienceSummary.skippedSuppressed} suppressed` : ''}
                    {audienceSummary.skippedNoConsent > 0 ? ` · ${audienceSummary.skippedNoConsent} pending consent` : ''}
                  </p>
                )}
              </div>
            </SectionCard>

            {/* 2. Select Template */}
            <SectionCard
              title="2. Choose Template"
              subtitle="Click any template — subject & campaign name auto-fill for you"
              action={
                <Button size="sm" variant="ghost" onClick={() => navigate(`${basePath}/templates`)}>
                  Manage Templates
                </Button>
              }
            >
              {templates.length === 0 ? (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-dashed border-slate-300 dark:border-white/20 p-3.5 text-xs text-slate-500 dark:text-slate-400">
                  <span>No templates found. Load starter templates or create one first.</span>
                  <Button size="sm" variant="secondary" onClick={() => navigate(`${basePath}/templates`)}>
                    Open Templates
                  </Button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {templates.map((t) => {
                    const active = form.templateId === t._id;
                    return (
                      <div
                        key={t._id}
                        onClick={() => selectTemplate(t)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            selectTemplate(t);
                          }
                        }}
                        className={`text-left rounded-xl border p-3.5 cursor-pointer transition-all flex flex-col justify-between gap-2 ${
                          active
                            ? 'border-indigo-500 bg-indigo-500/12 ring-1 ring-indigo-400/40'
                            : 'border-slate-200 dark:border-white/15 bg-white/50 dark:bg-slate-900/35 hover:border-indigo-300'
                        }`}
                      >
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                              {t.name}
                            </p>
                            {active ? (
                              <CheckCircle2 className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
                            ) : (
                              <StatusBadge tone="slate">{t.category}</StatusBadge>
                            )}
                          </div>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1 truncate">
                            {t.subject || 'No default subject'}
                          </p>
                        </div>
                        <div className="flex items-center justify-between pt-1">
                          <span className="text-[10px] text-slate-400">{(t.blocks || []).length} blocks</span>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setPreviewTplMode('desktop');
                              setPreviewTpl(t);
                            }}
                            className="inline-flex items-center gap-1 text-[11px] font-medium text-indigo-600 dark:text-indigo-300 hover:underline cursor-pointer"
                          >
                            <Eye className="w-3 h-3" /> Preview
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </SectionCard>

            {/* 3. Sender SMTP & Subject */}
            <SectionCard title="3. Sender Email & Subject" subtitle="Choose which SMTP account to send from">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="md:col-span-2">
                  <Select
                    label="Send From (SMTP / Sender Account)"
                    placeholder="Default Sending Provider (from Sending Settings)"
                    value={form.senderProfileId}
                    onChange={(e) => selectSenderProfile(e.target.value)}
                    options={senderProfiles.map((p) => ({
                      value: p._id,
                      label: `${p.label} — ${p.senderEmail}${p.isDefault ? ' (Default)' : ''}`,
                    }))}
                  />
                </div>
                <Input
                  label="Campaign Name"
                  required
                  placeholder="e.g. January Offer Blast"
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                />
                <Input
                  label="Email Subject"
                  required
                  placeholder="e.g. Exclusive offer for {{firstName}}"
                  value={form.subject}
                  onChange={(e) => setForm((f) => ({ ...f, subject: e.target.value }))}
                />
              </div>
            </SectionCard>
          </div>

          {/* Right Column: Sticky Launch Summary */}
          <div className="xl:sticky xl:top-24 space-y-4">
            <SectionCard title="Ready to Send" subtitle="Review & launch in 1 click">
              <div className="space-y-4">
                <div className="space-y-2.5 text-xs">
                  <div className="flex items-start gap-2.5">
                    <Users className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="text-slate-500 dark:text-slate-400">To Audience</p>
                      <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {selectedAudienceLabel || 'Not selected yet'}
                      </p>
                      {hasAudienceSelected && !checkingAudience && (
                        <p className={`text-[11px] font-medium ${audienceSummary?.eligible > 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-amber-600 dark:text-amber-300'}`}>
                          {audienceSummary?.eligible ?? 0} eligible recipient(s)
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <FileText className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <p className="text-slate-500 dark:text-slate-400">Template</p>
                      <div className="flex items-center justify-between gap-2">
                        <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                          {selectedTpl?.name || 'Not selected yet'}
                        </p>
                        {selectedTpl && (
                          <button
                            type="button"
                            onClick={() => { setPreviewTplMode('desktop'); setPreviewTpl(selectedTpl); }}
                            className="text-[11px] text-indigo-600 dark:text-indigo-300 hover:underline shrink-0 cursor-pointer"
                          >
                            Preview
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5">
                    <AtSign className="w-4 h-4 text-indigo-500 shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="text-slate-500 dark:text-slate-400">Send From</p>
                      <p className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {selectedSender ? `${selectedSender.label} (${selectedSender.senderEmail})` : 'Default Sending Provider'}
                      </p>
                    </div>
                  </div>
                </div>

                {hasAudienceSelected && !checkingAudience && audienceSummary?.eligible === 0 && (
                  <div className="flex items-start gap-2 rounded-xl border border-amber-300/70 bg-amber-50/80 dark:border-amber-500/35 dark:bg-amber-500/10 p-2.5 text-[11px] text-amber-800 dark:text-amber-200">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                    <span>
                      0 eligible recipients found. Contacts must be <strong>opted-in</strong> (consent checked during import) to receive campaigns.
                    </span>
                  </div>
                )}

                {/* Send Timing */}
                <div className="pt-3 border-t border-slate-100 dark:border-white/10 space-y-3">
                  <div className="grid grid-cols-2 gap-1.5 rounded-xl p-1 liquid-glass-subtle">
                    {canSend && (
                      <button
                        type="button"
                        onClick={() => setScheduleMode('send')}
                        className={`py-1.5 rounded-lg text-xs font-semibold cursor-pointer flex items-center justify-center gap-1 ${
                          scheduleMode === 'send' ? 'bg-indigo-600 text-white' : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <Send className="w-3.5 h-3.5" /> Send Now
                      </button>
                    )}
                    {canSchedule && (
                      <button
                        type="button"
                        onClick={() => setScheduleMode('schedule')}
                        className={`py-1.5 rounded-lg text-xs font-semibold cursor-pointer flex items-center justify-center gap-1 ${
                          scheduleMode === 'schedule' ? 'bg-indigo-600 text-white' : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        <CalendarClock className="w-3.5 h-3.5" /> Schedule
                      </button>
                    )}
                  </div>

                  {scheduleMode === 'schedule' && (
                    <Input
                      label="Date & Time"
                      type="datetime-local"
                      required
                      value={scheduledAt}
                      onChange={(e) => setScheduledAt(e.target.value)}
                    />
                  )}

                  <Button
                    size="lg"
                    className="w-full"
                    loading={saving}
                    disabled={scheduleMode !== 'draft' && hasAudienceSelected && !checkingAudience && audienceSummary?.eligible === 0}
                    icon={scheduleMode === 'schedule' ? CalendarClock : Send}
                    onClick={() => {
                      if (validateBeforeSave(true)) setConfirmOpen(true);
                    }}
                  >
                    {scheduleMode === 'schedule' ? 'Schedule Campaign' : 'Send Campaign Now'}
                  </Button>

                  <Button
                    variant="secondary"
                    size="sm"
                    className="w-full"
                    icon={Save}
                    loading={saving}
                    onClick={() => saveDraft(false)}
                  >
                    Save as Draft
                  </Button>
                </div>

                {/* Quick Optional Test Email */}
                <div className="pt-3 border-t border-slate-100 dark:border-white/10 space-y-2">
                  <p className="text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    Optional: Send a quick test first
                  </p>
                  <div className="flex gap-2">
                    <Input
                      type="email"
                      value={testEmail}
                      onChange={(e) => setTestEmail(e.target.value)}
                      placeholder="you@domain.com"
                      className="text-xs"
                    />
                    <Button
                      size="sm"
                      variant="secondary"
                      icon={Mail}
                      loading={sendingTest}
                      onClick={handleSendTest}
                    >
                      Test
                    </Button>
                  </div>
                </div>
              </div>
            </SectionCard>
          </div>
        </div>
      )}

      {/* =================================================================
          ADVANCED 5-STEP WIZARD MODE (PRESERVED)
          ================================================================= */}
      {mode === 'advanced' && (
        <>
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
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30'
                      : 'liquid-glass-subtle text-slate-500 dark:text-slate-400'
                }`}
              >
                <span>{idx < step ? <CheckCircle2 className="w-3.5 h-3.5" /> : `${idx + 1}.`}</span>
                {label}
              </button>
            ))}
          </div>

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
                  onChange={(e) => selectSenderProfile(e.target.value)}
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
                        onClick={() => selectTemplate(t)}
                        className={`text-left rounded-xl border p-4 cursor-pointer transition-all ${
                          active ? 'border-indigo-500 ring-2 ring-indigo-200 bg-indigo-50/50 dark:bg-indigo-500/15' : 'border-slate-200 dark:border-white/15 hover:border-indigo-300'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">{t.name}</p>
                          <StatusBadge tone={active ? 'indigo' : 'slate'}>{active ? 'Selected' : t.category}</StatusBadge>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 truncate">{t.subject || 'No default subject'}</p>
                        <p className="text-[11px] text-slate-400 mt-2">{(t.blocks || []).length} blocks</p>
                      </button>
                    );
                  })}
                </div>
              )}
            </SectionCard>
          )}

          {step === 2 && (
            <SectionCard title="Step 3: Select Audience" subtitle="Existing CRM contacts are checked for explicit consent and suppression rules automatically.">
              <div className="space-y-5">
                {groups.length > 0 && (
                  <div>
                    <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-2">Contact Groups (1-Click Select)</p>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {groups.map((g) => (
                        <label key={g._id} className="flex items-center gap-2.5 rounded-xl border border-indigo-200 dark:border-indigo-500/30 bg-indigo-50/30 dark:bg-indigo-500/10 p-3 cursor-pointer hover:border-indigo-400">
                          <input type="checkbox" checked={form.groupIds.includes(g._id)} onChange={() => toggleGroup(g._id)} className="rounded border-slate-300 text-indigo-600" />
                          <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: g.color || '#4f46e5' }} />
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">{g.name}</p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">{(g.listIds || []).length} lists · {g.subscribedContacts || 0} opted-in</p>
                          </div>
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 mb-2">Contact Lists</p>
                  {lists.length === 0 ? (
                    <p className="text-xs text-slate-500">No contact lists created yet. Go to Contact Lists to create or import contacts.</p>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                      {lists.map((l) => (
                        <label key={l._id} className="flex items-center gap-2.5 rounded-xl border border-slate-200 dark:border-white/15 p-3 cursor-pointer hover:border-indigo-300">
                          <input type="checkbox" checked={form.listIds.includes(l._id)} onChange={() => toggleList(l._id)} className="rounded border-slate-300 text-indigo-600" />
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-slate-900 dark:text-slate-100 truncate">{l.name}</p>
                            <p className="text-xs text-slate-500 dark:text-slate-400">{l.subscribedContacts || 0} opted-in / {l.totalContacts || 0} total</p>
                          </div>
                        </label>
                      ))}
                    </div>
                  )}
                </div>

                <div className="border-t border-slate-100 dark:border-white/10 pt-4 space-y-3">
                  <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">Additional CRM Sources (Consent Checked)</p>
                  <div className="flex flex-wrap gap-5">
                    <label className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
                      <input type="checkbox" checked={form.includeCrmLeads} onChange={(e) => setForm((f) => ({ ...f, includeCrmLeads: e.target.checked }))} className="rounded border-slate-300 text-indigo-600" />
                      Include CRM Leads
                    </label>
                    <label className="inline-flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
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

          {step === 3 && (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <SectionCard title="Audience Eligibility Summary" action={<Button size="sm" variant="secondary" loading={checkingAudience} onClick={checkAudience}>Refresh Check</Button>}>
                {audienceSummary ? (
                  <dl className="space-y-2.5 text-sm">
                    <div className="flex justify-between"><dt className="text-slate-600 dark:text-slate-300">Total Found</dt><dd className="font-semibold">{audienceSummary.totalFound}</dd></div>
                    <div className="flex justify-between"><dt className="text-emerald-700 dark:text-emerald-400 font-medium">Eligible to Receive</dt><dd className="font-bold text-emerald-700 dark:text-emerald-400 text-lg">{audienceSummary.eligible}</dd></div>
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

          {step === 4 && (
            <SectionCard title="Step 5: Schedule or Launch Campaign">
              <div className="space-y-4 max-w-xl">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  {canSend && (
                    <button type="button" onClick={() => setScheduleMode('send')} className={`rounded-xl border p-3.5 text-left cursor-pointer ${scheduleMode === 'send' ? 'border-indigo-500 ring-2 ring-indigo-200 bg-indigo-50/40 dark:bg-indigo-500/15' : 'border-slate-200 dark:border-white/15'}`}>
                      <Send className="w-4 h-4 text-indigo-600 mb-1.5" />
                      <p className="text-sm font-semibold">Send Now</p>
                      <p className="text-[11px] text-slate-500">Queues background worker</p>
                    </button>
                  )}
                  {canSchedule && (
                    <button type="button" onClick={() => setScheduleMode('schedule')} className={`rounded-xl border p-3.5 text-left cursor-pointer ${scheduleMode === 'schedule' ? 'border-indigo-500 ring-2 ring-indigo-200 bg-indigo-50/40 dark:bg-indigo-500/15' : 'border-slate-200 dark:border-white/15'}`}>
                      <CalendarClock className="w-4 h-4 text-blue-600 mb-1.5" />
                      <p className="text-sm font-semibold">Schedule</p>
                      <p className="text-[11px] text-slate-500">Pick date & time</p>
                    </button>
                  )}
                  <button type="button" onClick={() => setScheduleMode('draft')} className={`rounded-xl border p-3.5 text-left cursor-pointer ${scheduleMode === 'draft' ? 'border-indigo-500 ring-2 ring-indigo-200 bg-indigo-50/40 dark:bg-indigo-500/15' : 'border-slate-200 dark:border-white/15'}`}>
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
        </>
      )}

      {/* Template Preview Modal */}
      <Modal
        open={Boolean(previewTpl)}
        onClose={() => setPreviewTpl(null)}
        title={previewTpl?.name || 'Template Preview'}
        description={previewTpl?.subject ? `Subject: ${previewTpl.subject}` : 'Preview how your email will look.'}
        size="xl"
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Button size="sm" variant={previewTplMode === 'desktop' ? 'soft' : 'ghost'} icon={Monitor} onClick={() => setPreviewTplMode('desktop')}>Desktop</Button>
              <Button size="sm" variant={previewTplMode === 'mobile' ? 'soft' : 'ghost'} icon={Smartphone} onClick={() => setPreviewTplMode('mobile')}>Mobile</Button>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="secondary" onClick={() => setPreviewTpl(null)}>Close</Button>
              {previewTpl && (
                <Button onClick={() => { selectTemplate(previewTpl); setPreviewTpl(null); }}>
                  Use This Template
                </Button>
              )}
            </div>
          </div>
        }
      >
        <div className="flex justify-center bg-slate-100/80 dark:bg-slate-900/60 rounded-2xl p-3 sm:p-5 overflow-auto">
          <iframe
            title="Campaign template preview"
            sandbox=""
            srcDoc={previewTpl?.compiledHtml || ''}
            style={{ width: previewTplMode === 'mobile' ? '375px' : '100%', maxWidth: '680px', height: '500px' }}
            className="rounded-xl border border-slate-200 dark:border-white/10 bg-white shadow-sm transition-all duration-200"
          />
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={handleFinalSubmit}
        loading={saving}
        title={scheduleMode === 'schedule' ? 'Confirm Schedule Campaign?' : 'Confirm Send Campaign?'}
        message={`This will queue "${form.name}" for ${audienceSummary?.eligible ?? 'eligible'} verified recipient(s) via ${selectedSender ? selectedSender.senderEmail : 'your default sending provider'}. Duplicates, invalid, suppressed, and unsubscribed contacts are excluded automatically.`}
        confirmLabel={scheduleMode === 'schedule' ? 'Schedule Now' : 'Send Now'}
      />
    </div>
  );
}
