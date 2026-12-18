import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { setVar, type StateVar, type StateValues } from './state-vars';

// Independent check: plain decimal syntax (optional exponent) that yields a finite value.
function isNumeric(s: string): boolean {
  const t = s.trim();
  return /^[+-]?(\d+(\.\d*)?|\.\d+)([eE][+-]?\d+)?$/.test(t) && Number.isFinite(parseFloat(t));
}

const nonNumeric = fc
  .oneof(
    fc.string(),
    fc.string({ unit: 'binary' }),
    fc.constantFrom('', ' ', '\t\n', 'Infinity', '-Infinity', 'NaN', '0x10', '0b101', '0o7', '1e999', '-1e999', '1,5', '12px', '--1', '1e', '.', '+', '1_000'),
    fc.tuple(fc.constantFrom('0x', '0X', '0b', '0o'), fc.stringMatching(/^[0-9a-f]{1,6}$/)).map(([a, b]) => a + b),
    fc.tuple(fc.double({ noNaN: true }), fc.string({ minLength: 1, maxLength: 3 })).map(([n, s]) => `${n}${s}`),
  )
  .filter((s) => !isNumeric(s));

describe('Feature: stratum-studio-lite, Property 27: Number variable rejects non-numeric input', () => {
  it('setVar on a number variable returns valid:false and leaves state unchanged', () => {
    // Validates: Requirements 15.6
    fc.assert(
      fc.property(nonNumeric, fc.double({ noNaN: true, noDefaultInfinity: true }), (raw, prev) => {
        const def: StateVar = { name: 'n', type: 'number', default: 0 };
        const state: StateValues = { n: prev, other: 'x' };
        const res = setVar(state, def, raw);
        expect(res.valid).toBe(false);
        expect(res.state).toEqual(state);
      }),
      { numRuns: 200 },
    );
  });
});
