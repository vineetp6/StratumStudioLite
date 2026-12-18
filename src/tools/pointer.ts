/**
 * Thin pointer-event glue over the pure tool functions. Callers feed world
 * coordinates and receive the next Doc plus transient overlay data.
 */
import type { Doc } from '../core/document';
import { rectFromDrag, type Guide, type Rect } from '../core/geometry';
import type { Point } from '../core/viewport';
import { marqueeSelect, hitTestNode, moveNodes, selectAt } from './select';
import {
  absoluteBounds,
  createShapeFromDrag,
  dropNodes,
  snapPoint,
  snapRect,
  type ShapeType,
  type SnapOptions,
} from './shape';

export interface PointerResult {
  doc: Doc;
  /** Rubber-band preview rect (shape drag or marquee), if any. */
  preview: Rect | null;
  guides: Guide[];
}

export interface PointerTool {
  down(doc: Doc, p: Point, shift?: boolean): PointerResult;
  move(doc: Doc, p: Point): PointerResult;
  up(doc: Doc, p: Point): PointerResult;
}

const idle = (doc: Doc): PointerResult => ({ doc, preview: null, guides: [] });

/** Drag-to-create tool for rect, ellipse, and frame. */
export function createShapeTool(type: ShapeType, snap: SnapOptions): PointerTool {
  let start: Point | null = null;
  const others = (doc: Doc) => Object.keys(doc.nodes).map((id) => absoluteBounds(doc, id));
  return {
    down(doc, p) {
      start = snapPoint(p, others(doc), snap);
      return idle(doc);
    },
    move(doc, p) {
      if (!start) return idle(doc);
      return { doc, preview: rectFromDrag(start, snapPoint(p, others(doc), snap)), guides: [] };
    },
    up(doc, p) {
      if (!start) return idle(doc);
      const a = start;
      start = null;
      return idle(createShapeFromDrag(doc, type, a, snapPoint(p, others(doc), snap)));
    },
  };
}

/** Select tool: click/marquee select, drag to move, drop onto frames to reparent. */
export function createSelectTool(snap: SnapOptions): PointerTool {
  type Mode = { kind: 'move'; last: Point; origin: Rect } | { kind: 'marquee'; start: Point; shift: boolean };
  let mode: Mode | null = null;
  return {
    down(doc, p, shift = false) {
      const hit = hitTestNode(doc, p);
      if (hit === null) {
        mode = { kind: 'marquee', start: p, shift };
        return idle(shift ? doc : selectAt(doc, p));
      }
      const next = doc.selection.includes(hit) && !shift ? doc : selectAt(doc, p, shift);
      if (next.selection.length === 0) return idle(next);
      mode = { kind: 'move', last: p, origin: absoluteBounds(next, next.selection[0]) };
      return idle(next);
    },
    move(doc, p) {
      if (!mode) return idle(doc);
      if (mode.kind === 'marquee') {
        return { doc, preview: rectFromDrag(mode.start, p), guides: [] };
      }
      const lead = doc.selection[0];
      const moved = moveNodes(doc, doc.selection, p.x - mode.last.x, p.y - mode.last.y);
      const others = Object.keys(moved.nodes)
        .filter((id) => !doc.selection.includes(id))
        .map((id) => absoluteBounds(moved, id));
      const raw = absoluteBounds(moved, lead);
      const { rect, guides } = snapRect(raw, others, snap);
      const snapped = moveNodes(moved, doc.selection, rect.x - raw.x, rect.y - raw.y);
      mode.last = { x: p.x + (rect.x - raw.x), y: p.y + (rect.y - raw.y) };
      return { doc: snapped, preview: null, guides };
    },
    up(doc, p) {
      const m = mode;
      mode = null;
      if (!m) return idle(doc);
      if (m.kind === 'marquee') {
        const r = rectFromDrag(m.start, p);
        return idle(r.width + r.height > 0 ? marqueeSelect(doc, r, m.shift ? 'add' : 'replace') : doc);
      }
      return idle(dropNodes(doc, doc.selection, p));
    },
  };
}
