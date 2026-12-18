import { useEffect, useRef, useState } from 'preact/hooks';
import type { Doc } from '../../core/document';
import type { ModeId, TokenSet } from '../../core/tokens/types';
import type { StateVar } from '../../core/state-vars';
import { buildPreviewDocument, clampPreviewWidth, PREVIEW_PRESETS } from './build';

export const PREVIEW_DEBOUNCE_MS = 100;

export interface PreviewPaneProps {
  doc: Doc;
  frameId: string;
  /** Active theme mode; changing it re-renders the preview with the matching data-theme. */
  activeMode: ModeId;
  tokens?: TokenSet;
  stateVars?: readonly StateVar[];
  initialWidth?: number;
}

/** Debounces a value so rapid doc edits trigger one rebuild (~100 ms, within the 500 ms budget). */
function useDebounced<T>(value: T, ms: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export function PreviewPane(props: PreviewPaneProps) {
  const [width, setWidth] = useState(clampPreviewWidth(props.initialWidth ?? 768));
  const drag = useRef<{ startX: number; startW: number; dir: 1 | -1 } | null>(null);

  // Mode changes are reflected immediately; doc and token edits are debounced.
  const doc = useDebounced(props.doc, PREVIEW_DEBOUNCE_MS);
  const tokens = useDebounced(props.tokens, PREVIEW_DEBOUNCE_MS);
  const srcDoc = buildPreviewDocument(doc, props.frameId, props.activeMode, tokens, props.stateVars);

  const onDown = (dir: 1 | -1) => (e: PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    drag.current = { startX: e.clientX, startW: width, dir };
    e.preventDefault();
  };
  const onMove = (e: PointerEvent) => {
    const d = drag.current;
    if (!d) return;
    // The frame is centered, so each edge moves half of the width change.
    setWidth(clampPreviewWidth(Math.round(d.startW + d.dir * (e.clientX - d.startX) * 2)));
  };
  const onUp = () => {
    drag.current = null;
  };

  const handle = (dir: 1 | -1, label: string) => (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={label}
      class="w-2 shrink-0 cursor-ew-resize bg-gray-300 hover:bg-blue-400"
      style={{ touchAction: 'none' }}
      onPointerDown={onDown(dir)}
      onPointerMove={onMove}
      onPointerUp={onUp}
      onPointerCancel={onUp}
    />
  );

  return (
    <div class="flex h-full flex-col gap-2">
      <div class="flex items-center gap-2">
        {PREVIEW_PRESETS.map((p) => (
          <button
            key={p}
            type="button"
            class={`rounded border px-2 ${p === width ? 'bg-blue-100' : ''}`}
            onClick={() => setWidth(clampPreviewWidth(p))}
          >
            {p}
          </button>
        ))}
        <span class="ml-auto text-sm">{width}px</span>
      </div>
      <div class="flex min-h-0 flex-1 justify-center overflow-auto">
        {handle(-1, 'Preview viewport left handle')}
        <iframe
          title="Preview"
          sandbox="allow-same-origin allow-scripts"
          srcDoc={srcDoc}
          style={{ width: `${width}px`, flex: '0 0 auto', border: '0', background: '#fff', height: '100%' }}
        />
        {handle(1, 'Preview viewport right handle')}
      </div>
    </div>
  );
}
