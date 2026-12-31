import React, { useEffect, useState, useCallback, useRef } from 'react';
import {
  Plus,
  Copy,
  Trash2,
  Edit2,
  Monitor,
  Smartphone,
  ArrowUp,
  ArrowDown,
  Save,
  ArrowLeft,
  Upload,
  GripVertical,
  Type,
  Heading,
  Image as ImageIcon,
  Square,
  Minus,
  Columns,
  Share2,
  FileText,
  UserX,
  Space,
  Sparkles,
  Eye,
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
import { EmptyState } from '../../../components/feedback/EmptyState';
import { LoadingSkeleton } from '../../../components/feedback/LoadingSkeleton';
import { formatDate, extractErrorMessage } from '../../../utils/format';

const PERSONALIZATION_TOKENS = [
  '{{firstName}}',
  '{{lastName}}',
  '{{fullName}}',
  '{{email}}',
  '{{company}}',
  '{{city}}',
];

const BLOCK_DEFS = [
  { type: 'logo', label: 'Logo', icon: ImageIcon, defaults: { src: '', alt: 'Company Logo', width: 150, align: 'center', paddingTop: 18, paddingBottom: 12, paddingX: 24 } },
  { type: 'heading', label: 'Heading', icon: Heading, defaults: { content: 'Special Offer Just for You, {{firstName}}', fontSize: 26, color: '#0f172a', align: 'center', paddingTop: 14, paddingBottom: 8, paddingX: 24 } },
  { type: 'text', label: 'Text', icon: Type, defaults: { content: 'Write your message here. Keep it short, clear, and focused on how you can help your reader.', fontSize: 15, color: '#334155', align: 'left', paddingTop: 8, paddingBottom: 12, paddingX: 24 } },
  { type: 'image', label: 'Image', icon: ImageIcon, defaults: { src: '', alt: 'Campaign banner', width: 552, borderRadius: 8, href: '', align: 'center', paddingTop: 8, paddingBottom: 12, paddingX: 24 } },
  { type: 'button', label: 'Button', icon: Square, defaults: { label: 'Get Started', href: 'https://', buttonColor: '#4f46e5', textColor: '#ffffff', borderRadius: 8, fontSize: 15, align: 'center', paddingTop: 12, paddingBottom: 16, paddingX: 24 } },
  { type: 'two_column', label: 'Two Columns', icon: Columns, defaults: { left: { heading: 'Feature One', text: 'Describe the key benefit clearly.' }, right: { heading: 'Feature Two', text: 'Share a second highlight or offer.' }, paddingTop: 12, paddingBottom: 12, paddingX: 16 } },
  { type: 'divider', label: 'Divider', icon: Minus, defaults: { lineColor: '#e2e8f0', thickness: 1, paddingTop: 10, paddingBottom: 10, paddingX: 24 } },
  { type: 'spacer', label: 'Spacer', icon: Space, defaults: { height: 24 } },
  { type: 'social', label: 'Social Links', icon: Share2, defaults: { align: 'center', links: [{ label: 'Website', url: 'https://' }, { label: 'LinkedIn', url: 'https://' }, { label: 'Instagram', url: 'https://' }], paddingTop: 12, paddingBottom: 12, paddingX: 24 } },
  { type: 'footer', label: 'Footer', icon: FileText, defaults: { content: 'You are receiving this email from our team.', color: '#64748b', backgroundColor: '#f8fafc', align: 'center', paddingTop: 16, paddingBottom: 12, paddingX: 24 } },
  { type: 'unsubscribe', label: 'Unsubscribe', icon: UserX, defaults: { content: 'Do not want to receive these emails?', label: 'Unsubscribe', color: '#64748b', backgroundColor: '#f8fafc', paddingTop: 8, paddingBottom: 18, paddingX: 24 } },
];

const DEFAULT_THEME = {
  backgroundColor: '#f1f5f9',
  contentBgColor: '#ffffff',
  accentColor: '#4f46e5',
  textColor: '#1e293b',
  fontFamily: 'Arial, Helvetica, sans-serif',
  maxWidth: 600,
};

function makeBlock(type) {
  const def = BLOCK_DEFS.find((d) => d.type === type) || BLOCK_DEFS[2];
  return {
    id: `blk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
    type: def.type,
    ...JSON.parse(JSON.stringify(def.defaults)),
  };
}

function InlineEditable({ value, onChange, onFocus, singleLine = false, placeholder = 'Click to edit...', style = {}, className = '' }) {
  const ref = useRef(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [value, style.fontSize, style.textAlign]);

  return (
    <textarea
      ref={ref}
      rows={1}
      value={value || ''}
      placeholder={placeholder}
      draggable={false}
      onFocus={onFocus}
      onMouseDown={(e) => e.stopPropagation()}
      onDragStart={(e) => e.stopPropagation()}
      onKeyDown={(e) => {
        if (singleLine && e.key === 'Enter') {
          e.preventDefault();
          e.currentTarget.blur();
        }
      }}
      onChange={(e) => onChange(singleLine ? e.target.value.replace(/\r?\n/g, ' ') : e.target.value)}
      className={`w-full bg-transparent border border-transparent hover:border-indigo-300/60 focus:border-indigo-400 focus:bg-white/20 rounded-md outline-none resize-none overflow-hidden transition-colors cursor-text ${className}`}
      style={style}
    />
  );
}

export function MarketingTemplatesPage() {
  const { user, hasPermission } = useAuth();
  const toast = useToast();
  const canManage = user?.role === 'ADMIN' || hasPermission('email_marketing.manage_templates');

  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [uploadingImg, setUploadingImg] = useState(false);
  const [loadingDefaults, setLoadingDefaults] = useState(false);
  const [previewTpl, setPreviewTpl] = useState(null);
  const [previewTplMode, setPreviewTplMode] = useState('desktop');

  const [meta, setMeta] = useState({ name: '', category: 'Newsletter', subject: '', previewText: '', scope: 'global' });
  const [theme, setTheme] = useState(DEFAULT_THEME);
  const [blocks, setBlocks] = useState([]);
  const [selectedId, setSelectedId] = useState(null);
  const [previewMode, setPreviewMode] = useState('desktop');
  const [dragIdx, setDragIdx] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data } = await apiClient.get('/v1/email-marketing/templates?limit=100');
      setItems(data?.data?.items || []);
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [toast]);

  useEffect(() => {
    load();
  }, [load]);

  const openNew = () => {
    const initialBlocks = [makeBlock('heading'), makeBlock('text'), makeBlock('button'), makeBlock('divider'), makeBlock('unsubscribe')];
    setEditingId(null);
    setMeta({ name: '', category: 'Promotion', subject: '', previewText: '', scope: user?.role === 'ADMIN' ? 'global' : 'personal' });
    setTheme(DEFAULT_THEME);
    setBlocks(initialBlocks);
    setSelectedId(initialBlocks[0].id);
    setBuilderOpen(true);
  };

  const openEdit = (tpl) => {
    setEditingId(tpl._id);
    setMeta({
      name: tpl.name || '',
      category: tpl.category || 'Newsletter',
      subject: tpl.subject || '',
      previewText: tpl.previewText || '',
      scope: tpl.scope || 'global',
    });
    setTheme({ ...DEFAULT_THEME, ...(tpl.theme || {}) });
    const list = Array.isArray(tpl.blocks) ? tpl.blocks : [];
    setBlocks(list);
    setSelectedId(list[0]?.id || null);
    setBuilderOpen(true);
  };

  const addBlock = (type) => {
    const b = makeBlock(type);
    setBlocks((prev) => [...prev, b]);
    setSelectedId(b.id);
  };

  const moveBlock = (idx, dir) => {
    const next = idx + dir;
    if (next < 0 || next >= blocks.length) return;
    const copy = [...blocks];
    [copy[idx], copy[next]] = [copy[next], copy[idx]];
    setBlocks(copy);
  };

  const handleDropReorder = (targetIdx) => {
    if (dragIdx === null || dragIdx === targetIdx) {
      setDragIdx(null);
      return;
    }
    const copy = [...blocks];
    const [moved] = copy.splice(dragIdx, 1);
    copy.splice(targetIdx, 0, moved);
    setBlocks(copy);
    setDragIdx(null);
  };

  const updateBlockById = (id, patch) => {
    setBlocks((prev) => prev.map((b) => (b.id === id ? { ...b, ...patch } : b)));
  };

  const updateSelected = (patch) => {
    setBlocks((prev) => prev.map((b) => (b.id === selectedId ? { ...b, ...patch } : b)));
  };

  const removeBlock = (id) => {
    setBlocks((prev) => prev.filter((b) => b.id !== id));
    if (selectedId === id) setSelectedId(null);
  };

  const handleImageUpload = async (e, field = 'src') => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingImg(true);
    try {
      const fd = new FormData();
      fd.append('file', file);
      const { data } = await apiClient.post('/v1/email-marketing/assets', fd, {
        headers: { 'Content-Type': undefined },
      });
      const absUrl = `${window.location.origin}${data.data.url}`;
      updateSelected({ [field]: absUrl });
      toast.success('Image uploaded');
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setUploadingImg(false);
      e.target.value = '';
    }
  };

  const handleSave = async () => {
    if (!meta.name.trim()) return toast.error('Template name is required');
    setSaving(true);
    try {
      const payload = { ...meta, name: meta.name.trim(), theme, blocks };
      if (editingId) {
        await apiClient.patch(`/v1/email-marketing/templates/${editingId}`, payload);
        toast.success('Template saved');
      } else {
        await apiClient.post('/v1/email-marketing/templates', payload);
        toast.success('Template created');
      }
      setBuilderOpen(false);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const handleDuplicate = async (tpl) => {
    try {
      await apiClient.post(`/v1/email-marketing/templates/${tpl._id}/duplicate`);
      toast.success('Template duplicated');
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const handleLoadDefaults = async () => {
    setLoadingDefaults(true);
    try {
      const { data } = await apiClient.post('/v1/email-marketing/templates/load-defaults');
      const { created, skipped } = data?.data || {};
      if (created > 0) {
        toast.success(`Loaded ${created} starter campaign template${created === 1 ? '' : 's'}${skipped ? ` (${skipped} already existed)` : ''}`);
      } else {
        toast.success('All starter campaign templates are already loaded');
      }
      await load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    } finally {
      setLoadingDefaults(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await apiClient.delete(`/v1/email-marketing/templates/${deleteTarget._id}`);
      toast.success('Template deleted');
      setDeleteTarget(null);
      load();
    } catch (err) {
      toast.error(extractErrorMessage(err));
    }
  };

  const selected = blocks.find((b) => b.id === selectedId) || null;

  if (builderOpen) {
    return (
      <div className="space-y-4">
        <PageHeader
          title={editingId ? `Edit Template: ${meta.name || 'Untitled'}` : 'Visual Email Template Builder'}
          description="Drag & drop blocks, edit text, colors, images, and buttons — no HTML or CSS needed."
          actions={
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" icon={ArrowLeft} onClick={() => setBuilderOpen(false)}>Back</Button>
              <Button
                variant={previewMode === 'desktop' ? 'soft' : 'ghost'}
                size="sm"
                icon={Monitor}
                onClick={() => setPreviewMode('desktop')}
              >
                Desktop
              </Button>
              <Button
                variant={previewMode === 'mobile' ? 'soft' : 'ghost'}
                size="sm"
                icon={Smartphone}
                onClick={() => setPreviewMode('mobile')}
              >
                Mobile
              </Button>
              <Button icon={Save} loading={saving} onClick={handleSave}>Save Template</Button>
            </div>
          }
        />

        <SectionCard>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <Input label="Template Name" required value={meta.name} onChange={(e) => setMeta((m) => ({ ...m, name: e.target.value }))} placeholder="e.g. Monthly Newsletter" />
            <Select
              label="Category"
              value={meta.category}
              onChange={(e) => setMeta((m) => ({ ...m, category: e.target.value }))}
              options={['Newsletter', 'Promotion', 'Announcement', 'Product Launch', 'Event', 'Follow-up'].map((c) => ({ value: c, label: c }))}
            />
            <Input label="Default Subject" value={meta.subject} onChange={(e) => setMeta((m) => ({ ...m, subject: e.target.value }))} placeholder="e.g. Big updates for {{firstName}}" />
            <Input label="Preview Text" value={meta.previewText} onChange={(e) => setMeta((m) => ({ ...m, previewText: e.target.value }))} placeholder="Short inbox snippet..." />
          </div>
        </SectionCard>

        <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
          {/* Left: Block Palette + Theme */}
          <div className="xl:col-span-3 space-y-4">
            <SectionCard title="Add Blocks" subtitle="Click to add onto the canvas">
              <div className="grid grid-cols-2 gap-2">
                {BLOCK_DEFS.map((b) => {
                  const Icon = b.icon;
                  return (
                    <button
                      key={b.type}
                      type="button"
                      onClick={() => addBlock(b.type)}
                      className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white/70 px-2.5 py-2 text-xs font-medium text-slate-700 hover:border-indigo-400 hover:text-indigo-700 cursor-pointer transition-all"
                    >
                      <Icon className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{b.label}</span>
                    </button>
                  );
                })}
              </div>
            </SectionCard>

            <SectionCard title="Email Theme">
              <div className="space-y-3 text-xs">
                <div className="grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="text-slate-600 font-medium">Backdrop</span>
                    <input type="color" className="w-full h-8 rounded cursor-pointer" value={theme.backgroundColor} onChange={(e) => setTheme((t) => ({ ...t, backgroundColor: e.target.value }))} />
                  </label>
                  <label className="space-y-1">
                    <span className="text-slate-600 font-medium">Accent</span>
                    <input type="color" className="w-full h-8 rounded cursor-pointer" value={theme.accentColor} onChange={(e) => setTheme((t) => ({ ...t, accentColor: e.target.value }))} />
                  </label>
                </div>
                <Select
                  label="Font Family"
                  value={theme.fontFamily}
                  onChange={(e) => setTheme((t) => ({ ...t, fontFamily: e.target.value }))}
                  options={[
                    { value: 'Arial, Helvetica, sans-serif', label: 'Arial (Clean)' },
                    { value: 'Georgia, serif', label: 'Georgia (Classic)' },
                    { value: 'Verdana, sans-serif', label: 'Verdana' },
                    { value: 'Tahoma, sans-serif', label: 'Tahoma' },
                  ]}
                />
              </div>
            </SectionCard>
          </div>

          {/* Center: Live Email Canvas */}
          <div className="xl:col-span-6 space-y-2">
            <p className="text-[11px] text-slate-500 dark:text-slate-400 text-center">
              Click any text directly on the email to edit • Use the right panel for colors, images, links &amp; spacing
            </p>
            <div
              className="rounded-2xl p-4 sm:p-6 border border-slate-200/80 min-h-[520px] flex justify-center overflow-x-auto keep-paper"
              style={{ backgroundColor: theme.backgroundColor }}
            >
              <div
                className="w-full rounded-xl shadow-md overflow-hidden transition-all duration-300"
                style={{
                  maxWidth: previewMode === 'mobile' ? 375 : 600,
                  backgroundColor: theme.contentBgColor,
                  fontFamily: theme.fontFamily,
                }}
              >
                {blocks.length === 0 ? (
                  <div className="p-12 text-center text-sm text-slate-400">
                    Add blocks from the left panel to design your email.
                  </div>
                ) : (
                  blocks.map((block, idx) => {
                    const isSel = block.id === selectedId;
                    return (
                      <div
                        key={block.id}
                        draggable={!isSel}
                        onDragStart={() => setDragIdx(idx)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={() => handleDropReorder(idx)}
                        onClick={() => setSelectedId(block.id)}
                        className={`relative group transition-all ${
                          isSel ? 'ring-2 ring-indigo-500 ring-inset z-10' : 'hover:ring-1 hover:ring-indigo-300 hover:ring-inset cursor-pointer'
                        }`}
                        style={{
                          padding: `${block.paddingTop ?? 12}px ${block.paddingX ?? 24}px ${block.paddingBottom ?? 12}px`,
                          backgroundColor: block.backgroundColor || 'transparent',
                          textAlign: block.align || 'left',
                        }}
                      >
                        <div className={`${isSel ? 'flex' : 'hidden group-hover:flex'} items-center gap-0.5 absolute top-1 right-1 bg-slate-900/85 text-white rounded-lg p-0.5 z-20`}>
                          <span
                            draggable
                            onDragStart={(e) => {
                              e.stopPropagation();
                              setDragIdx(idx);
                            }}
                            className="p-1 cursor-grab"
                            title="Drag to reorder"
                          >
                            <GripVertical className="w-3 h-3" />
                          </span>
                          <button type="button" className="p-1 hover:text-indigo-300 cursor-pointer" title="Move up" onClick={(e) => { e.stopPropagation(); moveBlock(idx, -1); }}><ArrowUp className="w-3 h-3" /></button>
                          <button type="button" className="p-1 hover:text-indigo-300 cursor-pointer" title="Move down" onClick={(e) => { e.stopPropagation(); moveBlock(idx, 1); }}><ArrowDown className="w-3 h-3" /></button>
                          <button type="button" className="p-1 hover:text-rose-300 cursor-pointer" title="Delete block" onClick={(e) => { e.stopPropagation(); removeBlock(block.id); }}><Trash2 className="w-3 h-3" /></button>
                        </div>

                        {block.type === 'heading' && (
                          <InlineEditable
                            value={block.content}
                            onFocus={() => setSelectedId(block.id)}
                            onChange={(val) => updateBlockById(block.id, { content: val })}
                            placeholder="Write headline..."
                            style={{
                              fontSize: block.fontSize || 26,
                              color: block.color || '#0f172a',
                              fontWeight: 700,
                              lineHeight: 1.25,
                              textAlign: block.align || 'left',
                              fontFamily: theme.fontFamily,
                            }}
                          />
                        )}
                        {block.type === 'text' && (
                          <InlineEditable
                            value={block.content}
                            onFocus={() => setSelectedId(block.id)}
                            onChange={(val) => updateBlockById(block.id, { content: val })}
                            placeholder="Write your message..."
                            style={{
                              fontSize: block.fontSize || 15,
                              color: block.color || '#334155',
                              lineHeight: 1.6,
                              textAlign: block.align || 'left',
                              fontFamily: theme.fontFamily,
                            }}
                          />
                        )}
                        {(block.type === 'image' || block.type === 'logo') && (
                          block.src ? (
                            <img src={block.src} alt={block.alt || ''} style={{ maxWidth: '100%', width: block.width || 160, borderRadius: block.borderRadius || 0, display: 'inline-block' }} />
                          ) : (
                            <div className="border-2 border-dashed border-slate-300 rounded-lg py-6 text-xs text-slate-400">
                              Select this block to upload a {block.type} or paste an image URL
                            </div>
                          )
                        )}
                        {block.type === 'button' && (
                          <span
                            className="inline-block font-semibold"
                            style={{
                              backgroundColor: block.buttonColor || theme.accentColor,
                              color: block.textColor || '#ffffff',
                              borderRadius: block.borderRadius ?? 8,
                              fontSize: block.fontSize || 15,
                              padding: '10px 24px',
                            }}
                          >
                            <input
                              type="text"
                              value={block.label || ''}
                              onFocus={() => setSelectedId(block.id)}
                              onMouseDown={(e) => e.stopPropagation()}
                              onChange={(e) => updateBlockById(block.id, { label: e.target.value })}
                              placeholder="Button Text"
                              size={Math.max((block.label || 'Button Text').length, 6)}
                              className="bg-transparent border-0 outline-none text-center font-semibold cursor-text"
                              style={{ color: block.textColor || '#ffffff', fontSize: block.fontSize || 15 }}
                            />
                          </span>
                        )}
                        {block.type === 'divider' && (
                          <hr style={{ border: 0, borderTop: `${block.thickness || 1}px solid ${block.lineColor || '#e2e8f0'}` }} />
                        )}
                        {block.type === 'spacer' && (
                          <div style={{ height: block.height || 24 }} />
                        )}
                        {block.type === 'two_column' && (
                          <div className="grid grid-cols-2 gap-3 text-left text-xs text-slate-700">
                            <div className="bg-slate-50 rounded-lg p-3 space-y-1">
                              <InlineEditable
                                singleLine
                                value={block.left?.heading}
                                onFocus={() => setSelectedId(block.id)}
                                onChange={(val) => updateBlockById(block.id, { left: { ...(block.left || {}), heading: val } })}
                                placeholder="Left heading"
                                style={{ fontWeight: 700, fontSize: 13, color: '#0f172a', lineHeight: 1.3 }}
                              />
                              <InlineEditable
                                value={block.left?.text}
                                onFocus={() => setSelectedId(block.id)}
                                onChange={(val) => updateBlockById(block.id, { left: { ...(block.left || {}), text: val } })}
                                placeholder="Left text..."
                                style={{ fontSize: 12, color: '#334155', lineHeight: 1.5 }}
                              />
                            </div>
                            <div className="bg-slate-50 rounded-lg p-3 space-y-1">
                              <InlineEditable
                                singleLine
                                value={block.right?.heading}
                                onFocus={() => setSelectedId(block.id)}
                                onChange={(val) => updateBlockById(block.id, { right: { ...(block.right || {}), heading: val } })}
                                placeholder="Right heading"
                                style={{ fontWeight: 700, fontSize: 13, color: '#0f172a', lineHeight: 1.3 }}
                              />
                              <InlineEditable
                                value={block.right?.text}
                                onFocus={() => setSelectedId(block.id)}
                                onChange={(val) => updateBlockById(block.id, { right: { ...(block.right || {}), text: val } })}
                                placeholder="Right text..."
                                style={{ fontSize: 12, color: '#334155', lineHeight: 1.5 }}
                              />
                            </div>
                          </div>
                        )}
                        {block.type === 'social' && (
                          <div className="flex flex-wrap justify-center gap-2">
                            {(block.links || []).map((l, i) => (
                              <span key={i} className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
                                {l.label || 'Link'}
                              </span>
                            ))}
                          </div>
                        )}
                        {block.type === 'footer' && (
                          <InlineEditable
                            value={block.content}
                            onFocus={() => setSelectedId(block.id)}
                            onChange={(val) => updateBlockById(block.id, { content: val })}
                            placeholder="Footer text..."
                            style={{ fontSize: 12, color: block.color || '#64748b', lineHeight: 1.5, textAlign: block.align || 'center' }}
                          />
                        )}
                        {block.type === 'unsubscribe' && (
                          <div className="flex flex-wrap items-center justify-center gap-1" style={{ fontSize: 12, color: block.color || '#64748b' }}>
                            <input
                              type="text"
                              value={block.content || ''}
                              onFocus={() => setSelectedId(block.id)}
                              onMouseDown={(e) => e.stopPropagation()}
                              onChange={(e) => updateBlockById(block.id, { content: e.target.value })}
                              size={Math.max((block.content || '').length, 20)}
                              className="bg-transparent border border-transparent hover:border-indigo-300/60 focus:border-indigo-400 rounded px-1 outline-none text-center max-w-full cursor-text"
                              style={{ fontSize: 12, color: block.color || '#64748b' }}
                            />
                            <input
                              type="text"
                              value={block.label || ''}
                              onFocus={() => setSelectedId(block.id)}
                              onMouseDown={(e) => e.stopPropagation()}
                              onChange={(e) => updateBlockById(block.id, { label: e.target.value })}
                              size={Math.max((block.label || 'Unsubscribe').length, 8)}
                              className="bg-transparent border border-transparent hover:border-indigo-300/60 focus:border-indigo-400 rounded px-0.5 outline-none text-center underline cursor-text"
                              style={{ fontSize: 12, color: theme.accentColor }}
                            />
                          </div>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* Right: Block Inspector */}
          <div className="xl:col-span-3">
            <SectionCard title={selected ? `Edit ${selected.type.replace('_', ' ')}` : 'Block Settings'}>
              {!selected ? (
                <p className="text-xs text-slate-500">Click any block on the canvas to edit its text, colors, images, and spacing.</p>
              ) : (
                <div className="space-y-3 text-xs">
                  {(selected.type === 'heading' || selected.type === 'text' || selected.type === 'footer' || selected.type === 'unsubscribe') && (
                    <>
                      <Textarea
                        label="Content"
                        rows={selected.type === 'text' ? 4 : 2}
                        value={selected.content || ''}
                        onChange={(e) => updateSelected({ content: e.target.value })}
                      />
                      <div>
                        <p className="text-[11px] text-slate-500 mb-1">Insert personalization:</p>
                        <div className="flex flex-wrap gap-1">
                          {PERSONALIZATION_TOKENS.map((tok) => (
                            <button
                              key={tok}
                              type="button"
                              onClick={() => updateSelected({ content: `${selected.content || ''} ${tok}`.trim() })}
                              className="rounded-md bg-indigo-50 text-indigo-700 px-1.5 py-0.5 text-[10px] font-mono hover:bg-indigo-100 cursor-pointer"
                            >
                              {tok}
                            </button>
                          ))}
                        </div>
                      </div>
                    </>
                  )}

                  {(selected.type === 'image' || selected.type === 'logo') && (
                    <>
                      <Input label="Image URL" value={selected.src || ''} onChange={(e) => updateSelected({ src: e.target.value })} placeholder="https://..." />
                      <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 cursor-pointer hover:bg-slate-50">
                        <Upload className="w-3.5 h-3.5" />
                        {uploadingImg ? 'Uploading...' : 'Upload Image'}
                        <input type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
                      </label>
                      <Input label="Width (px)" type="number" value={selected.width || 160} onChange={(e) => updateSelected({ width: Number(e.target.value) })} />
                      <Input label="Click Link URL (optional)" value={selected.href || ''} onChange={(e) => updateSelected({ href: e.target.value })} placeholder="https://..." />
                    </>
                  )}

                  {selected.type === 'button' && (
                    <>
                      <Input label="Button Label" value={selected.label || ''} onChange={(e) => updateSelected({ label: e.target.value })} />
                      <Input label="Button Link URL" value={selected.href || ''} onChange={(e) => updateSelected({ href: e.target.value })} placeholder="https://..." />
                      <div className="grid grid-cols-2 gap-2">
                        <label className="space-y-1">
                          <span className="text-slate-600 font-medium">Button Color</span>
                          <input type="color" className="w-full h-8 rounded" value={selected.buttonColor || '#4f46e5'} onChange={(e) => updateSelected({ buttonColor: e.target.value })} />
                        </label>
                        <label className="space-y-1">
                          <span className="text-slate-600 font-medium">Text Color</span>
                          <input type="color" className="w-full h-8 rounded" value={selected.textColor || '#ffffff'} onChange={(e) => updateSelected({ textColor: e.target.value })} />
                        </label>
                      </div>
                    </>
                  )}

                  {selected.type === 'unsubscribe' && (
                    <Input label="Link Label" value={selected.label || ''} onChange={(e) => updateSelected({ label: e.target.value })} />
                  )}

                  {selected.type === 'two_column' && (
                    <div className="space-y-3">
                      <Input label="Left Heading" value={selected.left?.heading || ''} onChange={(e) => updateSelected({ left: { ...selected.left, heading: e.target.value } })} />
                      <Textarea label="Left Text" rows={2} value={selected.left?.text || ''} onChange={(e) => updateSelected({ left: { ...selected.left, text: e.target.value } })} />
                      <Input label="Right Heading" value={selected.right?.heading || ''} onChange={(e) => updateSelected({ right: { ...selected.right, heading: e.target.value } })} />
                      <Textarea label="Right Text" rows={2} value={selected.right?.text || ''} onChange={(e) => updateSelected({ right: { ...selected.right, text: e.target.value } })} />
                    </div>
                  )}

                  {selected.type === 'spacer' && (
                    <Input label="Height (px)" type="number" min={4} max={160} value={selected.height || 24} onChange={(e) => updateSelected({ height: Number(e.target.value) })} />
                  )}

                  {selected.type === 'social' && (
                    <div className="space-y-2">
                      {(selected.links || []).map((l, i) => (
                        <div key={i} className="grid grid-cols-2 gap-1.5">
                          <Input placeholder="Label" value={l.label || ''} onChange={(e) => {
                            const next = [...selected.links];
                            next[i] = { ...next[i], label: e.target.value };
                            updateSelected({ links: next });
                          }} />
                          <Input placeholder="https://..." value={l.url || ''} onChange={(e) => {
                            const next = [...selected.links];
                            next[i] = { ...next[i], url: e.target.value };
                            updateSelected({ links: next });
                          }} />
                        </div>
                      ))}
                    </div>
                  )}

                  {selected.type !== 'spacer' && selected.type !== 'divider' && (
                    <Select
                      label="Alignment"
                      value={selected.align || 'left'}
                      onChange={(e) => updateSelected({ align: e.target.value })}
                      options={[
                        { value: 'left', label: 'Left' },
                        { value: 'center', label: 'Center' },
                        { value: 'right', label: 'Right' },
                      ]}
                    />
                  )}

                  <div className="grid grid-cols-2 gap-2">
                    <Input label="Top Pad" type="number" value={selected.paddingTop ?? 12} onChange={(e) => updateSelected({ paddingTop: Number(e.target.value) })} />
                    <Input label="Bottom Pad" type="number" value={selected.paddingBottom ?? 12} onChange={(e) => updateSelected({ paddingBottom: Number(e.target.value) })} />
                  </div>
                </div>
              )}
            </SectionCard>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Marketing Email Templates"
        description="Build responsive drag-and-drop email designs with zero HTML/CSS required."
        actions={
          canManage ? (
            <div className="flex flex-wrap gap-2">
              <Button variant="secondary" icon={Sparkles} loading={loadingDefaults} onClick={handleLoadDefaults}>
                Load Starter Templates
              </Button>
              <Button icon={Plus} onClick={openNew}>Create Template</Button>
            </div>
          ) : null
        }
      />

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {[1, 2, 3].map((i) => <LoadingSkeleton key={i} className="h-44 rounded-2xl" />)}
        </div>
      ) : items.length === 0 ? (
        <SectionCard>
          <EmptyState
            title="No marketing email templates yet"
            description="Load 6 ready-to-use campaign templates in 1 click or build a custom drag-and-drop design from scratch."
            action={
              canManage ? (
                <div className="flex flex-wrap justify-center gap-2">
                  <Button variant="secondary" icon={Sparkles} loading={loadingDefaults} onClick={handleLoadDefaults}>
                    Load Starter Templates
                  </Button>
                  <Button icon={Plus} onClick={openNew}>Create Template</Button>
                </div>
              ) : null
            }
          />
        </SectionCard>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {items.map((tpl) => (
            <SectionCard key={tpl._id} className="flex flex-col">
              <div className="flex items-start justify-between gap-2 mb-2">
                <div className="min-w-0">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">{tpl.name}</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">{tpl.subject || 'No default subject'}</p>
                </div>
                <StatusBadge tone="indigo">{tpl.category}</StatusBadge>
              </div>
              {tpl.description && (
                <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 mb-2">{tpl.description}</p>
              )}
              <p className="text-[11px] text-slate-400 mb-4">
                {(tpl.blocks || []).length} blocks · Used {tpl.usageCount || 0}× · Updated {formatDate(tpl.updatedAt)}
              </p>
              <div className="flex flex-wrap items-center gap-1.5 pt-3 border-t border-slate-100 dark:border-white/10 mt-auto">
                <Button size="sm" variant="soft" icon={Eye} onClick={() => { setPreviewTplMode('desktop'); setPreviewTpl(tpl); }}>Preview</Button>
                {canManage && (
                  <>
                    <Button size="sm" variant="secondary" icon={Edit2} onClick={() => openEdit(tpl)}>Edit</Button>
                    <Button size="sm" variant="ghost" icon={Copy} onClick={() => handleDuplicate(tpl)}>Duplicate</Button>
                    <Button size="sm" variant="ghost" icon={Trash2} onClick={() => setDeleteTarget(tpl)} />
                  </>
                )}
              </div>
            </SectionCard>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(previewTpl)}
        onClose={() => setPreviewTpl(null)}
        title={previewTpl?.name || 'Template Preview'}
        description={previewTpl?.subject ? `Subject: ${previewTpl.subject}` : 'Preview how your campaign email will look to recipients.'}
        size="xl"
        footer={
          <div className="flex w-full flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Button size="sm" variant={previewTplMode === 'desktop' ? 'soft' : 'ghost'} icon={Monitor} onClick={() => setPreviewTplMode('desktop')}>Desktop</Button>
              <Button size="sm" variant={previewTplMode === 'mobile' ? 'soft' : 'ghost'} icon={Smartphone} onClick={() => setPreviewTplMode('mobile')}>Mobile</Button>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="secondary" onClick={() => setPreviewTpl(null)}>Close</Button>
              {canManage && previewTpl && (
                <Button icon={Edit2} onClick={() => { const t = previewTpl; setPreviewTpl(null); openEdit(t); }}>
                  Edit Template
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
            style={{ width: previewTplMode === 'mobile' ? '375px' : '100%', maxWidth: '680px', height: '520px' }}
            className="rounded-xl border border-slate-200 dark:border-white/10 bg-white shadow-sm transition-all duration-200"
          />
        </div>
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onClose={() => setDeleteTarget(null)}
        onConfirm={handleDelete}
        title="Delete Marketing Template?"
        message={`Delete "${deleteTarget?.name || ''}"? Campaigns already sent will keep their saved HTML snapshot.`}
        confirmLabel="Delete"
        variant="danger"
      />
    </div>
  );
}
