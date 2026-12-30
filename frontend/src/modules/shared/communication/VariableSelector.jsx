import React, { useState, useRef, useEffect } from 'react';
import { ChevronDown, Braces } from 'lucide-react';

export function VariableSelector({ variables = [], onInsert, label = 'Insert Variable' }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    const close = (e) => {
      if (ref.current && !ref.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);

  const grouped = variables.reduce((acc, v) => {
    const g = v.group || 'Other';
    acc[g] = acc[g] || [];
    acc[g].push(v);
    return acc;
  }, {});

  return (
    <div ref={ref} className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
      >
        <Braces className="w-3.5 h-3.5 text-indigo-600" />
        {label}
        <ChevronDown className="w-3.5 h-3.5 text-slate-400" />
      </button>

      {open && (
        <div className="absolute right-0 sm:left-0 mt-1.5 w-60 max-h-72 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg z-40 p-1.5">
          {Object.keys(grouped).length === 0 ? (
            <p className="p-2 text-xs text-slate-500">No variables available.</p>
          ) : (
            Object.entries(grouped).map(([group, list]) => (
              <div key={group} className="mb-1.5 last:mb-0">
                <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  {group}
                </p>
                {list.map((v) => (
                  <button
                    key={v.key}
                    type="button"
                    onClick={() => {
                      onInsert(`{{${v.key}}}`);
                      setOpen(false);
                    }}
                    className="w-full text-left rounded-md px-2.5 py-1.5 text-xs text-slate-700 hover:bg-indigo-50 hover:text-indigo-700 cursor-pointer"
                  >
                    {v.label}
                  </button>
                ))}
              </div>
            ))
          )}
        </div>
      )}
    </div>
  );
}
