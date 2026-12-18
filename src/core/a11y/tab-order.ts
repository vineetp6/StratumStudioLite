/** Tab_Order_Overlay core: keyboard focus order and numbered marker data (Req 16.3, 16.4). */
import type { Doc, Node, NodeId } from '../document';
import { isFocusable } from './aria';

/** Node ids in document order (depth-first, parents before children). */
function documentOrder(doc: Doc): NodeId[] {
  const out: NodeId[] = [];
  const stack = [...doc.rootOrder].reverse();
  while (stack.length > 0) {
    const id = stack.pop()!;
    const node = doc.nodes[id];
    if (!node) continue;
    out.push(id);
    for (let i = node.children.length - 1; i >= 0; i--) stack.push(node.children[i]);
  }
  return out;
}

/**
 * Focusable nodes in tab order: positive tabIndex ascending first, then the
 * rest (tabIndex 0 or unset) in document order. Nodes with a negative
 * tabIndex are focusable by script only and are not in the sequence.
 */
export function tabOrder(doc: Doc): Node[] {
  const positive: { node: Node; pos: number }[] = [];
  const natural: Node[] = [];
  documentOrder(doc).forEach((id, pos) => {
    const node = doc.nodes[id];
    if (!isFocusable(node)) return;
    const t = node.a11y.tabIndex;
    if (t !== undefined && t < 0) return;
    if (t !== undefined && t > 0) positive.push({ node, pos });
    else natural.push(node);
  });
  positive.sort((a, b) => a.node.a11y.tabIndex! - b.node.a11y.tabIndex! || a.pos - b.pos);
  return [...positive.map((p) => p.node), ...natural];
}

/** Reducer: sets (or clears when `tabIndex` is undefined) a node's tab index. */
export function setTabIndex(doc: Doc, id: NodeId, tabIndex: number | undefined): Doc {
  const node = doc.nodes[id];
  if (!node) return doc;
  const a11y = { ...node.a11y };
  if (tabIndex === undefined) delete a11y.tabIndex;
  else a11y.tabIndex = tabIndex;
  return { ...doc, nodes: { ...doc.nodes, [id]: { ...node, a11y } } };
}

export interface TabMarker {
  id: NodeId;
  /** 1-based position in the tab order. */
  position: number;
  /** Absolute canvas coordinates of the node's top-left corner. */
  x: number;
  y: number;
}

function absoluteOrigin(doc: Doc, node: Node): { x: number; y: number } {
  let x = node.x;
  let y = node.y;
  let p = node.parent;
  while (p !== null && doc.nodes[p]) {
    x += doc.nodes[p].x;
    y += doc.nodes[p].y;
    p = doc.nodes[p].parent;
  }
  return { x, y };
}

/** Overlay marker data: one numbered marker (1, 2, 3, ...) per node in tab order. */
export function tabOrderMarkers(doc: Doc): TabMarker[] {
  return tabOrder(doc).map((node, i) => ({ id: node.id, position: i + 1, ...absoluteOrigin(doc, node) }));
}
