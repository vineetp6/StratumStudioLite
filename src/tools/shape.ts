/**
 * Shape, frame, and text creation, drop-to-reparent, and snapping (Req 2.1-2.5).
 * All functions are pure over Doc and return a new Doc.
 */
import {
  addNode,
  createNode,
  newId,
  select,
  type Doc,
  type Node,
  type NodeId,
  type NodeType,
} from '../core/document';
import {
  alignmentGuides,
  rectFromDrag,
  snapValue,
  type Guide,
  type Rect,
} from '../core/geometry';
import type { Point } from '../core/viewport';

export type ShapeType = 'rect' | 'ellipse' | 'frame';

export const DEFAULT_FONT_SIZE = 16;
const DEFAULT_FILL = '#d9d9d9';
const DEFAULT_TEXT_COLOR = '#000000';

// ------------------------------------------------------------ coordinates

/** World-space origin of a node (sum of its ancestors' offsets and its own). */
export function absoluteOrigin(doc: Doc, id: NodeId): Point {
  let x = 0;
  let y = 0;
  let cur: Node | undefined = doc.nodes[id];
  while (cur) {
    x += cur.x;
    y += cur.y;
    cur = cur.parent === null ? undefined : doc.nodes[cur.parent];
  }
  return { x, y };
}

export function absoluteBounds(doc: Doc, id: NodeId): Rect {
  const o = absoluteOrigin(doc, id);
  const n = doc.nodes[id];
  return { x: o.x, y: o.y, width: n.width, height: n.height };
}

function contains(r: Rect, p: Point): boolean {
  return p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;
}

function isDescendantOrSelf(doc: Doc, id: NodeId, ancestor: NodeId): boolean {
  let cur: NodeId | null = id;
  while (cur !== null) {
    if (cur === ancestor) return true;
    cur = doc.nodes[cur]?.parent ?? null;
  }
  return false;
}

// ------------------------------------------------------------- frame hits

/**
 * Returns the top-most (deepest, then latest in paint order) frame containing
 * world point `p`, ignoring `exclude` ids and their descendants.
 */
export function hitTestFrame(doc: Doc, p: Point, exclude: readonly NodeId[] = []): NodeId | null {
  const visit = (ids: readonly NodeId[]): NodeId | null => {
    for (let i = ids.length - 1; i >= 0; i--) {
      const node = doc.nodes[ids[i]];
      if (!node || exclude.includes(node.id)) continue;
      const inside = node.type === 'frame' && contains(absoluteBounds(doc, node.id), p);
      // Groups have no clipping bounds of their own; always look inside them.
      if (inside || node.type === 'group') {
        const deeper = visit(node.children);
        if (deeper) return deeper;
      }
      if (inside) return node.id;
    }
    return null;
  };
  return visit(doc.rootOrder);
}

// --------------------------------------------------------------- creation

function addAt(doc: Doc, type: NodeType, abs: Rect, props: Partial<Node>, parent: NodeId | null): Doc {
  const minted = newId(doc);
  const origin = parent === null ? { x: 0, y: 0 } : absoluteOrigin(minted.doc, parent);
  const node = createNode(minted.id, type, {
    ...props,
    x: abs.x - origin.x,
    y: abs.y - origin.y,
    width: abs.width,
    height: abs.height,
  });
  return select(addNode(minted.doc, node, parent), [node.id]);
}

/**
 * Creates a rect, ellipse, or frame whose bounds match the drag rectangle
 * (Req 2.1). It is placed inside the frame under the drag start, if any, and
 * becomes the selection. Zero-area drags create nothing.
 */
export function createShapeFromDrag(doc: Doc, type: ShapeType, a: Point, b: Point): Doc {
  const r = rectFromDrag(a, b);
  if (r.width === 0 || r.height === 0) return doc;
  const parent = hitTestFrame(doc, a);
  const fills = type === 'frame' ? [{ color: '#ffffff' }] : [{ color: DEFAULT_FILL }];
  return addAt(doc, type, r, { fills }, parent);
}

/** Rough text extent used until the renderer measures real glyphs. */
export function estimateTextSize(content: string, fontSize: number): { width: number; height: number } {
  const lines = content.split('\n');
  const longest = Math.max(...lines.map((l) => l.length));
  return { width: longest * fontSize * 0.6, height: lines.length * fontSize * 1.25 };
}

/**
 * Creates a text node at world point `p` containing `content` (Req 2.2).
 * Empty content creates nothing.
 */
