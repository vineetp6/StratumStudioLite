/**
 * Document model and pure, immutable reducers (Req 2.6).
 * Every reducer returns a new Doc and never mutates its input. Unchanged
 * nodes keep their object identity (structural sharing).
 *
 * Coordinates: a node's x/y are relative to its parent (or to the canvas for
 * root nodes). A group sits at its parent's origin (x = 0, y = 0) and its
 * size covers the extent of its children, so grouping and ungrouping leave
 * child coordinates exactly unchanged.
 */

import type { Component, ComponentId, Instance } from './components/types';

export type NodeId = string;

export type NodeType = 'frame' | 'rect' | 'ellipse' | 'text' | 'path' | 'group' | 'instance';

export interface Fill {
  color: string;
  opacity?: number;
}
export interface Stroke {
  color: string;
  width: number;
}
export interface TextProps {
  content: string;
  fontSize?: number;
  fontFamily?: string;
}
/** Links a node to State_Variables in the Preview (Req 15). */
export interface StateBinding {
  /** Text node rendered as a real input reading and writing this variable. */
  input?: string;
  /** Node text shows this variable's value. */
  text?: string;
  /** Node (or Variant alternative) is shown only while the boolean variable equals `value`. */
  show?: { var: string; value: boolean };
  /** Clicking the node toggles this boolean variable. */
  toggle?: string;
}
export interface Anchor {
  x: number;
  y: number;
  hIn?: { x: number; y: number };
  hOut?: { x: number; y: number };
}
export interface PathData {
  anchors: Anchor[];
  closed: boolean;
}

export interface Node {
  id: NodeId;
  type: NodeType;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  parent: NodeId | null;
  children: NodeId[];
  fills: Fill[];
  strokes: Stroke[];
  text?: TextProps;
  path?: PathData;
  /** Layout config, sizing and instance data are refined by later tasks. */
  layout?: unknown;
  sizing?: unknown;
  bindings: Record<string, string>;
  a11y: { role?: string; label?: string; tabIndex?: number };
  instance?: Instance;
  /** When false the node is hidden (driven by boolean Component_Properties). */
  visible?: boolean;
  /** Preview State_Variable bindings (Req 15). */
  state?: StateBinding;
}

export interface Doc {
  version: number;
  nodes: Record<NodeId, Node>;
  /** Top-level nodes in back-to-front paint order. */
  rootOrder: NodeId[];
  /** Currently selected node ids. */
  selection: NodeId[];
  /** Counter used to mint deterministic, unique ids. */
  nextId: number;
  /** Scratchpad_Mode: while true the layout pass is skipped (Req 4). */
  scratchpad: boolean;
  /** Master components by id (Req 13). */
  components: Record<ComponentId, Component>;
}

export type ReorderOp = 'front' | 'back' | 'forward' | 'backward';
export type SelectMode = 'replace' | 'add' | 'toggle';

// ---------------------------------------------------------------- creation

export function createDoc(): Doc {
  return { version: 1, nodes: {}, rootOrder: [], selection: [], nextId: 1, scratchpad: false, components: {} };
}

export function createNode(
  id: NodeId,
  type: NodeType,
  props: Partial<Omit<Node, 'id' | 'type'>> = {},
): Node {
  return {
    id,
    type,
    x: 0,
    y: 0,
    width: 0,
    height: 0,
    rotation: 0,
    parent: null,
    children: [],
    fills: [],
    strokes: [],
    bindings: {},
    a11y: {},
    ...props,
  };
}

/** Mints a fresh id not present in the document. */
export function newId(doc: Doc): { id: NodeId; doc: Doc } {
  let n = doc.nextId;
  while (`n${n}` in doc.nodes) n++;
  return { id: `n${n}`, doc: { ...doc, nextId: n + 1 } };
}

/**
 * Adds a node (and optionally attaches it under `parentId`, else at the root).
 * The node's id must be unused. Returns the doc unchanged if it is not.
 */
export function addNode(doc: Doc, node: Node, parentId: NodeId | null = null): Doc {
  if (node.id in doc.nodes) return doc;
  if (parentId !== null && !(parentId in doc.nodes)) return doc;
  const added: Node = { ...node, parent: parentId };
  const nodes = { ...doc.nodes, [node.id]: added };
  if (parentId === null) {
    return { ...doc, nodes, rootOrder: [...doc.rootOrder, node.id] };
  }
  const p = doc.nodes[parentId];
  nodes[parentId] = { ...p, children: [...p.children, node.id] };
  return { ...doc, nodes };
}

// ----------------------------------------------------------------- helpers

function siblingsOf(doc: Doc, parent: NodeId | null): NodeId[] {
  return parent === null ? doc.rootOrder : doc.nodes[parent].children;
}

