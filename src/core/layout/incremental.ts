/**
 * Incremental flex layout over a Doc tree (Req 8.2, 8.3).
 *
 * Two passes, both over the Doc's node tree:
 *  - bottom-up: intrinsic (hug) sizes. A flex frame with `hug` sizing sizes to
 *    its children plus padding and gaps (fill children contribute 0 on the
 *    main and cross axis, wrapping is ignored for hug measurement).
 *  - top-down: each flex frame is solved with its assigned size, which gives
 *    fill children their final size.
 *
 * `IncrementalLayout.update` recomputes only dirty nodes, their ancestors and
 * descendants whose assigned size changed. The result is identical to a full
 * solve (`computeLayout`) because both run the same code on the same inputs.
 *
 * Placements are relative to the parent. Roots keep their own x/y. Only flex
 * frames lay out their children; other nodes (including grid frames, handled
 * elsewhere) keep their children at their stored x/y and size.
 */
import type { Doc, Node, NodeId } from '../document';
import { solve, type FlexConfig, type LayoutChild, type Placement, type Sizing } from './flex';

export type LayoutResult = ReadonlyMap<NodeId, Placement>;

interface Size {
  w: number;
  h: number;
}

const nz = (n: number): number => (Number.isFinite(n) ? Math.max(0, n) : 0);

export function flexConfigOf(node: Node): FlexConfig | null {
  const l = node.layout as Partial<FlexConfig> | undefined;
  if (node.type !== 'frame' || !l || typeof l !== 'object') return null;
  return l.direction === 'row' || l.direction === 'column' ? (l as FlexConfig) : null;
}

function sizingOf(node: Node): { w: Sizing; h: Sizing } | undefined {
  const s = node.sizing as { w?: Sizing; h?: Sizing } | undefined;
  if (!s || !s.w || !s.h) return undefined;
  return { w: s.w, h: s.h };
}

/** Size a child contributes when its parent hugs: fill contributes 0. */
function contribution(s: Sizing | undefined, intrinsic: number): number {
  if (!s || s.mode === 'hug') return nz(intrinsic);
  if (s.mode === 'fixed') return nz(s.value ?? intrinsic);
  return 0;
}

export class IncrementalLayout {
  private placements = new Map<NodeId, Placement>();
  private intrinsic = new Map<NodeId, Size>();
  private assigned = new Map<NodeId, Size>();
  private prev: Doc | null = null;
  private doc: Doc | null = null;
  private touched = new Set<NodeId>();
  /** Ids of nodes whose children were (re)laid out in the last `update`. */
  recomputed: NodeId[] = [];

  get result(): LayoutResult {
    return this.placements;
  }

  /**
   * Brings the layout up to date with `doc`. `dirty` lists changed node ids
   * (add, remove, resize, reorder, frame resize). When omitted, changes are
   * detected by comparing node object identity with the previous doc.
   */
  update(doc: Doc, dirty?: Iterable<NodeId>): LayoutResult {
    this.doc = doc;
    this.recomputed = [];
    this.touched = new Set();

    if (doc.scratchpad) {
      // Scratchpad_Mode (Req 4.1): skip the layout pass, keep stored geometry.
      this.placements = new Map();
      for (const id in doc.nodes) {
        const n = doc.nodes[id];
        this.placements.set(id, { id, x: n.x, y: n.y, width: n.width, height: n.height });
      }
      this.intrinsic.clear();
      this.assigned.clear();
      this.prev = null; // resuming (Req 4.3) does a full solve
      this.doc = null;
      return this.placements;
    }

    let changed: Iterable<NodeId>;
    if (this.prev === null) {
      changed = Object.keys(doc.nodes);
    } else if (dirty !== undefined) {
      changed = dirty;
    } else {
      const list: NodeId[] = [];
      for (const id in doc.nodes) if (this.prev.nodes[id] !== doc.nodes[id]) list.push(id);
      changed = list;
    }

    for (const id of changed) {
      let cur: NodeId | null = id in doc.nodes ? id : null;
      while (cur !== null && !this.touched.has(cur)) {
        this.touched.add(cur);
        this.intrinsic.delete(cur);
        cur = doc.nodes[cur].parent;
        if (cur !== null && !(cur in doc.nodes)) cur = null;
      }
    }

    for (const cache of [this.placements, this.intrinsic, this.assigned]) {
      for (const id of cache.keys()) if (!(id in doc.nodes)) cache.delete(id);
    }

    for (const rootId of doc.rootOrder) {
      const root = doc.nodes[rootId];
      if (!root) continue;
      const s = this.selfSize(root);
      this.placements.set(rootId, { id: rootId, x: root.x, y: root.y, width: s.w, height: s.h });
      this.layoutNode(root, s.w, s.h);
    }

    this.prev = doc;
    this.doc = null;
    return this.placements;
  }

