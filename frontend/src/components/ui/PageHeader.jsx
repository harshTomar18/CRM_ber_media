import React from 'react';

export function PageHeader({ title, description, actions, breadcrumb, badge = null, stacked = false }) {
  return (
    <div className="mb-6 space-y-3">
      {breadcrumb && (
        <div className="text-xs text-slate-500 flex items-center gap-1.5">{breadcrumb}</div>
      )}
      <div
        className={
          stacked
            ? 'flex flex-col gap-3'
            : 'flex flex-col gap-3 md:flex-row md:flex-wrap md:items-center md:justify-between'
        }
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight break-words">
              {title}
            </h1>
            {badge}
          </div>
          {description && (
            <p className="mt-1 text-sm text-slate-500 break-words">{description}</p>
          )}
        </div>
        {actions && (
          <div
            className={
              stacked
                ? 'flex flex-wrap items-center gap-2 pt-3 border-t border-slate-200/80'
                : 'flex flex-wrap items-center gap-2'
            }
          >
            {actions}
          </div>
        )}
      </div>
    </div>
  );
}
