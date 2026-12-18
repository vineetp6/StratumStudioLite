import type { Doc, NodeId } from '../core/document';
import { nodeLabel } from './ops';
import type { AppState, AppStore } from './store';

const ICON: Record<string, string> = {
  frame: '#',
  rect: 'R',
  ellipse: 'O',
  text: 'T',
  path: 'P',
  group: 'G',
  instance: 'I',
};

function Row({ store, doc, id, depth }: { store: AppStore; doc: Doc; id: NodeId; depth: number }) {
  const n = doc.nodes[id];
  if (!n) return null;
  const selected = doc.selection.includes(id);
  // Top-most layer first: children are stored back-to-front.
  const kids = [...n.children].reverse();
  return (
    <li>
      <div
        class={`group flex items-center gap-1 rounded px-1 py-0.5 ${selected ? 'bg-blue-100' : 'hover:bg-neutral-100'}`}
        style={{ paddingLeft: `${4 + depth * 12}px` }}
      >
        <button
          type="button"
          class="flex min-w-0 flex-1 items-center gap-1 text-left"
          aria-pressed={selected}
          onClick={(e) => store.setSelection([id], e.shiftKey ? 'toggle' : 'replace')}
        >
          <span class="w-4 shrink-0 text-center text-neutral-500" aria-hidden="true">{ICON[n.type] ?? '?'}</span>
          <span class="truncate">{nodeLabel(n)}</span>
        </button>
        <span class="hidden shrink-0 group-hover:flex">
          <button type="button" class="px-1 text-neutral-500 hover:text-neutral-900" title="Bring forward" aria-label={`Bring ${nodeLabel(n)} forward`} onClick={() => store.reorder([id], 'forward')}>{'\u2191'}</button>
          <button type="button" class="px-1 text-neutral-500 hover:text-neutral-900" title="Send backward" aria-label={`Send ${nodeLabel(n)} backward`} onClick={() => store.reorder([id], 'backward')}>{'\u2193'}</button>
        </span>
      </div>
      {kids.length > 0 && (
        <ul>
          {kids.map((c) => (
            <Row key={c} store={store} doc={doc} id={c} depth={depth + 1} />
          ))}
        </ul>
      )}
    </li>
  );
}

export function LayersPanel({ store, state }: { store: AppStore; state: AppState }) {
  const doc = state.doc;
  const roots = [...doc.rootOrder].reverse();
  return (
    <section class="flex h-full flex-col text-xs" aria-label="Layers">
      <h2 class="border-b px-2 py-1.5 font-semibold text-neutral-600">Layers</h2>
      <ul class="min-h-0 flex-1 overflow-auto p-1">
        {roots.map((id) => (
          <Row key={id} store={store} doc={doc} id={id} depth={0} />
        ))}
        {roots.length === 0 && <li class="p-2 text-neutral-500">Nothing here yet. Pick a tool and draw on the canvas.</li>}
      </ul>
    </section>
  );
}
