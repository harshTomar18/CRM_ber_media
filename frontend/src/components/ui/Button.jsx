import React from 'react';
import { Loader2 } from 'lucide-react';
import { cn } from '../../utils/format';

const VARIANTS = {
  primary: 'liquid-btn-primary focus-visible:ring-indigo-400',
  secondary: 'liquid-btn-secondary focus-visible:ring-slate-400',
  danger: 'bg-gradient-to-br from-rose-500 to-red-600 text-white hover:brightness-105 focus-visible:ring-rose-400 border-white/25 shadow-md shadow-rose-500/30',
  ghost: 'bg-transparent text-slate-600 hover:bg-white/55 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white border-transparent',
  soft: 'bg-indigo-500/12 text-indigo-700 hover:bg-indigo-500/20 dark:bg-indigo-400/20 dark:text-indigo-200 dark:hover:bg-indigo-400/30 border-indigo-400/20 backdrop-blur-sm',
};

const SIZES = {
  sm: 'h-8 px-3 text-xs gap-1.5',
  md: 'h-9.5 px-4 text-sm gap-2',
  lg: 'h-11 px-5 text-sm gap-2',
};

export function Button({
  children,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  type = 'button',
  className = '',
  icon: Icon = null,
  ...props
}) {
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={cn(
        'inline-flex items-center justify-center rounded-xl border font-medium transition-all duration-200 cursor-pointer whitespace-nowrap active:scale-[0.98]',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1',
        'disabled:opacity-55 disabled:cursor-not-allowed disabled:active:scale-100',
        VARIANTS[variant] || VARIANTS.primary,
        SIZES[size] || SIZES.md,
        className
      )}
      {...props}
    >
      {loading ? (
        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
      ) : Icon ? (
        <Icon className="w-4 h-4 shrink-0" />
      ) : null}
      {children}
    </button>
  );
}
