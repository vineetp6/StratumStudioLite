import { useState } from 'preact/hooks';
import type { FileAdapter } from '../adapters/file';
import { createInstance } from '../core/components';
import { screenToWorld } from '../core/viewport';
import { ComponentsPanel } from './components-panel/ComponentsPanel';
import { DevInspector } from './dev-inspector/DevInspector';
import { PreviewTab } from './PreviewTab';
import { PropertiesPanel } from './PropertiesPanel';
import type { AppState, AppStore } from './store';
import { TokenPanel } from './token-panel/TokenPanel';

const TABS = ['Properties', 'Tokens', 'Components', 'Code', 'Preview'] as const;
type Tab = (typeof TABS)[number];

export function SidePanel({ store, state, file }: { store: AppStore; state: AppState; file: FileAdapter }) {
  const [tab, setTab] = useState<Tab>('Properties');
  const doc = state.doc;
  const components = Object.values(doc.components);

  const insert = (componentId: string) => {
    const v = state.viewport;
    const c = screenToWorld(v, { x: v.width / 2, y: v.height / 2 });
    const r = createInstance(doc, componentId, Math.round(c.x), Math.round(c.y));
    if (r.instanceId) store.commit('Insert instance', { ...r.doc, selection: [r.instanceId] });
  };

  return (
    <div class="flex h-full flex-col text-xs">
      <div role="tablist" class="flex shrink-0 border-b bg-neutral-50" aria-label="Panels">
        {TABS.map((t) => (
          <button
            key={t}
            role="tab"
            type="button"
            aria-selected={tab === t}
            class={`px-2 py-1.5 ${tab === t ? 'border-b-2 border-blue-600 font-semibold text-neutral-900' : 'text-neutral-500 hover:text-neutral-900'}`}
            onClick={() => setTab(t)}
          >
            {t}
          </button>
        ))}
      </div>
      <div role="tabpanel" class="min-h-0 flex-1 overflow-auto">
        {tab === 'Properties' && <PropertiesPanel store={store} state={state} />}
        {tab === 'Tokens' && <TokenPanel set={state.tokens} onChange={(t) => store.setTokens(t)} file={file} />}
        {tab === 'Components' && (
          <>
            <ComponentsPanel doc={doc} onChange={(next) => store.commit('Components', next)} />
            {components.length > 0 && (
              <div class="border-t p-2">
                <h3 class="mb-1 font-semibold text-neutral-600">Insert instance</h3>
                <div class="flex flex-wrap gap-1">
                  {components.map((c) => (
                    <button key={c.id} type="button" class="rounded border px-2 py-0.5" onClick={() => insert(c.id)}>
                      {c.name}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </>
        )}
        {tab === 'Code' && <DevInspector doc={doc} tokens={state.tokens} />}
        {tab === 'Preview' && <PreviewTab store={store} state={state} />}
      </div>
    </div>
  );
}
