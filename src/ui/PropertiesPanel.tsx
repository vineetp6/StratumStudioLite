import type { ComponentChildren } from 'preact';
import type { Doc, Node, NodeId, StateBinding } from '../core/document';
import { setAria } from '../core/a11y/aria';
import { setTabIndex } from '../core/a11y/tab-order';
import { flexConfigOf } from '../core/layout/incremental';
import type { FlexConfig } from '../core/layout/flex';
import type { GridConfig } from '../core/layout/grid';
import { listTokens } from './token-panel/state';
import { estimateTextSize } from '../tools/shape';
import { FlexInspector, GridInspector } from './AutoLayoutInspector';
import { setNodeRect, setSizingMode, textContrast, toColorInputValue, updateNode } from './ops';
import type { AppState, AppStore } from './store';

const ROLES = ['', 'button', 'link', 'textbox', 'checkbox', 'radio', 'switch', 'heading', 'img', 'list', 'listitem', 'navigation'];

const pad = (n: number) => ({ top: n, right: n, bottom: n, left: n });
const DEFAULT_FLEX: FlexConfig = { direction: 'column', wrap: false, gap: 8, padding: pad(8), justify: 'start', align: 'start' };
const DEFAULT_GRID: GridConfig = {
  columns: [{ kind: 'fr', v: 1 }, { kind: 'fr', v: 1 }],
  rows: [{ kind: 'fr', v: 1 }],
  gap: { row: 8, column: 8 },
  padding: pad(0),
};

const BINDABLE: { prop: string; label: string; types: string[]; applies: (n: Node) => boolean }[] = [
  { prop: 'fills.0.color', label: 'Fill color', types: ['color'], applies: (n) => n.fills.length > 0 },
  { prop: 'strokes.0.color', label: 'Stroke color', types: ['color'], applies: (n) => n.strokes.length > 0 },
  { prop: 'text.fontSize', label: 'Font size', types: ['dimension', 'number'], applies: (n) => !!n.text },
  { prop: 'width', label: 'Width', types: ['dimension', 'number'], applies: () => true },
  { prop: 'height', label: 'Height', types: ['dimension', 'number'], applies: () => true },
  { prop: 'layout.gap', label: 'Gap', types: ['dimension', 'number'], applies: (n) => flexConfigOf(n) !== null },
];

function withState(s: StateBinding | undefined, key: keyof StateBinding, value: unknown): StateBinding | undefined {
  const next = { ...s } as Record<string, unknown>;
  if (value === undefined) delete next[key];
  else next[key] = value;
  return Object.keys(next).length > 0 ? (next as StateBinding) : undefined;
}

function Section({ title, children }: { title: string; children: ComponentChildren }) {
  return (
    <section class="border-b p-2" aria-label={title}>
      <h3 class="mb-1.5 font-semibold text-neutral-600">{title}</h3>
      <div class="flex flex-col gap-1.5">{children}</div>
    </section>
  );
}

function Row({ label, children }: { label: string; children: ComponentChildren }) {
  return (
    <label class="flex items-center justify-between gap-2">
      <span class="shrink-0">{label}</span>
      {children}
    </label>
  );
}

const field = 'rounded border border-neutral-300 px-1 py-0.5';

function Num({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <Row label={label}>
      <input
        type="number"
        class={`${field} w-20`}
        value={Math.round(value * 100) / 100}
        onChange={(e) => {
          const n = Number((e.currentTarget as HTMLInputElement).value);
          if (Number.isFinite(n)) onChange(n);
        }}
      />
    </Row>
  );
}

