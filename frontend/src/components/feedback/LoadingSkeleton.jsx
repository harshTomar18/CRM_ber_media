import React from 'react';
import { cn } from '../../utils/format';

export function LoadingSkeleton({ className = '' }) {
  return <div className={cn('animate-pulse rounded-lg bg-slate-200/70', className)} />;
}

export function PageLoader() {
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="space-y-2">
          <LoadingSkeleton className="h-7 w-48" />
          <LoadingSkeleton className="h-4 w-72" />
        </div>
        <LoadingSkeleton className="h-9 w-28" />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {[1, 2, 3, 4].map((i) => (
          <LoadingSkeleton key={i} className="h-28 w-full rounded-xl" />
        ))}
      </div>
      <LoadingSkeleton className="h-72 w-full rounded-xl" />
    </div>
  );
}
