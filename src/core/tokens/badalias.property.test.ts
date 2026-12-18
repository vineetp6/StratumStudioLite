import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { resolve } from './resolve';
import type { Token, TokenSet } from './types';

// Feature: stratum-studio-lite, Property 19: Bad aliases produce errors
// **Validates: Requirements 10.5**

const tok = (v: string): Token => ({ $type: 'color', $value: v });

function setOf(tokens: Record<string, Token>): TokenSet {
  return {
    tokens: { g: tokens },
    modes: [{ id: 'default', name: 'Default' }],
    activeMode: 'default',
    overrides: {},
  };
}

describe('Property 19: Bad aliases produce errors', () => {
  it('circular alias chains yield a cycle error naming a token in the cycle, with no value', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 8 }), fc.nat(), (n, startRaw) => {
        const tokens: Record<string, Token> = {};
        for (let i = 0; i < n; i++) tokens[`t${i}`] = tok(`{g.t${(i + 1) % n}}`);
        const start = startRaw % n;
        const r = resolve(setOf(tokens), `g.t${start}`, 'default');
        expect(r.ok).toBe(false);
        if (!r.ok) {
          expect(r.error.kind).toBe('cycle');
          if (r.error.kind === 'cycle') {
            expect(r.error.chain).toContain(r.error.path);
            expect(r.error.path).toMatch(/^g\.t\d+$/);
          }
          expect('value' in r).toBe(false);
        }
      }),
      { numRuns: 100 },
    );
  });

  it('aliases to a missing token yield a missing error identifying the token, with no value', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 8 }), fc.nat(), (n, startRaw) => {
        const tokens: Record<string, Token> = {};
        for (let i = 0; i < n - 1; i++) tokens[`t${i}`] = tok(`{g.t${i + 1}}`);
        tokens[`t${n - 1}`] = tok('{g.absent}');
        const start = startRaw % n;
        const r = resolve(setOf(tokens), `g.t${start}`, 'default');
        expect(r.ok).toBe(false);
        if (!r.ok) {
          expect(r.error.kind).toBe('missing');
          if (r.error.kind === 'missing') {
            expect(r.error.target).toBe('g.absent');
            expect(r.error.path).toBe(`g.t${n - 1}`);
          }
          expect('value' in r).toBe(false);
        }
      }),
      { numRuns: 100 },
    );
  });
});
