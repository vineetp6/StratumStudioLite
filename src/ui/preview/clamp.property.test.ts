import { describe, it } from 'vitest';
import * as fc from 'fast-check';
import { clampPreviewWidth } from './build';

// Feature: stratum-studio-lite, Property 25: Preview width clamping
// **Validates: Requirements 14.3**
describe('Feature: stratum-studio-lite, Property 25: Preview width clamping', () => {
  it('result is always >= 320', () => {
    fc.assert(
      fc.property(fc.integer({ min: -100000, max: 100000 }), (w) => clampPreviewWidth(w) >= 320),
      { numRuns: 100 },
    );
  });

  it('widths in 320..1920 are unchanged', () => {
    fc.assert(
      fc.property(fc.integer({ min: 320, max: 1920 }), (w) => clampPreviewWidth(w) === w),
      { numRuns: 100 },
    );
  });
});
