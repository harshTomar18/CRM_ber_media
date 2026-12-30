import React from 'react';
import { EmptyState } from '../feedback/EmptyState';
import { TrendingUp } from 'lucide-react';

export function TrendBarChart({ items = [], emptyTitle = 'No recent trend data' }) {
  if (!items.length) {
    return <EmptyState icon={TrendingUp} title={emptyTitle} description="Daily lead volume over the last 14 days will appear here." />;
  }

  const max = Math.max(...items.map((i) => Number(i.count) || 0), 1);

  return (
    <div className="flex items-end gap-2 h-44 pt-4">
      {items.map((item) => {
        const heightPct = Math.max(6, Math.round((Number(item.count) / max) * 100));
        const shortDate = item.date?.slice(5) || item.date;
        return (
          <div key={item.date} className="flex-1 flex flex-col items-center gap-1.5 min-w-0 group">
            <span className="text-[11px] font-semibold text-slate-700 opacity-80 group-hover:opacity-100">
              {item.count}
            </span>
            <div className="w-full max-w-[36px] flex-1 flex items-end bg-slate-100/70 rounded-t-md overflow-hidden">
              <div
                className="w-full bg-indigo-500 group-hover:bg-indigo-600 rounded-t-md transition-all"
                style={{ height: `${heightPct}%` }}
                title={`${item.date}: ${item.count}`}
              />
            </div>
            <span className="text-[10px] text-slate-500 truncate w-full text-center">{shortDate}</span>
          </div>
        );
      })}
    </div>
  );
}
