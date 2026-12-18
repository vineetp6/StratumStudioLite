import type { AppState, AppStore, ToolId } from './store';

const TOOLS: { id: ToolId; label: string; key: string }[] = [
  { id: 'select', label: 'Select', key: 'V' },
  { id: 'rect', label: 'Rect', key: 'R' },
  { id: 'ellipse', label: 'Ellipse', key: 'O' },
  { id: 'frame', label: 'Frame', key: 'F' },
  { id: 'text', label: 'Text', key: 'T' },
  { id: 'pen', label: 'Pen', key: 'P' },
];

const btn =
  'rounded px-2 py-1 text-xs text-neutral-100 hover:bg-neutral-700 disabled:opacity-35 disabled:hover:bg-transparent aria-pressed:bg-blue-600 aria-pressed:hover:bg-blue-500';
const sep = <span class="mx-1 h-5 w-px bg-neutral-700" aria-hidden="true" />;

export interface ToolbarProps {
  store: AppStore;
  state: AppState;
  fileReady: boolean;
  onNew: () => void;
  onOpen: () => void;
  onSave: () => void;
}

export function Toolbar({ store, state, fileReady, onNew, onOpen, onSave }: ToolbarProps) {
  const hasSel = state.doc.selection.length > 0;
  const single = state.doc.selection.length === 1 ? state.doc.nodes[state.doc.selection[0]] : undefined;
  return (
    <div class="flex flex-wrap items-center gap-0.5 bg-neutral-900 px-2 py-1" role="toolbar" aria-label="Main toolbar">
      <span class="mr-2 text-xs font-semibold text-neutral-300">Stratum</span>
      <button class={btn} title="New (Ctrl+N)" onClick={onNew}>New</button>
      <button class={btn} title="Open (Ctrl+O)" disabled={!fileReady} onClick={onOpen}>Open</button>
      <button class={btn} title="Save (Ctrl+S)" disabled={!fileReady} onClick={onSave}>Save</button>
      {sep}
      <button class={btn} title="Undo (Ctrl+Z)" disabled={!state.canUndo} onClick={() => store.undo()}>Undo</button>
      <button class={btn} title="Redo (Ctrl+Y or Ctrl+Shift+Z)" disabled={!state.canRedo} onClick={() => store.redo()}>Redo</button>
      {sep}
      {TOOLS.map((t) => (
        <button
          key={t.id}
          class={btn}
          aria-pressed={state.tool === t.id}
          title={`${t.label} (${t.key})`}
          onClick={() => store.setTool(t.id)}
        >
          {t.label}
        </button>
      ))}
      {sep}
      <button class={btn} title="Delete (Del)" disabled={!hasSel} onClick={() => store.deleteSelection()}>Delete</button>
      <button class={btn} title="Duplicate (Ctrl+D)" disabled={!hasSel} onClick={() => store.duplicateSelection()}>Duplicate</button>
      <button class={btn} title="Group (Ctrl+G)" disabled={!hasSel} onClick={() => store.groupSelection()}>Group</button>
      <button class={btn} title="Ungroup (Ctrl+Shift+G)" disabled={single?.type !== 'group'} onClick={() => store.ungroupSelection()}>Ungroup</button>
      {sep}
      <button class={btn} title="Reset zoom to 100% (Shift+0)" onClick={() => store.resetZoom()}>100%</button>
      <button class={btn} title="Zoom to fit (Shift+1)" onClick={() => store.fit()}>Fit</button>
      <button class={btn} aria-pressed={state.doc.scratchpad} title="Scratchpad: skip auto-layout so nodes move freely" onClick={() => store.toggleScratchpad()}>Scratchpad</button>
      <button class={btn} aria-pressed={state.showTabOrder} title="Show tab order overlay" onClick={() => store.setShowTabOrder(!state.showTabOrder)}>Tab order</button>
      <span class="flex-1" />
      <label class="flex items-center gap-1 text-xs text-neutral-300">
        Mode
        <select
          class="rounded border border-neutral-600 bg-neutral-800 px-1 py-0.5 text-neutral-100"
          value={state.tokens.activeMode}
          onChange={(e) => store.setActiveMode((e.currentTarget as HTMLSelectElement).value)}
        >
          {state.tokens.modes.map((m) => (
            <option key={m.id} value={m.id}>{m.name}</option>
          ))}
        </select>
      </label>
    </div>
  );
}
