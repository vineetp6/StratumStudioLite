/** Selection tool: hit testing, click/marquee selection, and moving (Req 2.6). */
import { select, type Doc, type NodeId, type SelectMode } from '../core/document';
import type { Rect } from '../core/geometry';
import type { Point } from '../core/viewport';
import { absoluteBounds } from './shape';

/**
 * Top-most non-group node under world point `p`, or null. Children are tested
 * before their parent, later siblings before earlier ones.
 */
export function hitTestNode(doc: Doc, p: Point, exclude: readonly NodeId[] = []): NodeId | null {
  const visit = (ids: readonly NodeId[]): NodeId | null => {
    for (let i = ids.length - 1; i >= 0; i--) {
      const node = doc.nodes[ids[i]];
      if (!node || exclude.includes(node.id)) continue;
      const deeper = visit(node.children);
      if (deeper) return deeper;
      if (node.type === 'group') continue;
      const b = absoluteBounds(doc, node.id);
      if (p.x >= b.x && p.x <= b.x + b.width && p.y >= b.y && p.y <= b.y + b.height) return node.id;
    }
    return null;
  };
  return visit(doc.rootOrder);
}

/** Click selection: shift toggles, otherwise replaces. Empty space clears. */
export function selectAt(doc: Doc, p: Point, additive = false): Doc {
  const hit = hitTestNode(doc, p);
  if (hit === null) return additive ? doc : select(doc, []);
  return select(doc, [hit], additive ? 'toggle' : 'replace');
}

/** Selects every root-level node whose bounds intersect the marquee. */
export function marqueeSelect(doc: Doc, marquee: Rect, mode: SelectMode = 'replace'): Doc {
  const hits = doc.rootOrder.filter((id) => {
    const b = absoluteBounds(doc, id);
    return (
      b.x <= marquee.x + marquee.width &&
      b.x + b.width >= marquee.x &&
      b.y <= marquee.y + marquee.height &&
      b.y + b.height >= marquee.y
    );
  });
  return select(doc, hits, mode);
}

/** Translates nodes by (dx, dy) in world units; selected descendants of a moved node are skipped. */
export function moveNodes(doc: Doc, ids: readonly NodeId[], dx: number, dy: number): Doc {
  if (dx === 0 && dy === 0) return doc;
  const set = new Set(ids.filter((id) => id in doc.nodes));
  const nodes = { ...doc.nodes };
  for (const id of set) {
    let p = doc.nodes[id].parent;
    let covered = false;
    while (p !== null) {
      if (set.has(p)) covered = true;
      p = doc.nodes[p].parent;
    }
    if (covered) continue;
    const n = doc.nodes[id];
    nodes[id] = { ...n, x: n.x + dx, y: n.y + dy };
  }
  return { ...doc, nodes };
}
