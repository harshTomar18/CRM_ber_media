import React from 'react';
import { EmptyState } from '../feedback/EmptyState';
import { BarChart3 } from 'lucide-react';

export function BarListChart({
  items = [],
  labelKey = 'name',
  valueKey = 'count',
  subLabel = null,
  colorKey = null,
  emptyTitle = 'No data yet',
  emptyDescription = 'Metrics appear automatically as records are created.',
}) {
  if (!items.length || items.every((i) => !i[valueKey])) {
    return <EmptyState icon={BarChart3} title={emptyTitle} description={emptyDescription} />;
  }

  const max = Math.max(...items.map((i) => Number(i[valueKey]) || 0), 1);

  return (
    <div className="space-y-3.5">
      {items.map((item, idx) => {
        const val = Number(item[valueKey]) || 0;
        const pct = Math.max(2, Math.round((val / max) * 100));
        const barColor = (colorKey && item[colorKey]) || '#4F46E5';
        return (
          <div key={item[labelKey] || idx}>
            <div className="flex items-center justify-between gap-2 text-xs mb-1">
              <span className="font-medium text-slate-700 truncate">{item[labelKey]}</span>
              <span className="text-slate-500 whitespace-nowrap shrink-0">
                <strong className="text-slate-900">{val}</strong>
                {subLabel ? ` · ${subLabel(item)}` : ''}
              </span>
            </div>
            <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{ width: `${val === 0 ? 0 : pct}%`, backgroundColor: barColor }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
