import { describe, it } from 'vitest';
import * as fc from 'fast-check';
import { MAX_SCALE, MIN_SCALE, pan, screenToWorld, zoomAt, type Viewport } from './viewport';

const num = (min: number, max: number) => fc.double({ min, max, noNaN: true, noDefaultInfinity: true });

const viewportArb: fc.Arbitrary<Viewport> = fc.record({
  x: num(-1e5, 1e5),
  y: num(-1e5, 1e5),
  scale: num(MIN_SCALE, MAX_SCALE),
  width: num(1, 4000),
  height: num(1, 4000),
});

const close = (a: number, b: number) => Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));

describe('viewport properties', () => {
  // Feature: stratum-studio-lite, Property 1: Viewport pan and zoom invariants
  // **Validates: Requirements 1.1, 1.2, 1.3**
  it('Property 1: pan shifts offset exactly, zoom keeps pointer world point fixed, scale stays in range', () => {
    fc.assert(
      fc.property(
        viewportArb,
        num(-1e4, 1e4),
        num(-1e4, 1e4),
        num(0.01, 100),
        num(0, 4000),
        num(0, 4000),
        (v, dx, dy, factor, px, py) => {
          const p = pan(v, dx, dy);
          if (p.x !== v.x + dx || p.y !== v.y + dy || p.scale !== v.scale) return false;

          const z = zoomAt(v, factor, px, py);
          if (!(z.scale >= MIN_SCALE && z.scale <= MAX_SCALE)) return false;

          const unclamped = v.scale * factor;
          if (unclamped >= MIN_SCALE && unclamped <= MAX_SCALE) {
            const before = screenToWorld(v, { x: px, y: py });
            const after = screenToWorld(z, { x: px, y: py });
            if (!close(before.x, after.x) || !close(before.y, after.y)) return false;
          }
          return true;
        },
      ),
      { numRuns: 200 },
    );
  });
});