function withSiblings(doc: Doc, parent: NodeId | null, list: NodeId[]): Doc {
  if (parent === null) return { ...doc, rootOrder: list };
  return { ...doc, nodes: { ...doc.nodes, [parent]: { ...doc.nodes[parent], children: list } } };
}

/** `id` and all its descendants, depth-first. */
export function collectSubtree(doc: Doc, id: NodeId): NodeId[] {
  const out: NodeId[] = [];
  const stack = [id];
  while (stack.length > 0) {
    const cur = stack.pop() as NodeId;
    const node = doc.nodes[cur];
    if (!node) continue;
    out.push(cur);
    for (let i = node.children.length - 1; i >= 0; i--) stack.push(node.children[i]);
  }
  return out;
}

/** Keeps only existing ids, drops duplicates and ids whose ancestor is also listed. */
function topLevelIds(doc: Doc, ids: readonly NodeId[]): NodeId[] {
  const set = new Set(ids.filter((id) => id in doc.nodes));
  const result: NodeId[] = [];
  for (const id of set) {
    let p = doc.nodes[id].parent;
    let covered = false;
    while (p !== null) {
      if (set.has(p)) {
        covered = true;
        break;
      }
      p = doc.nodes[p].parent;
    }
    if (!covered) result.push(id);
  }
  return result;
}

/** Existing ids from `ids` that have no listed ancestor, deduplicated. */
export function topLevelNodeIds(doc: Doc, ids: readonly NodeId[]): NodeId[] {
  return topLevelIds(doc, ids);
}

// ------------------------------------------------------------------ select

export function select(doc: Doc, ids: readonly NodeId[], mode: SelectMode = 'replace'): Doc {
  const valid = ids.filter((id, i) => id in doc.nodes && ids.indexOf(id) === i);
  let selection: NodeId[];
  if (mode === 'replace') {
    selection = valid;
  } else if (mode === 'add') {
    selection = [...doc.selection, ...valid.filter((id) => !doc.selection.includes(id))];
  } else {
    selection = [
      ...doc.selection.filter((id) => !valid.includes(id)),
      ...valid.filter((id) => !doc.selection.includes(id)),
    ];
  }
  return { ...doc, selection };
}

export function clearSelection(doc: Doc): Doc {
  return doc.selection.length === 0 ? doc : { ...doc, selection: [] };
}

// ------------------------------------------------------------------ delete

/** Removes the given nodes and all of their descendants. */
export function deleteNodes(doc: Doc, ids: readonly NodeId[]): Doc {
  const roots = topLevelIds(doc, ids);
  if (roots.length === 0) return doc;
  const removed = new Set<NodeId>();
  for (const id of roots) for (const d of collectSubtree(doc, id)) removed.add(d);

  const nodes: Record<NodeId, Node> = {};
  for (const [id, node] of Object.entries(doc.nodes)) {
    if (removed.has(id)) continue;
    nodes[id] = node.children.some((c) => removed.has(c))
      ? { ...node, children: node.children.filter((c) => !removed.has(c)) }
      : node;
  }
  return {
    ...doc,
    nodes,
    rootOrder: doc.rootOrder.filter((id) => !removed.has(id)),
    selection: doc.selection.filter((id) => !removed.has(id)),
  };
}

// --------------------------------------------------------------- duplicate

/**
 * Deep-copies each selected node (with descendants) using fresh ids. Each copy
 * is placed directly above its original; originals are untouched. The copies
 * become the selection.
 */
export function duplicateNodes(doc: Doc, ids: readonly NodeId[]): Doc {
  const roots = topLevelIds(doc, ids);
  if (roots.length === 0) return doc;

  let cur = doc;
  const copies: NodeId[] = [];

  const cloneSubtree = (srcId: NodeId, parent: NodeId | null): NodeId => {
    const minted = newId(cur);
    cur = minted.doc;
    const src = cur.nodes[srcId];
    const childIds = src.children.map((c) => cloneSubtree(c, minted.id));
    const copy: Node = {
      ...src,
      id: minted.id,
      parent,
      children: childIds,
      fills: src.fills.map((f) => ({ ...f })),
      strokes: src.strokes.map((s) => ({ ...s })),
      bindings: { ...src.bindings },
      a11y: { ...src.a11y },
    };
    cur = { ...cur, nodes: { ...cur.nodes, [copy.id]: copy } };
    return copy.id;
  };

  for (const id of roots) {
    const parent = cur.nodes[id].parent;
    const copyId = cloneSubtree(id, parent);
    copies.push(copyId);
    const sibs = siblingsOf(cur, parent);
    const at = sibs.indexOf(id);
    cur = withSiblings(cur, parent, [...sibs.slice(0, at + 1), copyId, ...sibs.slice(at + 1)]);
  }
  return { ...cur, selection: copies };
}

