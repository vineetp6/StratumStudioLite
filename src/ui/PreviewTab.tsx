import { useState } from 'preact/hooks';
import { resetState, setVar, type StateVar, type StateVarType } from '../core/state-vars';
import { PreviewPane } from './preview';
import type { AppState, AppStore } from './store';

const field = 'rounded border border-neutral-300 px-1 py-0.5';
const DEFAULTS: Record<StateVarType, string | number | boolean> = { string: '', number: 0, boolean: false };

function VarRow({ def, onChange, onRemove }: { def: StateVar; onChange: (d: StateVar) => void; onRemove: () => void }) {
  const [invalid, setInvalid] = useState(false);
  return (
    <li class="flex items-center gap-1">
      <span class="w-20 truncate font-mono" title={def.name}>{def.name}</span>
      <select
        class={field}
        aria-label={`${def.name} type`}
        value={def.type}
        onChange={(e) => {
          const type = (e.currentTarget as HTMLSelectElement).value as StateVarType;
          setInvalid(false);
          onChange({ ...def, type, default: DEFAULTS[type] });
        }}
      >
        <option value="string">string</option>
        <option value="number">number</option>
        <option value="boolean">boolean</option>
      </select>
      {def.type === 'boolean' ? (
        <input type="checkbox" aria-label={`${def.name} default`} checked={def.default === true} onChange={(e) => onChange({ ...def, default: (e.currentTarget as HTMLInputElement).checked })} />
      ) : (
        <input
          class={`${field} w-20 ${invalid ? 'border-red-500' : ''}`}
          aria-label={`${def.name} default`}
          aria-invalid={invalid}
          value={String(def.default)}
          onInput={(e) => {
            const raw = (e.currentTarget as HTMLInputElement).value;
            const r = setVar(resetState([def]), def, raw);
            setInvalid(!r.valid);
            if (r.valid) onChange({ ...def, default: r.state[def.name] });
          }}
        />
      )}
      <button type="button" class="text-neutral-500 hover:text-neutral-900" aria-label={`Remove ${def.name}`} onClick={onRemove}>{'\u00d7'}</button>
    </li>
  );
}

export function PreviewTab({ store, state }: { store: AppStore; state: AppState }) {
  const doc = state.doc;
  const frames = doc.rootOrder.filter((id) => doc.nodes[id]?.type === 'frame');
  const [picked, setPicked] = useState<string>('');
  const frameId = frames.includes(picked) ? picked : (frames[0] ?? '');
  const [name, setName] = useState('');
  const [type, setType] = useState<StateVarType>('string');
  const [error, setError] = useState('');

  const add = () => {
    const n = name.trim();
    if (!/^[A-Za-z_][\w-]*$/.test(n)) return setError('Use a name made of letters, digits, "_" or "-", not starting with a digit.');
    if (state.stateVars.some((v) => v.name === n)) return setError(`"${n}" already exists.`);
    setError('');
    setName('');
    store.setStateVars([...state.stateVars, { name: n, type, default: DEFAULTS[type] }]);
  };

  return (
    <div class="flex h-full flex-col gap-2 p-2 text-xs">
      <label class="flex items-center gap-2">
        <span>Frame</span>
        <select class={`${field} flex-1`} value={frameId} onChange={(e) => setPicked((e.currentTarget as HTMLSelectElement).value)}>
          {frames.map((id) => (
            <option key={id} value={id}>{`${id} (${Math.round(doc.nodes[id].width)}\u00d7${Math.round(doc.nodes[id].height)})`}</option>
          ))}
        </select>
      </label>
      <details>
        <summary class="cursor-pointer font-semibold text-neutral-600">State variables ({state.stateVars.length})</summary>
        <ul class="mt-1 flex flex-col gap-1">
          {state.stateVars.map((d, i) => (
            <VarRow
              key={d.name}
              def={d}
              onChange={(next) => store.setStateVars(state.stateVars.map((x, j) => (j === i ? next : x)))}
              onRemove={() => store.setStateVars(state.stateVars.filter((_, j) => j !== i))}
            />
          ))}
        </ul>
        <div class="mt-1 flex items-center gap-1">
          <input class={`${field} w-24`} placeholder="name" aria-label="New variable name" value={name} onInput={(e) => setName((e.currentTarget as HTMLInputElement).value)} />
          <select class={field} aria-label="New variable type" value={type} onChange={(e) => setType((e.currentTarget as HTMLSelectElement).value as StateVarType)}>
            <option value="string">string</option>
            <option value="number">number</option>
            <option value="boolean">boolean</option>
          </select>
          <button type="button" class="rounded border px-2 py-0.5" onClick={add}>Add</button>
        </div>
        {error && <p role="alert" class="mt-1 text-red-600">{error}</p>}
        <p class="mt-1 text-neutral-500">Bind variables to nodes in Properties, under Preview state.</p>
      </details>
      <div class="min-h-0 flex-1">
        {frameId ? (
          <PreviewPane doc={doc} frameId={frameId} activeMode={state.tokens.activeMode} tokens={state.tokens} stateVars={state.stateVars} />
        ) : (
          <p class="text-neutral-500">Draw a frame to preview it.</p>
        )}
      </div>
    </div>
  );
}
