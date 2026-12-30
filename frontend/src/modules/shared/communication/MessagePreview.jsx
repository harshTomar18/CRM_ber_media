import React from 'react';
import { Mail } from 'lucide-react';

export function EmailPreview({ subject = '', bodyHtml = '', bodyText = '', recipient = '' }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white overflow-hidden">
      <div className="border-b border-slate-100 bg-slate-50 px-4 py-2.5 flex items-center gap-2 text-xs text-slate-500">
        <Mail className="w-3.5 h-3.5 text-indigo-600" />
        <span className="font-semibold text-slate-700">Email Preview</span>
        {recipient && <span className="ml-auto truncate">To: {recipient}</span>}
      </div>
      <div className="p-4 space-y-2">
        <p className="text-sm font-semibold text-slate-900 border-b border-slate-100 pb-2">
          {subject || '(No subject)'}
        </p>
        {bodyHtml ? (
          <div
            className="text-sm text-slate-700 leading-relaxed [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:mb-2"
            dangerouslySetInnerHTML={{ __html: bodyHtml }}
          />
        ) : (
          <p className="text-sm text-slate-700 whitespace-pre-wrap leading-relaxed">
            {bodyText || '(Empty message)'}
          </p>
        )}
      </div>
    </div>
  );
}
