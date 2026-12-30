import React from 'react';
import { Sun, Moon } from 'lucide-react';
import { useTheme } from '../../app/providers/ThemeProvider';
import { cn } from '../../utils/format';

export function ThemeToggle({ className = '', showLabel = false }) {
  const { isDark, toggleTheme } = useTheme();

  return (
    <button
      type="button"
      onClick={toggleTheme}
      role="switch"
      aria-checked={isDark}
      aria-label={isDark ? 'Switch to light theme' : 'Switch to dark theme'}
      title={isDark ? 'Switch to Light Liquid Glass' : 'Switch to Dark Liquid Glass'}
      className={cn(
        'liquid-toggle group relative inline-flex items-center gap-2 rounded-full p-1 transition-all duration-300 cursor-pointer shrink-0 select-none',
        className
      )}
    >
      <span
        className={cn(
          'relative flex items-center justify-between w-12 h-6 rounded-full px-1 transition-colors duration-300',
          isDark ? 'bg-indigo-500/30' : 'bg-sky-500/15'
        )}
      >
        <Sun className={cn('w-3.5 h-3.5 transition-all duration-300 z-10', !isDark ? 'text-amber-500 scale-100' : 'text-slate-400 scale-75 opacity-60')} />
        <Moon className={cn('w-3.5 h-3.5 transition-all duration-300 z-10', isDark ? 'text-sky-200 scale-100' : 'text-slate-400 scale-75 opacity-60')} />
        <span
          className={cn(
            'absolute top-0.5 w-5 h-5 rounded-full transition-all duration-300 ease-out shadow-md',
            isDark
              ? 'left-[26px] bg-gradient-to-br from-indigo-400 to-cyan-400 shadow-indigo-500/40'
              : 'left-0.5 shadow-sky-900/15'
          )}
          style={!isDark ? { backgroundColor: '#ffffff' } : undefined}
        />
      </span>
      {showLabel && (
        <span className="pr-2 text-xs font-medium text-slate-700 dark:text-slate-200">
          {isDark ? 'Dark' : 'Light'}
        </span>
      )}
    </button>
  );
}
