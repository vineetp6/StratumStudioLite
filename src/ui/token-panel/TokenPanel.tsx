import { useState } from 'preact/hooks';
import type { FileAdapter } from '../../adapters/file';
import type { Result } from '../../core/result';
import {
  clearOverride,
  createMode,
  deleteMode,
  renameMode,
  resolve,
  setActiveMode,
  setOverride,
  COMPOSITE_TYPES,
  PRIMITIVE_TYPES,
  type TokenSet,
  type TokenType,
} from '../../core/tokens';
import { exportTokensFile, importTokensFile } from './io';
import {
  createGroup,
  createToken,
  defaultValueText,
  deleteNode,
  describeError,
  formatValue,
  listGroups,
  listTokens,
  moveNode,
  moveToGroup,
  parseValueInput,
  updateToken,
  type PanelError,
} from './state';

export type TokenPanelProps = {
  set: TokenSet;
  onChange: (next: TokenSet) => void;
  file: FileAdapter;
};

const ALL_TYPES: TokenType[] = [...PRIMITIVE_TYPES, ...COMPOSITE_TYPES];
const input = 'border rounded px-1 py-0.5 text-xs';
const btn = 'border rounded px-2 py-0.5 text-xs';

export function TokenPanel({ set, onChange, file }: TokenPanelProps) {
  const [errors, setErrors] = useState<string[]>([]);
  const [newPath, setNewPath] = useState('');
  const [newType, setNewType] = useState<TokenType>('color');
  const [newGroup, setNewGroup] = useState('');
  const [newMode, setNewMode] = useState('');

  const apply = (r: Result<TokenSet, PanelError | { kind: string; mode?: string }>) => {
    if (r.ok) {
      setErrors([]);
      onChange(r.value);
    } else {
      const e = r.error as PanelError;
      setErrors([e.kind in KNOWN ? describeError(e) : `Mode error: ${e.kind}`]);
    }
  };

  const rows = listTokens(set.tokens);
  const groups = listGroups(set.tokens);
  const active = set.activeMode;

  const doImport = async () => {
    const r = await importTokensFile(file);
    if (!r.ok) return setErrors(r.error);
    if (r.value) {
      setErrors([]);
      onChange(r.value);
    }
  };
  const doExport = async () => {
    const r = await exportTokensFile(file, set);
    setErrors(r.ok ? [] : r.error);
  };

  return (
    <section class="p-2 text-xs flex flex-col gap-2" aria-label="Tokens">
      <div class="flex items-center gap-2">
        <label>
          Mode{' '}
          <select
            class={input}
            value={active}
            aria-label="Active mode"
            onChange={(e) => apply(setActiveMode(set, e.currentTarget.value))}
          >
            {set.modes.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </select>
        </label>
        <button
          class={btn}
          onClick={() => {
            const name = window.prompt('Rename mode', set.modes.find((m) => m.id === active)?.name ?? '');
            if (name) apply(renameMode(set, active, name));
          }}
        >
          Rename
        </button>
        <button class={btn} onClick={() => apply(deleteMode(set, active))}>
          Delete mode
        </button>
        <input
          class={input}
          placeholder="New mode name"
          value={newMode}
          onInput={(e) => setNewMode(e.currentTarget.value)}
        />
        <button
          class={btn}
          disabled={!newMode.trim()}
          onClick={() => {
            apply(createMode(set, newMode.trim(), newMode.trim()));
            setNewMode('');
          }}
        >
          Add mode
        </button>
        <span class="flex-1" />
        <button class={btn} onClick={doImport}>
          Import
        </button>
        <button class={btn} onClick={doExport}>
          Export
        </button>
      </div>

      {errors.length > 0 && (
        <ul role="alert" class="text-red-700 border border-red-300 rounded p-1">
          {errors.map((e, i) => (
            <li key={i}>{e}</li>
          ))}
        </ul>
      )}

      <div class="flex items-center gap-1">
        <input
          class={input}
          placeholder="group.name"
          aria-label="New token path"
          value={newPath}
          onInput={(e) => setNewPath(e.currentTarget.value)}
        />
        <select class={input} value={newType} onChange={(e) => setNewType(e.currentTarget.value as TokenType)}>
          {ALL_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
        <button
          class={btn}
          onClick={() => {
            const v = parseValueInput(newType, defaultValueText(newType));
            if (!v.ok) return apply(v);
            const r = createToken(set, newPath.trim(), { $type: newType, $value: v.value });
            apply(r);
            if (r.ok) setNewPath('');
          }}
        >
          Add token
        </button>
        <input
          class={input}
          placeholder="new group"
          aria-label="New group path"
          value={newGroup}
          onInput={(e) => setNewGroup(e.currentTarget.value)}
        />
        <button
          class={btn}
          onClick={() => {
            const r = createGroup(set, newGroup.trim());
            apply(r);
            if (r.ok) setNewGroup('');
          }}
        >
          Add group
        </button>
      </div>

      <ul class="flex flex-col gap-1">
        {groups.map((g) => (
          <li key={`g:${g}`} class="flex items-center gap-1 font-semibold">
            <span class="flex-1">{g}/</span>
            <button
              class={btn}
              onClick={() => {
                const to = window.prompt('Rename group', g);
                if (to) apply(moveNode(set, g, to));
              }}
            >
              Rename
            </button>
            <button class={btn} onClick={() => apply(deleteNode(set, g))}>
              Delete
            </button>
          </li>
        ))}
        {rows.map(({ path, token }) => {
          const overridden = Object.prototype.hasOwnProperty.call(set.overrides[active] ?? {}, path);
          const shown = overridden ? set.overrides[active][path] : token.$value;
          const res = resolve(set, path, active);
          return (
            <li key={path} class="flex flex-col gap-0.5 border-b pb-1">
              <div class="flex items-center gap-1">
                <span class="flex-1 font-mono">
                  {path} <em class="opacity-60">({token.$type})</em>
                </span>
                <button
                  class={btn}
                  onClick={() => {
                    const to = window.prompt('Rename token', path);
                    if (to) apply(moveNode(set, path, to));
                  }}
                >
                  Rename
                </button>
                <select
                  class={input}
                  aria-label={`Group of ${path}`}
                  value={path.includes('.') ? path.slice(0, path.lastIndexOf('.')) : ''}
                  onChange={(e) => apply(moveToGroup(set, path, e.currentTarget.value))}
                >
                  <option value="">(root)</option>
                  {groups.map((g) => (
                    <option key={g} value={g}>
                      {g}
                    </option>
                  ))}
                </select>
                <button class={btn} onClick={() => apply(deleteNode(set, path))}>
                  Delete
                </button>
              </div>
              <div class="flex items-center gap-1">
                <label>
                  Default{' '}
                  <ValueInput
                    value={formatValue(token.$value)}
                    onCommit={(text) => {
                      const v = parseValueInput(token.$type, text);
                      apply(v.ok ? updateToken(set, path, { $value: v.value }) : v);
                    }}
                  />
                </label>
                <label>
                  {set.modes.find((m) => m.id === active)?.name ?? active}{' '}
                  <ValueInput
                    value={formatValue(shown)}
                    onCommit={(text) => {
                      const v = parseValueInput(token.$type, text);
                      apply(v.ok ? setOverride(set, active, path, v.value) : v);
                    }}
                  />
                </label>
                {overridden && (
                  <button class={btn} onClick={() => apply(clearOverride(set, active, path))}>
                    Clear override
                  </button>
                )}
                <span class="opacity-70">
                  {res.ok
                    ? `= ${formatValue(res.value.value)}`
                    : res.error.kind === 'cycle'
                      ? `cycle: ${res.error.chain.join(' → ')}`
                      : `missing: ${res.error.target}`}
                </span>
              </div>
            </li>
          );
        })}
        {rows.length === 0 && groups.length === 0 && <li class="opacity-60">No tokens yet.</li>}
      </ul>
    </section>
  );
}

const KNOWN: Record<string, true> = {
  'invalid-name': true,
  exists: true,
  'not-found': true,
  'invalid-move': true,
  'invalid-value': true,
};

/** Text input that commits on blur or Enter, so partial typing never produces invalid state. */
function ValueInput({ value, onCommit }: { value: string; onCommit: (text: string) => void }) {
  return (
    <input
      class={`${input} w-40`}
      key={value}
      defaultValue={value}
      onBlur={(e) => e.currentTarget.value !== value && onCommit(e.currentTarget.value)}
      onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
    />
  );
}
