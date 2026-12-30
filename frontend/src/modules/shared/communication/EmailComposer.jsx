import React, { useEffect, useState } from 'react';
import { Send, Eye } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
import { useToast } from '../../../app/providers/ToastProvider';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Select } from '../../../components/ui/Select';
import { SimpleEmailEditor } from './SimpleEmailEditor';
import { VariableSelector } from './VariableSelector';
import { EmailPreview } from './MessagePreview';
import { extractErrorMessage } from '../../../utils/format';

export function EmailComposer({ lead, onSent }) {
  const toast = useToast();
  const [templates, setTemplates] = useState([]);
  const [variables, setVariables] = useState([]);
  const [emailStatus, setEmailStatus] = useState(null);

  const [templateId, setTemplateId] = useState('');
  const [to, setTo] = useState(lead?.email || '');
  const [subject, setSubject] = useState('');
  const [bodyHtml, setBodyHtml] = useState('');
  const [preview, setPreview] = useState(null);
  const [showPreview, setShowPreview] = useState(false);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    setTo(lead?.email || '');
  }, [lead?.email]);

  useEffect(() => {
    async function load() {
      try {
        const [stRes, tplRes] = await Promise.all([
          apiClient.get('/communication-providers/status'),
          apiClient.get('/email-templates?isActive=true&limit=100'),
        ]);
        setEmailStatus(stRes.data?.data?.status?.email || null);
        setVariables(stRes.data?.data?.variables || []);
        setTemplates(tplRes.data?.data?.items || []);
      } catch {
        // silent
      }
    }
    load();
  }, []);

  const handleSelectTemplate = (id) => {
    setTemplateId(id);
    setPreview(null);
    setShowPreview(false);
    const tpl = templates.find((t) => t._id === id);
    if (tpl) {
      setSubject(tpl.subject || '');
      setBodyHtml(tpl.bodyHtml || tpl.bodyText || '');
    }
  };

  const handlePreview = async () => {
    try {
      const { data } = await apiClient.post('/email-templates/preview', {
        leadId: lead?._id,
        subject,
        bodyHtml,
      });
      setPreview(data.data);
      setShowPreview(true);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleSend = async () => {
    if (!to.trim()) return toast.error('Recipient email is required');
    if (!subject.trim()) return toast.error('Subject is required');
    setSending(true);
    try {
      const { data } = await apiClient.post('/communications/email/send', {
        leadId: lead._id,
        templateId: templateId || null,
        to: to.trim(),
        subject: subject.trim(),
        bodyHtml,
      });
      const comm = data?.data?.communication;
      if (comm?.status === 'failed') {
        toast.error(comm.failureReason || 'Email failed to send.');
      } else {
        toast.success(comm?.status === 'uncertain' ? 'Email queued; awaiting provider confirmation.' : 'Email sent to provider.');
      }
      setPreview(null);
      setShowPreview(false);
      onSent?.(comm);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSending(false);
    }
  };

  const isConnected = Boolean(emailStatus?.enabled && emailStatus?.isConfigured);

  return (
    <div className="space-y-4">
      {!isConnected && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
          Email provider is <strong>Not Connected</strong>. You can compose and preview messages, but real sending requires SMTP configuration in Admin → Communication Center → Provider Settings.
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Select
          label="Email Template (optional)"
          placeholder="Custom email"
          value={templateId}
          onChange={(e) => handleSelectTemplate(e.target.value)}
          options={templates.map((t) => ({ value: t._id, label: `${t.name} (${t.category})` }))}
        />
        <Input
          label="Recipient Email"
          type="email"
          required
          value={to}
          onChange={(e) => setTo(e.target.value)}
          placeholder="lead@example.com"
        />
      </div>

      <div className="flex items-end gap-2">
        <div className="flex-1">
          <Input
            label="Subject"
            required
            value={subject}
            onChange={(e) => setSubject(e.target.value)}
            placeholder="Enter email subject"
          />
        </div>
        <div className="pb-0.5">
          <VariableSelector
            variables={variables}
            label="Variable"
            onInsert={(token) => setSubject((s) => `${s}${s ? ' ' : ''}${token}`)}
          />
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium text-slate-700 mb-1.5">Message Body</label>
        <SimpleEmailEditor value={bodyHtml} onChange={setBodyHtml} variables={variables} />
      </div>

      {showPreview && preview && (
        <EmailPreview subject={preview.subject} bodyHtml={preview.html} bodyText={preview.text} recipient={to} />
      )}

      <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
        <Button variant="secondary" icon={Eye} onClick={handlePreview}>
          Preview with Lead Data
        </Button>
        <Button icon={Send} loading={sending} disabled={!isConnected} onClick={handleSend}>
          Send Email
        </Button>
      </div>
    </div>
  );
}
