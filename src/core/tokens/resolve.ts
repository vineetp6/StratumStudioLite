import { err, ok, type Result } from '../result';
import type { ModeId, Resolved, Token, TokenError, TokenSet, TokenTree, TokenValue } from './types';

const ALIAS_RE = /^\{([^{}]+)\}$/;

export function isAliasRef(v: unknown): v is string {
  return typeof v === 'string' && ALIAS_RE.test(v);
}

/** Returns the dotted path inside "{a.b}", or null if `v` is not an alias. */
export function aliasTarget(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const m = ALIAS_RE.exec(v);
  return m ? m[1].trim() : null;
}

function isToken(n: unknown): n is Token {
  return typeof n === 'object' && n !== null && '$value' in n;
}

export function getToken(tree: TokenTree, path: string): Token | undefined {
  let cur: unknown = tree;
  for (const seg of path.split('.')) {
    if (typeof cur !== 'object' || cur === null || isToken(cur)) return undefined;
    if (!Object.prototype.hasOwnProperty.call(cur, seg)) return undefined;
    cur = (cur as Record<string, unknown>)[seg];
  }
  return isToken(cur) ? cur : undefined;
}

function valueFor(set: TokenSet, token: Token, path: string, mode: ModeId): TokenValue {
  const o = set.overrides[mode];
  if (o && Object.prototype.hasOwnProperty.call(o, path)) return o[path];
  return token.$value;
}

/**
 * Resolves `path` in `mode`: mode override first, then default value; aliases are followed
 * (also through overrides) until a terminal value. Cycles and missing targets yield an error
 * naming the token, and no value.
 */
export function resolve(set: TokenSet, path: string, mode: ModeId): Result<Resolved, TokenError> {
  const visited: string[] = [];
  let current = path;
  let origin = path;
  for (;;) {
    const token = getToken(set.tokens, current);
    if (!token) {
      return err({ kind: 'missing', path: origin, target: current });
    }
    if (visited.includes(current)) {
      return err({ kind: 'cycle', path: origin, chain: [...visited, current] });
    }
    visited.push(current);
    const value = valueFor(set, token, current, mode);
    const target = aliasTarget(value);
    if (target === null) {
      return ok({ type: token.$type, value: value as Resolved['value'] });
    }
    origin = current;
    current = target;
  }
}
