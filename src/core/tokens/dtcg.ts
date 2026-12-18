import type { Mode, Token, TokenGroup, TokenSet, TokenType, TokenValue } from './types';

export type DtcgError = { kind: 'malformed'; path: string; reason: string };

/** Vendor extension key that carries modes and per-mode overrides. */
export const MODES_EXTENSION = 'stratum.modes';

const TYPES: readonly string[] = [
  'color',
  'dimension',
  'number',
  'boolean',
  'typography',
  'shadow',
  'border',
  'gradient',
];

function sortDeep(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(sortDeep);
  if (v && typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const k of Object.keys(v).sort()) out[k] = sortDeep((v as Record<string, unknown>)[k]);
    return out;
  }
  return v;
}

export function exportDtcg(set: TokenSet): string {
  const root: Record<string, unknown> = { ...(set.tokens as Record<string, unknown>) };
  root.$extensions = {
    [MODES_EXTENSION]: {
      modes: set.modes,
      activeMode: set.activeMode,
      overrides: set.overrides,
    },
  };
  return JSON.stringify(sortDeep(root), null, 2) + '\n';
}

const isObj = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === 'object' && !Array.isArray(v);
const isDim = (v: unknown): boolean =>
  isObj(v) && typeof v.value === 'number' && (v.unit === 'px' || v.unit === 'rem');
const isAlias = (v: unknown): boolean => typeof v === 'string' && /^\{[^{}]+\}$/.test(v);

/** Returns an error reason, or null when the value is valid for the type. */
function checkValue(type: TokenType, v: unknown): string | null {
  if (isAlias(v)) return null;
  switch (type) {
    case 'color':
      return typeof v === 'string' && /^#([0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(v)
        ? null
        : 'invalid color value';
    case 'dimension':
      return isDim(v) ? null : 'invalid dimension value';
    case 'number':
      return typeof v === 'number' && Number.isFinite(v) ? null : 'invalid number value';
    case 'boolean':
      return typeof v === 'boolean' ? null : 'invalid boolean value';
    case 'typography':
      return isObj(v) &&
        typeof v.fontFamily === 'string' &&
        isDim(v.fontSize) &&
        typeof v.fontWeight === 'number' &&
        typeof v.lineHeight === 'number' &&
        (v.letterSpacing === undefined || isDim(v.letterSpacing))
        ? null
        : 'invalid typography value';
    case 'shadow':
      return isObj(v) &&
        typeof v.color === 'string' &&
        isDim(v.offsetX) &&
        isDim(v.offsetY) &&
        isDim(v.blur) &&
        isDim(v.spread)
        ? null
        : 'invalid shadow value';
    case 'border':
      return isObj(v) &&
        typeof v.color === 'string' &&
        isDim(v.width) &&
        (v.style === 'solid' || v.style === 'dashed' || v.style === 'dotted')
        ? null
        : 'invalid border value';
    case 'gradient':
      return isObj(v) &&
        Array.isArray(v.stops) &&
        v.stops.every((s) => isObj(s) && typeof s.color === 'string' && typeof s.position === 'number') &&
        (v.angle === undefined || typeof v.angle === 'number')
        ? null
        : 'invalid gradient value';
  }
}

function walk(
  node: Record<string, unknown>,
  prefix: string,
  inheritedType: string | undefined,
  errors: DtcgError[],
): TokenGroup {
  const group: TokenGroup = {};
  const groupType = typeof node.$type === 'string' ? node.$type : inheritedType;
  for (const key of Object.keys(node).sort()) {
    if (key.startsWith('$')) continue;
    const path = prefix ? `${prefix}.${key}` : key;
    const child = node[key];
    if (!isObj(child)) {
      errors.push({ kind: 'malformed', path, reason: 'entry is not an object' });
      continue;
    }
    if ('$value' in child) {
      const type = typeof child.$type === 'string' ? child.$type : groupType;
      if (!type || !TYPES.includes(type)) {
        errors.push({
          kind: 'malformed',
          path,
          reason: type ? `unsupported type "${type}"` : 'missing $type',
        });
        continue;
      }
      const bad = checkValue(type as TokenType, child.$value);
      if (bad) {
        errors.push({ kind: 'malformed', path, reason: bad });
        continue;
      }
      if (child.$description !== undefined && typeof child.$description !== 'string') {
        errors.push({ kind: 'malformed', path, reason: 'invalid $description' });
        continue;
      }
      const token: Token = { $type: type as TokenType, $value: child.$value as TokenValue };
      if (child.$description !== undefined) token.$description = child.$description as string;
      group[key] = token;
    } else {
      group[key] = walk(child, path, groupType, errors);
    }
  }
  return group;
}

function readModes(
  ext: unknown,
  errors: DtcgError[],
): Pick<TokenSet, 'modes' | 'activeMode' | 'overrides'> {
  const fallback = {
    modes: [{ id: 'default', name: 'Default' }] as Mode[],
    activeMode: 'default',
    overrides: { default: {} } as TokenSet['overrides'],
  };
  const data = isObj(ext) ? ext[MODES_EXTENSION] : undefined;
  if (data === undefined) return fallback;
  const path = `$extensions.${MODES_EXTENSION}`;
  if (!isObj(data) || !Array.isArray(data.modes)) {
    errors.push({ kind: 'malformed', path, reason: 'invalid modes extension' });
    return fallback;
  }
  const modes: Mode[] = [];
  data.modes.forEach((m, i) => {
    if (isObj(m) && typeof m.id === 'string' && typeof m.name === 'string') {
      modes.push({ id: m.id, name: m.name });
    } else {
      errors.push({ kind: 'malformed', path: `${path}.modes[${i}]`, reason: 'invalid mode' });
    }
  });
  if (modes.length === 0) return fallback;
  const overrides: TokenSet['overrides'] = {};
  for (const m of modes) overrides[m.id] = {};
  if (isObj(data.overrides)) {
    for (const m of modes) {
      const o = data.overrides[m.id];
      if (!isObj(o)) continue;
      for (const p of Object.keys(o)) overrides[m.id][p] = o[p] as TokenValue;
    }
  }
  const activeMode =
    typeof data.activeMode === 'string' && modes.some((m) => m.id === data.activeMode)
      ? data.activeMode
      : modes[0].id;
  return { modes, activeMode, overrides };
}

export function importDtcg(text: string): { set: TokenSet; errors: DtcgError[] } {
  const errors: DtcgError[] = [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (e) {
    errors.push({ kind: 'malformed', path: '', reason: `invalid JSON: ${(e as Error).message}` });
    return { set: { tokens: {}, ...readModes(undefined, errors) }, errors };
  }
  if (!isObj(parsed)) {
    errors.push({ kind: 'malformed', path: '', reason: 'root must be an object' });
    return { set: { tokens: {}, ...readModes(undefined, errors) }, errors };
  }
  const tokens = walk(parsed, '', undefined, errors);
  const modeInfo = readModes(parsed.$extensions, errors);
  return { set: { tokens, ...modeInfo }, errors };
}
