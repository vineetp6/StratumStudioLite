import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { createNode } from './document';
import { visibleNodes, type Viewport } from './viewport';

// Feature: stratum-studio-lite, Property 2: Culling equals reference intersection
describe('Feature: stratum-studio-lite, Property 2: Culling equals reference intersection', () => {
  // Integer coordinates and power-of-two scales keep all arithmetic exact,
  // so edge-touching cases are compared without floating-point noise.
  const int = (min: number, max: number) => fc.integer({ min, max });
  const scale = fc.constantFrom(0.25, 0.5, 1, 2, 4, 8);
  const viewport: fc.Arbitrary<Viewport> = fc.record({
    x: int(-2000, 2000),
    y: int(-2000, 2000),
    scale,
    width: int(1, 2000),
    height: int(1, 2000),
  });
  const nodes = fc.array(
    fc.record({
      x: int(-1000, 1000),
      y: int(-1000, 1000),
      width: int(0, 500),
      height: int(0, 500),
    }),
    { maxLength: 40 },
  );

  it('returns exactly the nodes whose bounds intersect the viewport rectangle', () => {
    // **Validates: Requirements 1.4**
    fc.assert(
      fc.property(nodes, viewport, (boxes, v) => {
        const all = boxes.map((b, i) => createNode(`n${i}`, 'rect', b));
        // Reference: map each node to screen space and intersect with [0,w]x[0,h].
        const expected = all.filter((n) => {
          const sx0 = n.x * v.scale + v.x;
          const sy0 = n.y * v.scale + v.y;
          const sx1 = (n.x + n.width) * v.scale + v.x;
          const sy1 = (n.y + n.height) * v.scale + v.y;
          return sx0 <= v.width && sx1 >= 0 && sy0 <= v.height && sy1 >= 0;
        });
        expect(visibleNodes(all, v)).toEqual(expected);
      }),
      { numRuns: 200 },
    );
  });
});