export function PropertiesPanel({ store, state }: { store: AppStore; state: AppState }) {
  const doc: Doc = state.doc;
  if (doc.selection.length === 0) {
    return <p class="p-3 text-xs text-neutral-500">Select a layer to edit its properties.</p>;
  }
  if (doc.selection.length > 1) {
    return <p class="p-3 text-xs text-neutral-500">{doc.selection.length} layers selected.</p>;
  }
  const id: NodeId = doc.selection[0];
  const n = doc.nodes[id];
  const laid = state.derived.toolDoc.nodes[id];
  if (!n || !laid) return null;
  const parent = n.parent ? doc.nodes[n.parent] : undefined;
  const parentFlex = parent ? flexConfigOf(parent) : null;
  const edit = (key: string, f: (n: Node) => Node) => store.edit(`${key}:${id}`, updateNode(store.doc, id, f));
  const rect = (patch: Parameters<typeof setNodeRect>[2]) => store.edit(`rect:${id}`, setNodeRect(store.doc, id, patch));

  const fill = n.fills[0];
  const layout = n.layout;
  const grid = n.type === 'frame' && typeof layout === 'object' && layout !== null && 'columns' in layout ? (layout as GridConfig) : null;
  const flex = flexConfigOf(n);
  const contrast = textContrast(state.derived.renderDoc, id);
  const sizing = n.sizing as { w: { mode: string }; h: { mode: string } } | undefined;
  const tokenRows = listTokens(state.tokens.tokens);
  const bindable = BINDABLE.filter((b) => b.applies(n));

  return (
    <div class="text-xs" aria-label="Properties">
      <Section title="Layout">
        <Num label="X" value={laid.x} onChange={(x) => rect({ x })} />
        <Num label="Y" value={laid.y} onChange={(y) => rect({ y })} />
        <Num label="Width" value={laid.width} onChange={(width) => rect({ width })} />
        <Num label="Height" value={laid.height} onChange={(height) => rect({ height })} />
        {parentFlex && (
          <>
            {(['w', 'h'] as const).map((axis) => (
              <Row key={axis} label={axis === 'w' ? 'Width sizing' : 'Height sizing'}>
                <select
                  class={field}
                  value={sizing?.[axis].mode ?? 'hug'}
                  onChange={(e) =>
                    store.commit(
                      'Sizing',
                      setSizingMode(store.doc, id, axis, (e.currentTarget as HTMLSelectElement).value as 'fixed' | 'hug' | 'fill', axis === 'w' ? laid.width : laid.height),
                    )
                  }
                >
                  <option value="hug">hug</option>
                  <option value="fixed">fixed</option>
                  <option value="fill">fill</option>
                </select>
              </Row>
            ))}
          </>
        )}
      </Section>

      <Section title="Appearance">
        {fill ? (
          <>
            <Row label="Fill">
              <span class="flex items-center gap-1">
                <input
                  type="color"
                  aria-label="Fill color"
                  value={toColorInputValue(fill.color)}
                  onInput={(e) =>
                    edit('fill', (x) => ({ ...x, fills: [{ ...x.fills[0], color: (e.currentTarget as HTMLInputElement).value }, ...x.fills.slice(1)] }))
                  }
                />
                <button type="button" class="text-neutral-500 hover:text-neutral-900" onClick={() => store.commit('Remove fill', updateNode(store.doc, id, (x) => ({ ...x, fills: [] })))}>
                  Remove
                </button>
              </span>
            </Row>
            <Row label="Opacity">
              <input
                type="range"
                min={0}
                max={1}
                step={0.05}
                aria-label="Fill opacity"
                value={fill.opacity ?? 1}
                onInput={(e) =>
                  edit('opacity', (x) => ({ ...x, fills: [{ ...x.fills[0], opacity: Number((e.currentTarget as HTMLInputElement).value) }, ...x.fills.slice(1)] }))
                }
              />
            </Row>
          </>
        ) : (
          <button type="button" class="self-start rounded border px-2 py-0.5" onClick={() => store.commit('Add fill', updateNode(store.doc, id, (x) => ({ ...x, fills: [{ color: '#d9d9d9' }] })))}>
            Add fill
          </button>
        )}
        {n.type === 'text' && n.text && (
          <>
            <Row label="Text">
              <input
                class={`${field} w-36`}
                value={n.text.content}
                onInput={(e) => {
                  const content = (e.currentTarget as HTMLInputElement).value;
                  edit('text', (x) => ({ ...x, text: { ...x.text!, content }, ...(content ? estimateTextSize(content, x.text?.fontSize ?? 16) : {}) }));
                }}
              />
            </Row>
            <Num
              label="Font size"
              value={n.text.fontSize ?? 16}
              onChange={(fs) => edit('fontsize', (x) => ({ ...x, text: { ...x.text!, fontSize: Math.max(1, fs) }, ...estimateTextSize(x.text!.content || ' ', Math.max(1, fs)) }))}
            />
          </>
        )}
      </Section>

      {n.type === 'frame' && (
        <Section title="Auto-layout">
          {flex && (
            <>
              <FlexInspector layout={flex} onChange={(l) => edit('flex', (x) => ({ ...x, layout: l }))} />
              <button type="button" class="self-start rounded border px-2 py-0.5" onClick={() => store.commit('Remove layout', updateNode(store.doc, id, (x) => ({ ...x, layout: undefined })))}>
                Remove auto-layout
              </button>
            </>
          )}
          {grid && (
            <>
              <GridInspector layout={grid} onChange={(l) => edit('grid', (x) => ({ ...x, layout: l }))} />
              <button type="button" class="self-start rounded border px-2 py-0.5" onClick={() => store.commit('Remove layout', updateNode(store.doc, id, (x) => ({ ...x, layout: undefined })))}>
                Remove grid
              </button>
              <p class="text-neutral-500">Grid frames reflow in Preview and code output. The canvas does not reflow grids yet.</p>
            </>
          )}
          {!flex && !grid && (
            <div class="flex gap-1">
              <button type="button" class="rounded border px-2 py-0.5" onClick={() => store.commit('Add auto-layout', updateNode(store.doc, id, (x) => ({ ...x, layout: DEFAULT_FLEX })))}>
                Add auto-layout
              </button>
              <button type="button" class="rounded border px-2 py-0.5" onClick={() => store.commit('Add grid', updateNode(store.doc, id, (x) => ({ ...x, layout: DEFAULT_GRID })))}>
                Add grid
              </button>
            </div>
          )}
        </Section>
      )}

      <Section title="Accessibility">
        <Row label="Role">
          <select class={field} value={n.a11y.role ?? ''} onChange={(e) => store.commit('Set role', updateNode(store.doc, id, (x) => setAria(x, { role: (e.currentTarget as HTMLSelectElement).value })))}>
            {ROLES.map((r) => (
              <option key={r} value={r}>{r || '(none)'}</option>
            ))}
          </select>
        </Row>
        <Row label="Label">
          <input class={`${field} w-36`} value={n.a11y.label ?? ''} onInput={(e) => edit('label', (x) => setAria(x, { label: (e.currentTarget as HTMLInputElement).value }))} />
        </Row>
        <Num label="Tab index" value={n.a11y.tabIndex ?? 0} onChange={(t) => store.commit('Set tab index', setTabIndex(store.doc, id, Math.max(0, Math.floor(t))))} />
        {contrast && (
          <p role="status" class={contrast.aa ? 'text-green-700' : 'text-red-700'}>
            Contrast {contrast.ratio.toFixed(2)}:1. AA {contrast.aa ? 'pass' : 'fail'}, AAA {contrast.aaa ? 'pass' : 'fail'} ({contrast.large ? 'large' : 'normal'} text).
          </p>
        )}
      </Section>

      {state.stateVars.length > 0 && (
        <Section title="Preview state">
          {(['input', 'text', 'toggle'] as const).map((k) => {
            const vars = state.stateVars.filter((v) => k !== 'toggle' || v.type === 'boolean');
            return (
              <Row key={k} label={k === 'input' ? 'Input writes' : k === 'text' ? 'Text shows' : 'Click toggles'}>
                <select
                  class={`${field} w-28`}
                  value={n.state?.[k] ?? ''}
                  onChange={(e) => {
                    const v = (e.currentTarget as HTMLSelectElement).value;
                    store.commit('Bind state', updateNode(store.doc, id, (x) => ({ ...x, state: withState(x.state, k, v || undefined) })));
                  }}
                >
                  <option value="">(none)</option>
                  {vars.map((v) => (
                    <option key={v.name} value={v.name}>{v.name}</option>
                  ))}
                </select>
              </Row>
            );
          })}
          <Row label="Show when">
            <span class="flex items-center gap-1">
              <select
                class={`${field} w-24`}
                value={n.state?.show?.var ?? ''}
                onChange={(e) => {
                  const v = (e.currentTarget as HTMLSelectElement).value;
                  store.commit('Bind state', updateNode(store.doc, id, (x) => ({ ...x, state: withState(x.state, 'show', v ? { var: v, value: x.state?.show?.value ?? true } : undefined) })));
                }}
              >
                <option value="">(always)</option>
                {state.stateVars.filter((v) => v.type === 'boolean').map((v) => (
                  <option key={v.name} value={v.name}>{v.name}</option>
                ))}
              </select>
              {n.state?.show && (
                <select
                  class={field}
                  aria-label="Show when value"
                  value={String(n.state.show.value)}
                  onChange={(e) => {
                    const value = (e.currentTarget as HTMLSelectElement).value === 'true';
                    store.commit('Bind state', updateNode(store.doc, id, (x) => ({ ...x, state: withState(x.state, 'show', { var: x.state!.show!.var, value }) })));
                  }}
                >
                  <option value="true">true</option>
                  <option value="false">false</option>
                </select>
              )}
            </span>
          </Row>
        </Section>
      )}

      <Section title="Token bindings">
        {bindable.map((b) => {
          const options = tokenRows.filter((r) => b.types.includes(r.token.$type));
          return (
            <Row key={b.prop} label={b.label}>
              <select
                class={`${field} w-36`}
                value={n.bindings[b.prop] ?? ''}
                onChange={(e) => {
                  const path = (e.currentTarget as HTMLSelectElement).value;
                  store.commit(
                    'Bind token',
                    updateNode(store.doc, id, (x) => {
                      const bindings = { ...x.bindings };
                      if (path) bindings[b.prop] = path;
                      else delete bindings[b.prop];
                      return { ...x, bindings };
                    }),
                  );
                }}
              >
                <option value="">(none)</option>
                {options.map((o) => (
                  <option key={o.path} value={o.path}>{o.path}</option>
                ))}
              </select>
            </Row>
          );
        })}
      </Section>
    </div>
  );
}
