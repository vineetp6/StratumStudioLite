import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { contrastRatio, wcagResult } from './contrast';

const channel = fc.integer({ min: 0, max: 255 });
const color = fc.record({ r: channel, g: channel, b: channel });
const EPS = 1e-9;

describe('Contrast properties', () => {
  // Feature: stratum-studio-lite, Property 28: Contrast ratio and WCAG thresholds
  // **Validates: Requirements 16.1, 16.2**
  it('Property 28: Contrast ratio and WCAG thresholds', () => {
    fc.assert(
      fc.property(color, color, fc.boolean(), (a, b, large) => {
        const ab = contrastRatio(a, b);
        const ba = contrastRatio(b, a);
        expect(Math.abs(ab - ba)).toBeLessThan(EPS);
        expect(ab).toBeGreaterThanOrEqual(1 - EPS);
        expect(ab).toBeLessThanOrEqual(21 + EPS);
        expect(contrastRatio(a, a)).toBeCloseTo(1, 9);

        const res = wcagResult(ab, large);
        expect(res.aa).toBe(ab >= (large ? 3 : 4.5));
        expect(res.aaa).toBe(ab >= (large ? 4.5 : 7));
      }),
      { numRuns: 200 },
    );
  });
});