export function createTextAt(doc: Doc, p: Point, content: string, fontSize = DEFAULT_FONT_SIZE): Doc {
  if (content.length === 0) return doc;
  const size = estimateTextSize(content, fontSize);
  return addAt(
    doc,
    'text',
    { x: p.x, y: p.y, ...size },
    { text: { content, fontSize }, fills: [{ color: DEFAULT_TEXT_COLOR }] },
    hitTestFrame(doc, p),
  );
}

// ------------------------------------------------------------ reparenting

/**
 * Moves `id` to be the last child of `parentId` (or the root when null),
 * keeping its world position. No-op if the move would create a cycle.
 */
export function reparentNode(doc: Doc, id: NodeId, parentId: NodeId | null): Doc {
  const node = doc.nodes[id];
  if (!node || node.parent === parentId) return doc;
  if (parentId !== null && (!(parentId in doc.nodes) || isDescendantOrSelf(doc, parentId, id))) {
    return doc;
  }
  const abs = absoluteOrigin(doc, id);
  const origin = parentId === null ? { x: 0, y: 0 } : absoluteOrigin(doc, parentId);
  const nodes = { ...doc.nodes };
  let rootOrder = doc.rootOrder;

  if (node.parent === null) {
    rootOrder = rootOrder.filter((c) => c !== id);
  } else {
    const old = nodes[node.parent];
    nodes[node.parent] = { ...old, children: old.children.filter((c) => c !== id) };
  }
  nodes[id] = { ...node, parent: parentId, x: abs.x - origin.x, y: abs.y - origin.y };
  if (parentId === null) {
    rootOrder = [...rootOrder, id];
  } else {
    const p = nodes[parentId];
    nodes[parentId] = { ...p, children: [...p.children, id] };
  }
  return { ...doc, nodes, rootOrder };
}

/**
 * Drops nodes at world point `p`: each becomes a child of the frame under the
 * point (Req 2.5), or moves to the root if none. Nodes already inside the
 * target frame stay where they are in the hierarchy.
 */
export function dropNodes(doc: Doc, ids: readonly NodeId[], p: Point): Doc {
  const target = hitTestFrame(doc, p, ids);
  let cur = doc;
  for (const id of ids) cur = reparentNode(cur, id, target);
  return cur;
}

// --------------------------------------------------------------- snapping

export interface SnapOptions {
  /** Grid spacing; omit or 0 to disable grid snapping. */
  grid?: number;
  /** Max distance in world units at which snapping applies. */
  threshold: number;
}

/** Snaps a single point to grid lines and other rects' edges/centers. */
export function snapPoint(p: Point, others: readonly Rect[], opts: SnapOptions): Point {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const r of others) {
    xs.push(r.x, r.x + r.width / 2, r.x + r.width);
    ys.push(r.y, r.y + r.height / 2, r.y + r.height);
  }
  if (opts.grid) {
    xs.push(Math.round(p.x / opts.grid) * opts.grid);
    ys.push(Math.round(p.y / opts.grid) * opts.grid);
  }
  return { x: snapValue(p.x, xs, opts.threshold), y: snapValue(p.y, ys, opts.threshold) };
}

/**
 * Snaps a moving rect: per axis, the nearest alignment with another rect wins
 * (Req 2.4 guides are returned for display); otherwise the rect's start edge
 * snaps to the grid (Req 2.3). Sub-pixel values are preserved.
 */
export function snapRect(
  moving: Rect,
  others: readonly Rect[],
  opts: SnapOptions,
): { rect: Rect; guides: Guide[] } {
  const found = alignmentGuides(moving, [...others], opts.threshold);
  const best: Partial<Record<'x' | 'y', Guide>> = {};
  for (const g of found) {
    const cur = best[g.axis];
    if (!cur || Math.abs(g.delta) < Math.abs(cur.delta)) best[g.axis] = g;
  }
  let { x, y } = moving;
  if (best.x) x += best.x.delta;
  else if (opts.grid) x = snapValue(x, [Math.round(x / opts.grid) * opts.grid], opts.threshold);
  if (best.y) y += best.y.delta;
  else if (opts.grid) y = snapValue(y, [Math.round(y / opts.grid) * opts.grid], opts.threshold);

  const rect = { ...moving, x, y };
  // Report every guide that is exactly aligned after snapping.
  const guides = alignmentGuides(rect, [...others], 1e-9);
  return { rect, guides };
}
