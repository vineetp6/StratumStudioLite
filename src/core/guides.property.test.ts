import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { alignmentGuides, type Rect } from './geometry';

// Feature: stratum-studio-lite, Property 5: Alignment guides appear iff aligned
describe('Feature: stratum-studio-lite, Property 5: Alignment guides appear iff aligned', () => {
  // Small integer ranges make coincidences likely; halves from centers are exact in floating point.
  const rect: fc.Arbitrary<Rect> = fc.record({
    x: fc.integer({ min: -40, max: 40 }),
    y: fc.integer({ min: -40, max: 40 }),
    width: fc.integer({ min: 0, max: 40 }),
    height: fc.integer({ min: 0, max: 40 }),
  });
  const threshold = fc.integer({ min: 0, max: 8 });
  const EDGES = ['start', 'center', 'end'] as const;
  const coords = (p: number, s: number) => [p, p + s / 2, p + s];

  /**
   * **Validates: Requirements 2.4**
   */
  it('has a guide for each (axis, edge, edge) pair iff the coordinates differ by <= threshold', () => {
    fc.assert(
      fc.property(rect, fc.array(rect, { maxLength: 4 }), threshold, (moving, others, t) => {
        const guides = alignmentGuides(moving, others, t);
        let expected = 0;
        for (const other of others) {
          for (const [axis, pos, size] of [
            ['x', 'x', 'width'],
            ['y', 'y', 'height'],
          ] as const) {
            const m = coords(moving[pos], moving[size]);
            const o = coords(other[pos], other[size]);
            for (let i = 0; i < 3; i++) {
              for (let j = 0; j < 3; j++) {
                if (Math.abs(m[i] - o[j]) <= t) expected++;
              }
            }
            void axis;
          }
        }
        expect(guides.length).toBe(expected);
        for (const g of guides) {
          expect(Math.abs(g.delta)).toBeLessThanOrEqual(t);
        }
      }),
      { numRuns: 200 },
    );
  });

  it('single other rect: each pair appears exactly when aligned', () => {
    fc.assert(
      fc.property(rect, rect, threshold, (moving, other, t) => {
        const guides = alignmentGuides(moving, [other], t);
        for (const [axis, pos, size] of [
          ['x', 'x', 'width'],
          ['y', 'y', 'height'],
        ] as const) {
          const m = coords(moving[pos], moving[size]);
          const o = coords(other[pos], other[size]);
          for (let i = 0; i < 3; i++) {
            for (let j = 0; j < 3; j++) {
              const found = guides.some(
                (g) => g.axis === axis && g.movingEdge === EDGES[i] && g.otherEdge === EDGES[j],
              );
              expect(found).toBe(Math.abs(m[i] - o[j]) <= t);
            }
          }
        }
      }),
      { numRuns: 200 },
    );
  });
});
