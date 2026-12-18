import { err, ok, type Result } from '../../core/result';
import {
  aliasTarget,
  getToken,
  type Token,
  type TokenGroup,
  type TokenSet,
  type TokenType,
  type TokenValue,
} from '../../core/tokens';

export type PanelError =
  | { kind: 'invalid-name'; name: string }
  | { kind: 'exists'; path: string }
  | { kind: 'not-found'; path: string }
  | { kind: 'invalid-move'; from: string; to: string }
  | { kind: 'invalid-value'; reason: string };

export function describeError(e: PanelError): string {
  switch (e.kind) {
    case 'invalid-name':
      return `Invalid name "${e.name}": use non-empty names without ".", "{" or "}".`;
    case 'exists':
      return `"${e.path}" already exists.`;
    case 'not-found':
      return `"${e.path}" was not found.`;
    case 'invalid-move':
      return `Cannot move "${e.from}" to "${e.to}".`;
    case 'invalid-value':
      return e.reason;
  }
}

type Node = Token | TokenGroup;

const isToken = (n: unknown): n is Token => typeof n === 'object' && n !== null && '$value' in n;
const isGroup = (n: unknown): n is TokenGroup => typeof n === 'object' && n !== null && !('$value' in n);
const validSegment = (s: string) => s.trim().length > 0 && !/[.{}]/.test(s) && !s.startsWith('$');

function validPath(path: string): boolean {
  return path.length > 0 && path.split('.').every(validSegment);
}

/** Returns the token or group at `path`. */
export function getNode(tree: TokenGroup, path: string): Node | undefined {
  let cur: Node = tree;
  for (const seg of path.split('.')) {
    if (!isGroup(cur) || !Object.prototype.hasOwnProperty.call(cur, seg)) return undefined;
    cur = cur[seg];
  }
  return cur;
}

/** Immutably sets (or, with undefined, removes) the node at `path`, creating groups as needed. */
function putNode(tree: TokenGroup, segs: string[], node: Node | undefined): TokenGroup {
  const [head, ...rest] = segs;
  const copy: TokenGroup = { ...tree };
  if (rest.length === 0) {
    if (node === undefined) delete copy[head];
    else copy[head] = node;
    return copy;
  }
  const child = copy[head];
  copy[head] = putNode(isGroup(child) ? child : {}, rest, node);
  return copy;
}

export type TokenRow = { path: string; token: Token };

/** Flattens the tree into rows in depth-first order. */
export function listTokens(tree: TokenGroup, prefix = ''): TokenRow[] {
  const rows: TokenRow[] = [];
  for (const key of Object.keys(tree)) {
    const path = prefix ? `${prefix}.${key}` : key;
    const n = tree[key];
    if (isToken(n)) rows.push({ path, token: n });
    else rows.push(...listTokens(n, path));
  }
  return rows;
}

/** Lists the dotted paths of all groups (including nested ones). */
export function listGroups(tree: TokenGroup, prefix = ''): string[] {
  const out: string[] = [];
  for (const key of Object.keys(tree)) {
    const n = tree[key];
    if (isGroup(n)) {
      const path = prefix ? `${prefix}.${key}` : key;
      out.push(path, ...listGroups(n, path));
    }
  }
  return out;
}

export function createToken(set: TokenSet, path: string, token: Token): Result<TokenSet, PanelError> {
  if (!validPath(path)) return err({ kind: 'invalid-name', name: path });
  if (getNode(set.tokens, path) !== undefined) return err({ kind: 'exists', path });
  const segs = path.split('.');
  // A token may not be placed inside another token.
  for (let i = 1; i < segs.length; i++) {
    if (isToken(getNode(set.tokens, segs.slice(0, i).join('.')))) return err({ kind: 'exists', path });
  }
  return ok({ ...set, tokens: putNode(set.tokens, segs, token) });
}

export function createGroup(set: TokenSet, path: string): Result<TokenSet, PanelError> {
  if (!validPath(path)) return err({ kind: 'invalid-name', name: path });
  if (getNode(set.tokens, path) !== undefined) return err({ kind: 'exists', path });
  return ok({ ...set, tokens: putNode(set.tokens, path.split('.'), {}) });
}

export function updateToken(
  set: TokenSet,
  path: string,
  patch: Partial<Pick<Token, '$type' | '$value' | '$description'>>,
): Result<TokenSet, PanelError> {
  const t = getToken(set.tokens, path);
  if (!t) return err({ kind: 'not-found', path });
  const next: Token = { ...t, ...patch };
  if (next.$description === undefined || next.$description === '') delete next.$description;
  return ok({ ...set, tokens: putNode(set.tokens, path.split('.'), next) });
}

const rewriteAlias = (v: TokenValue, from: string, to: string): TokenValue => {
  const target = aliasTarget(v);
  if (target === null) return v;
  if (target === from) return `{${to}}`;
  if (target.startsWith(from + '.')) return `{${to}${target.slice(from.length)}}`;
  return v;
};

const rewritePrefix = (p: string, from: string, to: string) =>
  p === from ? to : p.startsWith(from + '.') ? to + p.slice(from.length) : p;

