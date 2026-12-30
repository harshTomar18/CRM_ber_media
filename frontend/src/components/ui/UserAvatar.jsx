import React from 'react';
import { getInitials, cn } from '../../utils/format';

const SIZES = {
  sm: 'w-7 h-7 text-xs',
  md: 'w-9 h-9 text-xs',
  lg: 'w-11 h-11 text-sm',
};

export function UserAvatar({ name = '', size = 'md', className = '' }) {
  return (
    <div
      className={cn(
        'inline-flex items-center justify-center rounded-full bg-indigo-100 text-indigo-700 font-semibold shrink-0 select-none',
        SIZES[size] || SIZES.md,
        className
      )}
      aria-hidden="true"
    >
      {getInitials(name)}
    </div>
  );
}
