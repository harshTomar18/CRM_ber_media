import React from 'react';
import { Copy, Edit2, Trash2, Send } from 'lucide-react';
import { StatusBadge } from '../../../components/ui/Badge';
import { Button } from '../../../components/ui/Button';

export function TemplateCard({
  template,
  onEdit,
  onDuplicate,
  onDelete,
  onUse,
  extraBadge = null,
}) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-xs flex flex-col justify-between gap-3 hover:border-indigo-200 transition-colors">
      <div>
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <h3 className="text-sm font-semibold text-slate-900 truncate">{template.name}</h3>
            <p className="text-xs text-slate-500 mt-0.5 truncate">{template.category}</p>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-1 shrink-0">
            <StatusBadge tone="indigo">{template.scope}</StatusBadge>
            {extraBadge}
          </div>
        </div>

        <p className="mt-2.5 text-xs text-slate-600 line-clamp-2">{template.subject}</p>

        <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
          <span>Used {template.usageCount || 0} time(s)</span>
          <span>· v{template.version || 1}</span>
          {!template.isActive && <StatusBadge tone="slate">Inactive</StatusBadge>}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
        {onUse && (
          <Button size="sm" variant="soft" icon={Send} onClick={() => onUse(template)}>
            Use
          </Button>
        )}
        {onEdit && template.canEdit && (
          <Button size="sm" variant="ghost" icon={Edit2} onClick={() => onEdit(template)}>
            Edit
          </Button>
        )}
        {onDuplicate && (
          <Button size="sm" variant="ghost" icon={Copy} onClick={() => onDuplicate(template)}>
            Copy
          </Button>
        )}
        {onDelete && template.canEdit && (
          <Button size="sm" variant="ghost" icon={Trash2} onClick={() => onDelete(template)}>
            Delete
          </Button>
        )}
      </div>
    </div>
  );
}