// ------------------------------------------------------------------- group

/**
 * Groups nodes that share one parent into a new group node, placed where the
 * top-most of them was. Returns the doc unchanged if the nodes do not share a
 * parent or none are valid. The new group becomes the selection.
 */
export function groupNodes(doc: Doc, ids: readonly NodeId[]): Doc {
  const roots = topLevelIds(doc, ids);
  if (roots.length === 0) return doc;
  const parent = doc.nodes[roots[0]].parent;
  if (roots.some((id) => doc.nodes[id].parent !== parent)) return doc;

  const sibs = siblingsOf(doc, parent);
  const members = sibs.filter((id) => roots.includes(id)); // paint order
  const insertAt = sibs.indexOf(members[members.length - 1]);

  let width = 0;
  let height = 0;
  for (const id of members) {
    const n = doc.nodes[id];
    width = Math.max(width, n.x + n.width);
    height = Math.max(height, n.y + n.height);
  }

  const minted = newId(doc);
  const group = createNode(minted.id, 'group', { parent, children: members, width, height });
  const nodes = { ...minted.doc.nodes, [group.id]: group };
  for (const id of members) nodes[id] = { ...nodes[id], parent: group.id };

  const remaining = sibs.filter((id) => !members.includes(id));
  const at = insertAt - (members.length - 1); // members before insert point were removed
  const newSibs = [...remaining.slice(0, at), group.id, ...remaining.slice(at)];

  return {
    ...withSiblings({ ...minted.doc, nodes }, parent, newSibs),
    selection: [group.id],
  };
}

/**
 * Dissolves each selected group node, moving its children into the group's
 * place in the parent (paint order and absolute positions preserved).
 * Non-group ids are ignored. The released children become the selection.
 */
export function ungroupNodes(doc: Doc, ids: readonly NodeId[]): Doc {
  const groups = topLevelIds(doc, ids).filter((id) => doc.nodes[id].type === 'group');
  if (groups.length === 0) return doc;

  let cur = doc;
  const released: NodeId[] = [];
  for (const gid of groups) {
    const g = cur.nodes[gid];
    const sibs = siblingsOf(cur, g.parent);
    const at = sibs.indexOf(gid);
    const nodes = { ...cur.nodes };
    delete nodes[gid];
    for (const cid of g.children) {
      const c = nodes[cid];
      nodes[cid] = { ...c, parent: g.parent, x: c.x + g.x, y: c.y + g.y };
    }
    cur = withSiblings({ ...cur, nodes }, g.parent, [
      ...sibs.slice(0, at),
      ...g.children,
      ...sibs.slice(at + 1),
    ]);
    released.push(...g.children);
  }
  const selection = released;
  return { ...cur, selection };
}

// ----------------------------------------------------------------- reorder

/**
 * Changes paint order among siblings. `forward`/`backward` move one step;
 * `front`/`back` move to the ends. With several ids, relative order is kept.
 * Only ids sharing a parent with the first valid id are moved.
 */
export function reorderNodes(doc: Doc, ids: readonly NodeId[], op: ReorderOp): Doc {
  const valid = ids.filter((id) => id in doc.nodes);
  if (valid.length === 0) return doc;
  const parent = doc.nodes[valid[0]].parent;
  const sibs = siblingsOf(doc, parent);
  const moving = new Set(valid.filter((id) => doc.nodes[id].parent === parent));

  let result: NodeId[];
  if (op === 'front') {
    result = [...sibs.filter((id) => !moving.has(id)), ...sibs.filter((id) => moving.has(id))];
  } else if (op === 'back') {
    result = [...sibs.filter((id) => moving.has(id)), ...sibs.filter((id) => !moving.has(id))];
  } else {
    result = [...sibs];
    if (op === 'forward') {
      for (let i = result.length - 2; i >= 0; i--) {
        if (moving.has(result[i]) && !moving.has(result[i + 1])) {
          [result[i], result[i + 1]] = [result[i + 1], result[i]];
        }
      }
    } else {
      for (let i = 1; i < result.length; i++) {
        if (moving.has(result[i]) && !moving.has(result[i - 1])) {
          [result[i], result[i - 1]] = [result[i - 1], result[i]];
        }
      }
    }
  }
  if (result.every((id, i) => id === sibs[i])) return doc;
  return withSiblings(doc, parent, result);
}

// -------------------------------------------------------------- scratchpad

/** Turns Scratchpad_Mode on or off. Never touches any node's layout config (Req 4.2). */
export function setScratchpad(doc: Doc, enabled: boolean): Doc {
  return doc.scratchpad === enabled ? doc : { ...doc, scratchpad: enabled };
}

export function toggleScratchpad(doc: Doc): Doc {
  return setScratchpad(doc, !doc.scratchpad);
}
