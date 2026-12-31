import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Button } from '../ui/Button';

export function Pagination({ pagination, onPageChange }) {
  if (!pagination || !pagination.total || pagination.total <= 0) return null;
  const { page = 1, totalPages = 1, total, limit = 20 } = pagination;
  const start = (page - 1) * limit + 1;
  const end = Math.min(total, page * limit);

  return (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-3 border-t border-slate-100 dark:border-white/10 px-5 py-3 text-xs text-slate-500 dark:text-slate-400">
      <span>
        Showing <strong className="text-slate-700 dark:text-slate-200">{start}</strong>–<strong className="text-slate-700 dark:text-slate-200">{end}</strong> of{' '}
        <strong className="text-slate-700 dark:text-slate-200">{total}</strong>
      </span>
      <div className="flex items-center gap-2">
        <Button
          size="sm"
          variant="secondary"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          icon={ChevronLeft}
        >
          Prev
        </Button>
        <span className="px-2 font-medium text-slate-700 dark:text-slate-200 tabular-nums">
          {page} / {totalPages}
        </span>
        <Button
          size="sm"
          variant="secondary"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
        >
          Next
          <ChevronRight className="w-4 h-4" />
        </Button>
      </div>
    </div>
  );
}
