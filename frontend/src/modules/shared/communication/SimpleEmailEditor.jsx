import React, { useRef, useEffect } from 'react';
import { Bold, Italic, List, ListOrdered, Undo2, Redo2 } from 'lucide-react';
import { VariableSelector } from './VariableSelector';

/**
 * Simple non-technical WYSIWYG email composer.
 * Never exposes HTML source code or Markdown syntax.
 */
export function SimpleEmailEditor({ value = '', onChange, variables = [], placeholder = 'Write your message here...' }) {
  const editorRef = useRef(null);
  const lastHtmlRef = useRef(null);

  useEffect(() => {
    const next = value || '';
    if (editorRef.current && next !== lastHtmlRef.current) {
      editorRef.current.innerHTML = next;
      lastHtmlRef.current = next;
    }
  }, [value]);

  const emitChange = () => {
    if (!editorRef.current) return;
    const html = editorRef.current.innerHTML;
    lastHtmlRef.current = html;
    onChange?.(html);
  };

  const exec = (cmd) => {
    editorRef.current?.focus();
    document.execCommand(cmd, false, null);
    emitChange();
  };

  const insertToken = (token) => {
    editorRef.current?.focus();
    const ok = document.execCommand('insertText', false, token);
    if (!ok && editorRef.current) {
      editorRef.current.innerHTML += token;
    }
    emitChange();
  };

  const toolBtn = (title, Icon, cmd) => (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={() => exec(cmd)}
      className="p-1.5 rounded-md text-slate-600 hover:bg-slate-200/70 hover:text-slate-900 cursor-pointer"
    >
      <Icon className="w-4 h-4" />
    </button>
  );

  return (
    <div className="rounded-lg border border-slate-300 bg-white overflow-hidden focus-within:border-indigo-500 focus-within:ring-2 focus-within:ring-indigo-500/20">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-2.5 py-1.5">
        <div className="flex items-center gap-0.5">
          {toolBtn('Bold', Bold, 'bold')}
          {toolBtn('Italic', Italic, 'italic')}
          <div className="w-px h-4 bg-slate-200 mx-1" />
          {toolBtn('Bullet list', List, 'insertUnorderedList')}
          {toolBtn('Numbered list', ListOrdered, 'insertOrderedList')}
          <div className="w-px h-4 bg-slate-200 mx-1" />
          {toolBtn('Undo', Undo2, 'undo')}
          {toolBtn('Redo', Redo2, 'redo')}
        </div>
        <VariableSelector variables={variables} onInsert={insertToken} />
      </div>

      <div
        ref={editorRef}
        contentEditable
        suppressContentEditableWarning
        onInput={emitChange}
        data-placeholder={placeholder}
        className="min-h-[180px] max-h-[360px] overflow-y-auto px-3.5 py-3 text-sm text-slate-800 leading-relaxed focus:outline-none [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:pl-5 [&_p]:mb-2 empty:before:content-[attr(data-placeholder)] empty:before:text-slate-400"
      />
    </div>
  );
}
