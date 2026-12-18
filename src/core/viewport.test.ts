import { describe, expect, it } from 'vitest';
import { createNode } from './document';
import {
  MAX_SCALE,
  MIN_SCALE,
  pan,
  screenToWorld,
  visibleNodes,
  zoomAt,
  type Viewport,
} from './viewport';

const base: Viewport = { x: 10, y: 20, scale: 1, width: 800, height: 600 };

describe('viewport', () => {
  it('pan shifts the offset by exactly (dx, dy)', () => {
    const v = pan(base, 5, -7);
    expect(v).toMatchObject({ x: 15, y: 13, scale: 1 });
  });

  it('zoomAt keeps the world point under the pointer fixed', () => {
    const before = screenToWorld(base, { x: 200, y: 150 });
    const v = zoomAt(base, 2, 200, 150);
    expect(v.scale).toBe(2);
    const after = screenToWorld(v, { x: 200, y: 150 });
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it('zoomAt clamps scale to the allowed range', () => {
    expect(zoomAt(base, 1e9, 0, 0).scale).toBe(MAX_SCALE);
    expect(zoomAt(base, 1e-9, 0, 0).scale).toBe(MIN_SCALE);
  });

  it('screenToWorld inverts the transform', () => {
    const v: Viewport = { ...base, x: 100, y: 50, scale: 2 };
    expect(screenToWorld(v, { x: 300, y: 150 })).toEqual({ x: 100, y: 50 });
  });
});

describe('visibleNodes', () => {
  // World rect: x 50..450, y 20..320
  const v: Viewport = { x: -100, y: -40, scale: 2, width: 800, height: 560 };
  const rect = (id: string, x: number, y: number, width: number, height: number) =>
    createNode(id, 'rect', { x, y, width, height });

  it('keeps inside and partially visible nodes and drops left/below ones', () => {
    const inside = rect('inside', 100, 100, 50, 50);
    const partial = rect('partial', 400, 300, 200, 200);
    const left = rect('left', -100, 100, 50, 50);
    const below = rect('below', 100, 400, 50, 50);
    expect(visibleNodes([inside, partial, left, below], v)).toEqual([inside, partial]);
  });

  it('counts edge-touching nodes as visible', () => {
    const touchLeft = rect('touchLeft', 0, 100, 50, 50);
    const touchRight = rect('touchRight', 450, 100, 50, 50);
    expect(visibleNodes([touchLeft, touchRight], v)).toHaveLength(2);
  });

  it('returns an empty array for an empty list', () => {
    expect(visibleNodes([], v)).toEqual([]);
  });
});
