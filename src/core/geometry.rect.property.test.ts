import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { rectFromDrag } from './geometry';

// Feature: stratum-studio-lite, Property 3: Drag rectangle normalization
describe('Feature: stratum-studio-lite, Property 3: Drag rectangle normalization', () => {
  const coord = fc.double({ min: -1e6, max: 1e6, noNaN: true });
  const point = fc.record({ x: coord, y: coord });

  it('returns non-negative size with both points as opposite corners', () => {
    // **Validates: Requirements 2.1**
    fc.assert(
      fc.property(point, point, (a, b) => {
        const r = rectFromDrag(a, b);
        expect(r.width).toBeGreaterThanOrEqual(0);
        expect(r.height).toBeGreaterThanOrEqual(0);
        const xs = [r.x, r.x + r.width];
        const ys = [r.y, r.y + r.height];
        const near = (v: number, t: number) => Math.abs(v - t) <= 1e-6;
        // each point lies on the rect's bounds, and the two points occupy opposite sides
        expect(xs.some((x) => near(x, a.x))).toBe(true);
        expect(xs.some((x) => near(x, b.x))).toBe(true);
        expect(ys.some((y) => near(y, a.y))).toBe(true);
        expect(ys.some((y) => near(y, b.y))).toBe(true);
        expect(r.x).toBe(Math.min(a.x, b.x));
        expect(r.y).toBe(Math.min(a.y, b.y));
        // symmetric in argument order
        expect(rectFromDrag(b, a)).toEqual(r);
      }),
      { numRuns: 100 },
    );
  });
});
