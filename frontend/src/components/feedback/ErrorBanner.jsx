import React from 'react';
import { AlertTriangle, RotateCw } from 'lucide-react';
import { Button } from '../ui/Button';

export function ErrorBanner({ message = 'Failed to load data.', onRetry }) {
  return (
    <div className="rounded-xl border border-red-200 bg-red-50 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="flex items-start gap-2.5 text-sm text-red-800">
        <AlertTriangle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
        <span>{message}</span>
      </div>
      {onRetry && (
        <Button size="sm" variant="secondary" icon={RotateCw} onClick={onRetry}>
          Retry
        </Button>
      )}
    </div>
  );
}
