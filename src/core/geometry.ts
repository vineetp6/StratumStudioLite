import type { Point } from './viewport';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type GuideAxis = 'x' | 'y';
export type GuideEdge = 'start' | 'center' | 'end';

/**
 * An alignment guide. `axis: 'x'` is a vertical line at world x = `position`;
 * `axis: 'y'` is a horizontal line at world y = `position`.
 * `position` is the coordinate of the other rectangle's edge or center.
 */
export interface Guide {
  axis: GuideAxis;
  position: number;
  movingEdge: GuideEdge;
  otherEdge: GuideEdge;
  /** Signed offset to add to the moving rect on this axis to align exactly. */
  delta: number;
}

/** Builds a normalized rectangle from two opposite drag corners. */
export function rectFromDrag(a: Point, b: Point): Rect {
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(a.x - b.x),
    height: Math.abs(a.y - b.y),
  };
}

/**
 * Returns the candidate nearest to `v` if its distance is within `threshold`,
 * otherwise `v`. Ties resolve to the earliest candidate.
 */
export function snapValue(v: number, candidates: number[], threshold: number): number {
  let best = v;
  let bestDist = Infinity;
  for (const c of candidates) {
    const d = Math.abs(c - v);
    if (d <= threshold && d < bestDist) {
      best = c;
      bestDist = d;
    }
  }
  return best;
}

const EDGES: GuideEdge[] = ['start', 'center', 'end'];

function coords(start: number, size: number): [number, number, number] {
  return [start, start + size / 2, start + size];
}

/**
 * Returns a guide for every (moving edge/center, other edge/center) pair on
 * each axis whose coordinates differ by no more than `threshold`.
 */
export function alignmentGuides(moving: Rect, others: Rect[], threshold: number): Guide[] {
  const guides: Guide[] = [];
  const axes: [GuideAxis, keyof Rect, keyof Rect][] = [
    ['x', 'x', 'width'],
    ['y', 'y', 'height'],
  ];
  for (const other of others) {
    for (const [axis, pos, size] of axes) {
      const m = coords(moving[pos], moving[size]);
      const o = coords(other[pos], other[size]);
      for (let i = 0; i < 3; i++) {
        for (let j = 0; j < 3; j++) {
          if (Math.abs(m[i] - o[j]) <= threshold) {
            guides.push({
              axis,
              position: o[j],
              movingEdge: EDGES[i],
              otherEdge: EDGES[j],
              delta: o[j] - m[i],
            });
          }
        }
      }
    }
  }
  return guides;
}
