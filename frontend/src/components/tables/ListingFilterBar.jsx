import React, { useEffect, useState } from 'react';
import { Search, X, Filter } from 'lucide-react';
import { apiClient } from '../../services/api/apiClient';
import { useAuth } from '../../app/providers/AuthProvider';

/**
 * Fetches scoped website options and assignable user options once for filter dropdowns.
 * Zero hardcoded business data — strictly populated from MongoDB APIs.
 */
export function useFilterOptions({ websites: needWebsites = true, users: needUsers = true } = {}) {
  const { user } = useAuth();
  const canLoadUsers = needUsers && user?.role && user.role !== 'SALESPERSON';
  const [websites, setWebsites] = useState([]);
  const [users, setUsers] = useState([]);

  useEffect(() => {
    let active = true;
    const reqs = [];
    if (needWebsites) {
      reqs.push(
        apiClient
          .get('/websites/options')
          .then((r) => {
            if (active) setWebsites(r.data?.data?.items || []);
          })
          .catch(() => {})
      );
    }
    if (canLoadUsers) {
      reqs.push(
        apiClient
          .get('/users/assignable')
          .then((r) => {
            if (active) setUsers(r.data?.data?.items || []);
          })
          .catch(() => {})
      );
    }
    Promise.all(reqs);
    return () => {
      active = false;
    };
  }, [needWebsites, canLoadUsers]);

  return { websites, users, canFilterOwner: canLoadUsers };
}

/**
 * Unified, responsive filter bar used across all CRM listing pages.
 * Supports search, website, owner/representative, custom dropdowns, and date range (from/to).
 */
export function ListingFilterBar({
  values = {},
  onChange,
  onClear,
  searchPlaceholder = 'Search...',
  showSearch = true,
  showWebsite = true,
  websites = [],
  showOwner = false,
  ownerKey = 'ownerId',
  ownerLabel = 'All Representatives',
  users = [],
  extraSelects = [],
  showDates = true,
  dateFromLabel = 'From',
  dateToLabel = 'To',
  className = '',
}) {
  const set = (key, value) => {
    if (onChange) onChange(key, value);
  };

  const activeCount = Object.entries(values).filter(([k, v]) => {
    if (k === 'page' || k === 'sort' || k === 'bucket') return false;
    return v !== undefined && v !== null && String(v).trim() !== '';
  }).length;

  const handleClear = () => {
    if (onClear) {
      onClear();
    } else if (onChange) {
      Object.keys(values).forEach((k) => {
        if (k === 'page') set(k, 1);
        else if (k === 'sort') return;
        else set(k, '');
      });
    }
  };

  const controlCls =
    'w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:border-indigo-400 transition-colors';

  return (
    <div className={`bg-white rounded-xl border border-slate-200 p-3 space-y-2.5 ${className}`}>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6 gap-2.5">
        {showSearch && (
          <div className="relative sm:col-span-2 lg:col-span-2 xl:col-span-2">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
            <input
              type="text"
              placeholder={searchPlaceholder}
              value={values.search || ''}
              onChange={(e) => set('search', e.target.value)}
              className={`${controlCls} pl-8`}
            />
          </div>
        )}

        {showWebsite && (
          <select
            aria-label="Filter by website"
            value={values.websiteId || ''}
            onChange={(e) => set('websiteId', e.target.value)}
            className={controlCls}
          >
            <option value="">All Websites</option>
            {websites.map((w) => (
              <option key={w._id} value={w._id}>
                {w.name}
              </option>
            ))}
          </select>
        )}

        {showOwner && (
          <select
            aria-label="Filter by representative"
            value={values[ownerKey] || ''}
            onChange={(e) => set(ownerKey, e.target.value)}
            className={controlCls}
          >
            <option value="">{ownerLabel}</option>
            {users.map((u) => (
              <option key={u._id} value={u._id}>
                {u.name}
              </option>
            ))}
          </select>
        )}

        {extraSelects.map((sel) => (
          <select
            key={sel.key}
            aria-label={sel.placeholder || sel.key}
            value={values[sel.key] || ''}
            onChange={(e) => set(sel.key, e.target.value)}
            className={controlCls}
          >
            {sel.placeholder !== undefined && <option value="">{sel.placeholder}</option>}
            {(sel.options || []).map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        ))}

        {showDates && (
          <>
            <div className="relative">
              <span className="pointer-events-none absolute -top-1.5 left-2 bg-white px-1 text-[10px] font-medium text-slate-400">
                {dateFromLabel}
              </span>
              <input
                type="date"
                aria-label={dateFromLabel}
                value={values.dateFrom || ''}
                onChange={(e) => set('dateFrom', e.target.value)}
                className={controlCls}
              />
            </div>
            <div className="relative">
              <span className="pointer-events-none absolute -top-1.5 left-2 bg-white px-1 text-[10px] font-medium text-slate-400">
                {dateToLabel}
              </span>
              <input
                type="date"
                aria-label={dateToLabel}
                value={values.dateTo || ''}
                onChange={(e) => set('dateTo', e.target.value)}
                className={controlCls}
              />
            </div>
          </>
        )}
      </div>

      {activeCount > 0 && (
        <div className="flex items-center justify-between pt-1 border-t border-slate-100 text-[11px]">
          <span className="inline-flex items-center gap-1.5 text-slate-500">
            <Filter className="w-3 h-3 text-indigo-500" />
            <span className="font-semibold text-indigo-700">{activeCount}</span> active filter{activeCount === 1 ? '' : 's'}
          </span>
          <button
            type="button"
            onClick={handleClear}
            className="inline-flex items-center gap-1 font-medium text-slate-600 hover:text-red-600 cursor-pointer transition-colors"
          >
            <X className="w-3.5 h-3.5" /> Clear filters
          </button>
        </div>
      )}
    </div>
  );
}