  /** Bottom-up size of a node when nothing assigns it a size (memoized). */
  private selfSize(node: Node): Size {
    const hit = this.intrinsic.get(node.id);
    if (hit) return hit;
    const doc = this.doc as Doc;
    let size: Size = { w: node.width, h: node.height };
    const cfg = flexConfigOf(node);
    if (cfg) {
      const sz = sizingOf(node);
      const hugW = sz?.w.mode === 'hug';
      const hugH = sz?.h.mode === 'hug';
      let w = sz?.w.mode === 'fixed' ? nz(sz.w.value ?? node.width) : node.width;
      let h = sz?.h.mode === 'fixed' ? nz(sz.h.value ?? node.height) : node.height;
      if (hugW || hugH) {
        const row = cfg.direction === 'row';
        const kids = node.children.map((id) => doc.nodes[id]).filter((n): n is Node => !!n);
        let main = 0;
        let cross = 0;
        for (const k of kids) {
          const ks = this.selfSize(k);
          const kz = sizingOf(k);
          main += contribution(row ? kz?.w : kz?.h, row ? ks.w : ks.h);
          cross = Math.max(cross, contribution(row ? kz?.h : kz?.w, row ? ks.h : ks.w));
        }
        main += nz(cfg.gap) * Math.max(0, kids.length - 1);
        const p = cfg.padding;
        const cw = (row ? main : cross) + nz(p.left) + nz(p.right);
        const ch = (row ? cross : main) + nz(p.top) + nz(p.bottom);
        if (hugW) w = cw;
        if (hugH) h = ch;
      }
      size = { w, h };
    }
    this.intrinsic.set(node.id, size);
    return size;
  }

  /** Top-down pass: lays out `node`'s children given its assigned size. */
  private layoutNode(node: Node, w: number, h: number): void {
    if (node.children.length === 0) {
      this.assigned.set(node.id, { w, h });
      return;
    }
    const a = this.assigned.get(node.id);
    if (!this.touched.has(node.id) && a && a.w === w && a.h === h) return;
    this.assigned.set(node.id, { w, h });
    this.recomputed.push(node.id);

    const doc = this.doc as Doc;
    const kids = node.children.map((id) => doc.nodes[id]).filter((n): n is Node => !!n);
    const cfg = flexConfigOf(node);
    if (cfg) {
      const children: LayoutChild[] = kids.map((k) => {
        const s = this.selfSize(k);
        return { id: k.id, width: s.w, height: s.h, sizing: sizingOf(k) };
      });
      const placed = solve({ width: w, height: h, layout: cfg }, children);
      placed.forEach((p, i) => {
        this.placements.set(p.id, p);
        this.layoutNode(kids[i], p.width, p.height);
      });
    } else {
      for (const k of kids) {
        const s = this.selfSize(k);
        this.placements.set(k.id, { id: k.id, x: k.x, y: k.y, width: s.w, height: s.h });
        this.layoutNode(k, s.w, s.h);
      }
    }
  }
}

/** Full solve of every node in the doc (reference for incremental updates). */
export function computeLayout(doc: Doc): LayoutResult {
  return new IncrementalLayout().update(doc);
}
