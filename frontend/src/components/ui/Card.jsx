import React from 'react';
import { cn } from '../../utils/format';

export function SectionCard({ title, subtitle, action, children, className = '', bodyClassName = '' }) {
  return (
    <section className={cn('liquid-glass rounded-2xl overflow-hidden', className)}>
      {(title || action) && (
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-white/40 dark:border-white/10 px-5 py-4">
          <div>
            {title && <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">{title}</h2>}
            {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>}
          </div>
          {action && <div className="flex items-center gap-2 shrink-0">{action}</div>}
        </div>
      )}
      <div className={cn('p-5', bodyClassName)}>{children}</div>
    </section>
  );
}

export function StatCard({ label, value, icon: Icon, helper, tone = 'indigo', onClick }) {
  const toneClasses = {
    indigo: 'bg-indigo-500/14 text-indigo-600 ring-1 ring-indigo-500/20 dark:bg-indigo-400/20 dark:text-indigo-200 dark:ring-indigo-300/25',
    emerald: 'bg-emerald-500/14 text-emerald-600 ring-1 ring-emerald-500/20 dark:bg-emerald-400/20 dark:text-emerald-200 dark:ring-emerald-300/25',
    amber: 'bg-amber-500/14 text-amber-600 ring-1 ring-amber-500/20 dark:bg-amber-400/20 dark:text-amber-200 dark:ring-amber-300/25',
    red: 'bg-rose-500/14 text-rose-600 ring-1 ring-rose-500/20 dark:bg-rose-400/20 dark:text-rose-200 dark:ring-rose-300/25',
    blue: 'bg-sky-500/14 text-sky-600 ring-1 ring-sky-500/20 dark:bg-sky-400/20 dark:text-sky-200 dark:ring-sky-300/25',
    slate: 'bg-slate-500/12 text-slate-600 ring-1 ring-slate-500/15 dark:bg-white/10 dark:text-slate-300 dark:ring-white/15',
  };

  return (
    <div
      onClick={onClick}
      role={onClick ? 'button' : undefined}
      tabIndex={onClick ? 0 : undefined}
      className={cn(
        'liquid-glass liquid-shimmer rounded-2xl p-5 transition-all duration-200',
        onClick && 'cursor-pointer hover:-translate-y-1 hover:shadow-xl'
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold text-slate-500 dark:text-slate-400 uppercase tracking-wider">{label}</p>
          <p className="mt-2 text-2xl font-bold text-slate-900 dark:text-white tracking-tight truncate">{value}</p>
          {helper && <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{helper}</p>}
        </div>
        {Icon && (
          <div className={cn('w-10 h-10 rounded-xl flex items-center justify-center shrink-0 backdrop-blur-sm', toneClasses[tone] || toneClasses.indigo)}>
            <Icon className="w-5 h-5" />
          </div>
        )}
      </div>
    </div>
  );
}
