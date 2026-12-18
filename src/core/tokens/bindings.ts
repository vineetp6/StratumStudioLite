import type { Doc, Node, NodeId } from '../document';
import { aliasTarget, getToken, resolve } from './resolve';
import type { ModeId, ResolvedValue, TokenSet, TokenTree } from './types';

/** Converts a resolved token value to the plain value stored on a node property. */
function toPropValue(value: ResolvedValue): unknown {
  if (typeof value === 'object' && value !== null && 'unit' in value && 'value' in value) {
    const d = value as { value: number; unit: 'px' | 'rem' };
    return d.unit === 'rem' ? d.value * 16 : d.value;
  }
  return value;
}

/**
 * Sets a dotted property path (e.g. "width", "fills.0.color", "text.fontSize") on a copy of
 * `node`. Returns the node unchanged when the path does not exist on it.
 */
function setProp(node: Node, prop: string, value: unknown): Node {
  const segs = prop.split('.');
  const apply = (cur: unknown, i: number): unknown => {
    const seg = segs[i];
    if (typeof cur !== 'object' || cur === null) return undefined;
    if (Array.isArray(cur)) {
      const idx = Number(seg);
      if (!Number.isInteger(idx) || idx < 0 || idx >= cur.length) return undefined;
      const next = i === segs.length - 1 ? value : apply(cur[idx], i + 1);
      if (next === undefined) return undefined;
      const copy = cur.slice();
      copy[idx] = next;
      return copy;
    }
    if (!Object.prototype.hasOwnProperty.call(cur, seg)) {
      if (i !== segs.length - 1) return undefined;
    }
    const next = i === segs.length - 1 ? value : apply((cur as Record<string, unknown>)[seg], i + 1);
    if (next === undefined) return undefined;
    return { ...(cur as Record<string, unknown>), [seg]: next };
  };
  if (prop === 'id' || prop === 'bindings' || prop === 'children' || prop === 'parent') return node;
  const out = apply(node, 0);
  return (out as Node | undefined) ?? node;
}

/**
 * Returns `node` with every bound property replaced by its resolved token value in `mode`.
 * Bindings that fail to resolve or name a missing property leave that property unchanged.
 * Unbound properties are never touched. Returns the same object if nothing changed.
 */
export function resolveNodeProps(node: Node, set: TokenSet, mode: ModeId = set.activeMode): Node {
  let out = node;
  for (const [prop, path] of Object.entries(node.bindings)) {
    const r = resolve(set, path, mode);
    if (!r.ok) continue;
    out = setProp(out, prop, toPropValue(r.value.value));
  }
  return out;
}

/** Applies `resolveNodeProps` to every node of the document, preserving identity if unchanged. */
export function applyBindings(doc: Doc, set: TokenSet, mode: ModeId = set.activeMode): Doc {
  let changed = false;
  const nodes: Doc['nodes'] = {};
  for (const [id, node] of Object.entries(doc.nodes)) {
    const next = resolveNodeProps(node, set, mode);
    if (next !== node) changed = true;
    nodes[id] = next;
  }
  return changed ? { ...doc, nodes } : doc;
}

function collectPaths(tree: TokenTree, prefix: string, out: string[]): void {
  for (const [k, v] of Object.entries(tree)) {
    const p = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'object' && v !== null && '$value' in v) out.push(p);
    else collectPaths(v as TokenTree, p, out);
  }
}

/**
 * Token paths whose resolved value can depend on `changedPath`: the path itself plus every
 * token that reaches it through alias chains (default values and all mode overrides).
 */
export function dependentTokenPaths(set: TokenSet, changedPath: string): Set<string> {
  const paths: string[] = [];
  collectPaths(set.tokens, '', paths);
  const reverse = new Map<string, Set<string>>();
  const addEdge = (from: string, value: unknown) => {
    const target = aliasTarget(value);
    if (target === null) return;
    let s = reverse.get(target);
    if (!s) reverse.set(target, (s = new Set()));
    s.add(from);
  };
  for (const p of paths) {
    const t = getToken(set.tokens, p);
    if (t) addEdge(p, t.$value);
    for (const o of Object.values(set.overrides)) {
      if (Object.prototype.hasOwnProperty.call(o, p)) addEdge(p, o[p]);
    }
  }
  const seen = new Set<string>([changedPath]);
  const stack = [changedPath];
  while (stack.length) {
    const cur = stack.pop() as string;
    for (const dep of reverse.get(cur) ?? []) {
      if (!seen.has(dep)) {
        seen.add(dep);
        stack.push(dep);
      }
    }
  }
  return seen;
}

/** Ids of nodes bound, directly or through alias chains, to the changed token. */
export function dirtyNodesForToken(doc: Doc, set: TokenSet, changedPath: string): Set<NodeId> {
  const affected = dependentTokenPaths(set, changedPath);
  const dirty = new Set<NodeId>();
  for (const node of Object.values(doc.nodes)) {
    if (Object.values(node.bindings).some((p) => affected.has(p))) dirty.add(node.id);
  }
  return dirty;
}
