import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { snapValue } from './geometry';

// Feature: stratum-studio-lite, Property 4: Snapping chooses the nearest candidate within threshold
describe('Feature: stratum-studio-lite, Property 4: Snapping chooses the nearest candidate within threshold', () => {
  const num = fc.double({ min: -1e4, max: 1e4, noNaN: true });
  const candidates = fc.array(num, { maxLength: 20 });
  const threshold = fc.double({ min: 0, max: 1e3, noNaN: true });

  it('returns the nearest candidate within threshold, else the original value', () => {
    // **Validates: Requirements 2.3**
    fc.assert(
      fc.property(num, candidates, threshold, (v, cs, t) => {
        const result = snapValue(v, cs, t);
        const within = cs.filter((c) => Math.abs(c - v) <= t);
        if (within.length === 0) {
          expect(result).toBe(v);
        } else {
          const minDist = Math.min(...within.map((c) => Math.abs(c - v)));
          expect(within).toContain(result);
          expect(Math.abs(result - v)).toBe(minDist);
        }
      }),
      { numRuns: 100 },
    );
  });
});
