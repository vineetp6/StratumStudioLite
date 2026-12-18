import type { Node } from './document';

export interface Point {
  x: number;
  y: number;
}

/**
 * Viewport transform. A world point (wx, wy) maps to the screen point
 * (wx * scale + x, wy * scale + y). `x` and `y` are the screen-space offset.
 */
export interface Viewport {
  x: number;
  y: number;
  scale: number;
  width: number;
  height: number;
}

export const MIN_SCALE = 0.02;
export const MAX_SCALE = 256;

function clampScale(scale: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));
}

/** Shifts the viewport offset by (dx, dy) screen pixels. */
export function pan(v: Viewport, dx: number, dy: number): Viewport {
  return { ...v, x: v.x + dx, y: v.y + dy };
}

/**
 * Multiplies the scale by `factor`, clamped to [MIN_SCALE, MAX_SCALE], keeping
 * the world point under the screen position (px, py) fixed on screen.
 */
export function zoomAt(v: Viewport, factor: number, px: number, py: number): Viewport {
  const scale = clampScale(v.scale * factor);
  const ratio = scale / v.scale;
  return {
    ...v,
    scale,
    x: px - (px - v.x) * ratio,
    y: py - (py - v.y) * ratio,
  };
}

/** Converts a screen-space point to world coordinates. */
export function screenToWorld(v: Viewport, p: Point): Point {
  return { x: (p.x - v.x) / v.scale, y: (p.y - v.y) / v.scale };
}

/**
 * Returns the nodes whose axis-aligned bounds intersect the viewport.
 * Node x/y are treated as world coordinates (root nodes), rotation is ignored,
 * and edge-touching counts as visible.
 */
export function visibleNodes(nodes: readonly Node[], v: Viewport): Node[] {
  const left = -v.x / v.scale;
  const top = -v.y / v.scale;
  const right = (v.width - v.x) / v.scale;
  const bottom = (v.height - v.y) / v.scale;
  return nodes.filter(
    (n) => n.x <= right && n.x + n.width >= left && n.y <= bottom && n.y + n.height >= top,
  );
}
