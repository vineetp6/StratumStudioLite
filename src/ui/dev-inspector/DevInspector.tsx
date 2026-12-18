import { useState } from 'preact/hooks';
import type { Doc } from '../../core/document';
import type { TokenSet } from '../../core/tokens';
import { buildOutputs, pickTab, type InspectorTab, type TabOutput } from './output';

export type DevInspectorProps = {
  doc: Doc;
  tokens?: TokenSet;
};

const btn = 'border rounded px-2 py-0.5 text-xs';

/** Offline copy: Clipboard API when available, otherwise a hidden textarea and execCommand. */
async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to legacy path */
  }
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  try {
    return document.execCommand('copy');
  } finally {
    document.body.removeChild(ta);
  }
}

/** Offline export: local Blob download, no network or sign-in. */
function downloadText(out: TabOutput): void {
  const url = URL.createObjectURL(new Blob([out.code], { type: `${out.mime};charset=utf-8` }));
  const a = document.createElement('a');
  a.href = url;
  a.download = out.fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export function DevInspector({ doc, tokens }: DevInspectorProps) {
  const [tab, setTab] = useState<InspectorTab>('html');
  const [status, setStatus] = useState('');

  const node = doc.selection.length > 0 ? doc.nodes[doc.selection[0]] : undefined;
  if (!node) {
    return (
      <section class="p-2 text-xs opacity-60" aria-label="Dev inspector">
        Select a node to see its code.
      </section>
    );
  }

  const outputs = buildOutputs(node, doc, tokens);
  const current = pickTab(outputs, tab);
  if (!current) return null;

  return (
    <section class="p-2 text-xs flex flex-col gap-2" aria-label="Dev inspector">
      <div role="tablist" class="flex gap-1">
        {outputs.map((o) => (
          <button
            key={o.tab}
            role="tab"
            aria-selected={o.tab === current.tab}
            class={`${btn} ${o.tab === current.tab ? 'font-semibold bg-gray-200' : ''}`}
            onClick={() => {
              setTab(o.tab);
              setStatus('');
            }}
          >
            {o.label}
          </button>
        ))}
        <span class="flex-1" />
        <button
          class={btn}
          onClick={async () => setStatus((await copyText(current.code)) ? 'Copied' : 'Copy failed')}
        >
          Copy
        </button>
        <button
          class={btn}
          onClick={() => {
            try {
              downloadText(current);
              setStatus(`Exported ${current.fileName}`);
            } catch (e) {
              setStatus(`Export failed: ${(e as Error).message}`);
            }
          }}
        >
          Export
        </button>
      </div>
      <pre role="tabpanel" class="font-mono whitespace-pre-wrap border rounded p-2 overflow-auto">
        {current.code}
      </pre>
      <div role="status" aria-live="polite" class="opacity-70">
        {status}
      </div>
    </section>
  );
}