function mapTokens(tree: TokenGroup, f: (t: Token) => Token): TokenGroup {
  const out: TokenGroup = {};
  for (const k of Object.keys(tree)) {
    const n = tree[k];
    out[k] = isToken(n) ? f(n) : mapTokens(n, f);
  }
  return out;
}

/**
 * Renames or moves a token or group from `from` to `to`. Per-mode override keys and alias
 * references that point at the moved path are rewritten so bindings keep resolving.
 */
export function moveNode(set: TokenSet, from: string, to: string): Result<TokenSet, PanelError> {
  const node = getNode(set.tokens, from);
  if (node === undefined) return err({ kind: 'not-found', path: from });
  if (!validPath(to)) return err({ kind: 'invalid-name', name: to });
  if (to === from) return ok(set);
  if (to.startsWith(from + '.')) return err({ kind: 'invalid-move', from, to });
  if (getNode(set.tokens, to) !== undefined) return err({ kind: 'exists', path: to });
  const toSegs = to.split('.');
  for (let i = 1; i < toSegs.length; i++) {
    if (isToken(getNode(set.tokens, toSegs.slice(0, i).join('.')))) return err({ kind: 'invalid-move', from, to });
  }
  const removed = putNode(set.tokens, from.split('.'), undefined);
  const placed = putNode(removed, toSegs, node);
  const tokens = mapTokens(placed, (t) => ({ ...t, $value: rewriteAlias(t.$value, from, to) }));
  const overrides: TokenSet['overrides'] = {};
  for (const m of Object.keys(set.overrides)) {
    overrides[m] = {};
    for (const p of Object.keys(set.overrides[m])) {
      overrides[m][rewritePrefix(p, from, to)] = rewriteAlias(set.overrides[m][p], from, to);
    }
  }
  return ok({ ...set, tokens, overrides });
}

/** Moves a token or group into `group` ('' for the root), keeping its name. */
export function moveToGroup(set: TokenSet, path: string, group: string): Result<TokenSet, PanelError> {
  const name = path.split('.').pop() as string;
  return moveNode(set, path, group ? `${group}.${name}` : name);
}

/** Deletes a token or group, and any overrides for tokens that no longer exist. */
export function deleteNode(set: TokenSet, path: string): Result<TokenSet, PanelError> {
  if (getNode(set.tokens, path) === undefined) return err({ kind: 'not-found', path });
  const tokens = putNode(set.tokens, path.split('.'), undefined);
  const overrides: TokenSet['overrides'] = {};
  for (const m of Object.keys(set.overrides)) {
    overrides[m] = {};
    for (const p of Object.keys(set.overrides[m])) {
      if (p !== path && !p.startsWith(path + '.')) overrides[m][p] = set.overrides[m][p];
    }
  }
  return ok({ ...set, tokens, overrides });
}

const DIM_RE = /^(-?\d+(?:\.\d+)?)(px|rem)$/;

/** Converts user-entered text into a token value of `type`. Aliases ("{a.b}") are always allowed. */
export function parseValueInput(type: TokenType, text: string): Result<TokenValue, PanelError> {
  const t = text.trim();
  const bad = (reason: string) => err({ kind: 'invalid-value', reason } as const);
  if (aliasTarget(t) !== null) return ok(t);
  switch (type) {
    case 'color':
      return /^#([0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/.test(t) ? ok(t) : bad('Color must be #rrggbb or #rrggbbaa.');
    case 'dimension': {
      const m = DIM_RE.exec(t);
      return m ? ok({ value: Number(m[1]), unit: m[2] as 'px' | 'rem' }) : bad('Dimension must look like 16px or 1.5rem.');
    }
    case 'number': {
      const n = Number(t);
      return t !== '' && Number.isFinite(n) ? ok(n) : bad('Enter a finite number.');
    }
    case 'boolean':
      return t === 'true' || t === 'false' ? ok(t === 'true') : bad('Enter true or false.');
    default:
      try {
        const v = JSON.parse(t) as unknown;
        return typeof v === 'object' && v !== null && !Array.isArray(v)
          ? ok(v as TokenValue)
          : bad(`${type} must be a JSON object.`);
      } catch {
        return bad(`${type} must be valid JSON.`);
      }
  }
}

/** Inverse of parseValueInput, for display in an input field. */
export function formatValue(v: TokenValue): string {
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  if ('value' in v && 'unit' in v && Object.keys(v).length === 2) return `${v.value}${v.unit}`;
  return JSON.stringify(v);
}

/** Default text value for a newly created token of `type`. */
export function defaultValueText(type: TokenType): string {
  switch (type) {
    case 'color':
      return '#000000';
    case 'dimension':
      return '0px';
    case 'number':
      return '0';
    case 'boolean':
      return 'false';
    case 'typography':
      return JSON.stringify({ fontFamily: 'sans-serif', fontSize: { value: 16, unit: 'px' }, fontWeight: 400, lineHeight: 1.5 });
    case 'shadow': {
      const z = { value: 0, unit: 'px' };
      return JSON.stringify({ color: '#000000', offsetX: z, offsetY: z, blur: z, spread: z });
    }
    case 'border':
      return JSON.stringify({ color: '#000000', width: { value: 1, unit: 'px' }, style: 'solid' });
    case 'gradient':
      return JSON.stringify({ stops: [{ color: '#000000', position: 0 }, { color: '#ffffff', position: 1 }] });
  }
}
