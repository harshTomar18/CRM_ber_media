import React, { useEffect, useState, useRef } from 'react';
import { Send, AlertCircle } from 'lucide-react';
import { apiClient } from '../../../services/api/apiClient';
import { useToast } from '../../../app/providers/ToastProvider';
import { Modal } from '../../../components/modals/Modal';
import { Button } from '../../../components/ui/Button';
import { Input } from '../../../components/ui/Input';
import { Select } from '../../../components/ui/Select';
import { Textarea } from '../../../components/ui/Textarea';
import { formatCurrency, formatDate, extractErrorMessage } from '../../../utils/format';

export function SendInvoiceModal({ open, onClose, invoice, onSent }) {
  const toast = useToast();
  const idemKeyRef = useRef('');

  const [recipientType, setRecipientType] = useState('invoice'); // 'invoice' | 'client' | 'lead' | 'custom'
  const [clients, setClients] = useState([]);
  const [leads, setLeads] = useState([]);
  const [templates, setTemplates] = useState([]);
  const [emailStatus, setEmailStatus] = useState(null);

  const [selectedClientId, setSelectedClientId] = useState('');
  const [selectedLeadId, setSelectedLeadId] = useState('');
  const [selectedTemplateId, setSelectedTemplateId] = useState('');
  const [to, setTo] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  useEffect(() => {
    if (!open || !invoice) return;
    idemKeyRef.current = crypto.randomUUID();
    const defaultEmail = invoice.clientContact?.email || invoice.clientId?.email || '';
    setRecipientType(defaultEmail ? 'invoice' : 'client');
    setSelectedClientId(invoice.clientId?._id || invoice.clientId || '');
    setSelectedLeadId(invoice.leadId?._id || invoice.leadId || '');
    setSelectedTemplateId('');
    setTo(defaultEmail);
    setSubject(`Invoice ${invoice.invoiceNumber} — ${formatCurrency(invoice.grandTotal, invoice.currency)}`);
    setMessage(
      `Hello ${invoice.clientContact?.name || invoice.clientId?.name || 'Client'},\n\nPlease find attached invoice ${invoice.invoiceNumber} for ${formatCurrency(invoice.grandTotal, invoice.currency)} (Balance Due: ${formatCurrency(invoice.balanceDue, invoice.currency)}).\nDue Date: ${formatDate(invoice.dueDate)}\n\nThank you for your business!`
    );

    let active = true;
    Promise.all([
      apiClient.get('/clients').catch(() => ({ data: { data: { items: [] } } })),
      apiClient.get('/leads?limit=100').catch(() => ({ data: { data: { items: [] } } })),
      apiClient.get('/email-templates').catch(() => ({ data: { data: { items: [] } } })),
      apiClient.get('/communication-providers/status').catch(() => ({ data: { data: null } })),
    ]).then(([cRes, lRes, tRes, sRes]) => {
      if (!active) return;
      setClients(cRes.data?.data?.items || []);
      setLeads(lRes.data?.data?.items || []);
      setTemplates(tRes.data?.data?.items || []);
      setEmailStatus(sRes.data?.data?.email || null);
    });
    return () => { active = false; };
  }, [open, invoice]);

  const handleRecipientTypeChange = (type) => {
    setRecipientType(type);
    if (type === 'invoice') {
      setTo(invoice?.clientContact?.email || invoice?.clientId?.email || '');
    } else if (type === 'client') {
      const c = clients.find((item) => item._id === selectedClientId);
      setTo(c?.email || '');
    } else if (type === 'lead') {
      const l = leads.find((item) => item._id === selectedLeadId);
      setTo(l?.email || '');
    } else {
      setTo('');
    }
  };

  const handleSelectClient = (clientId) => {
    setSelectedClientId(clientId);
    const c = clients.find((item) => item._id === clientId);
    if (c?.email) setTo(c.email);
  };

  const handleSelectLead = (leadId) => {
    setSelectedLeadId(leadId);
    const l = leads.find((item) => item._id === leadId);
    if (l?.email) setTo(l.email);
  };

  const handleSelectTemplate = (tplId) => {
    setSelectedTemplateId(tplId);
    const tpl = templates.find((t) => t._id === tplId);
    if (!tpl) return;
    if (tpl.subject) setSubject(tpl.subject);
    if (tpl.bodyText) setMessage(tpl.bodyText);
  };

  const handleSend = async () => {
    const cleanTo = to.trim();
    if (!cleanTo || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanTo)) {
      return toast.error('Please enter or select a valid recipient email address.');
    }
    setSending(true);
    try {
      const bodyHtml = message
        .split('\n')
        .map((line) => `<p>${line.replace(/</g, '&lt;').replace(/>/g, '&gt;') || '&nbsp;'}</p>`)
        .join('');

      const { data } = await apiClient.post(`/invoices/${invoice._id}/send`, {
        to: cleanTo,
        subject: subject.trim() || undefined,
        bodyHtml,
        templateId: selectedTemplateId || null,
        idempotencyKey: idemKeyRef.current,
      });

      if (data?.data?.emailAccepted) {
        toast.success(`Invoice ${invoice.invoiceNumber} accepted by SMTP for ${cleanTo}`);
      } else {
        const commStatus = data?.data?.communication?.status || 'failed';
        toast.error(`Email NOT accepted (status: ${commStatus}). Invoice was NOT marked sent.`);
      }
      onSent?.(data?.data);
      onClose();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSending(false);
    }
  };

  const smtpReady = Boolean(emailStatus?.enabled && emailStatus?.isConfigured);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={`Send Invoice — ${invoice?.invoiceNumber || ''}`}
      description="Attaches the generated PDF automatically and sends via your configured Email Center SMTP provider. Does NOT mark the invoice paid."
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>Cancel</Button>
          <Button loading={sending} icon={Send} onClick={handleSend}>
            Send Invoice PDF
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        {emailStatus && !smtpReady && (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 flex items-start gap-2.5 text-xs text-amber-900">
            <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold">SMTP Email Provider is not configured yet</p>
              <p className="mt-0.5 text-amber-800">
                Configure your SMTP credentials in <strong>Admin → Email Center → Email Settings</strong> to deliver emails externally.
              </p>
            </div>
          </div>
        )}

        <div>
          <p className="text-xs font-semibold text-slate-700 mb-1.5">Choose Recipient</p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
            {[
              { id: 'invoice', label: 'Invoice Contact' },
              { id: 'client', label: 'Client' },
              { id: 'lead', label: 'Lead' },
              { id: 'custom', label: 'Custom Email' },
            ].map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => handleRecipientTypeChange(opt.id)}
                className={`rounded-lg border px-2.5 py-1.5 text-xs font-medium cursor-pointer transition-colors ${
                  recipientType === opt.id
                    ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                    : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {recipientType === 'client' && (
          <Select
            label="Select Client"
            placeholder="Pick a converted client..."
            value={selectedClientId}
            onChange={(e) => handleSelectClient(e.target.value)}
            options={clients.map((c) => ({
              value: c._id,
              label: `${c.name}${c.companyName ? ` (${c.companyName})` : ''} — ${c.email || 'no email'}`,
            }))}
          />
        )}

        {recipientType === 'lead' && (
          <Select
            label="Select Lead"
            placeholder="Pick a CRM lead..."
            value={selectedLeadId}
            onChange={(e) => handleSelectLead(e.target.value)}
            options={leads.map((l) => ({
              value: l._id,
              label: `${l.name} — ${l.email || 'no email'}`,
            }))}
          />
        )}

        <Input
          label="Recipient Email *"
          type="email"
          required
          value={to}
          onChange={(e) => setTo(e.target.value)}
          placeholder="client@company.com"
        />

        {templates.length > 0 && (
          <Select
            label="Email Template (optional)"
            placeholder="Use default invoice message..."
            value={selectedTemplateId}
            onChange={(e) => handleSelectTemplate(e.target.value)}
            options={templates.map((t) => ({ value: t._id, label: `${t.name} (${t.category})` }))}
          />
        )}

        <Input
          label="Email Subject *"
          required
          value={subject}
          onChange={(e) => setSubject(e.target.value)}
        />

        <Textarea
          label="Message"
          rows={5}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
        />
      </div>
    </Modal>
  );
}
