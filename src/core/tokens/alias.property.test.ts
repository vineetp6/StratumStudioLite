import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { resolve } from './resolve';
import type { TokenSet, TokenTree } from './types';

// Feature: stratum-studio-lite, Property 18: Alias resolution reaches the terminal value
describe('Property 18: Alias resolution reaches the terminal value', () => {
  it('resolves any acyclic alias chain to the terminal token value', () => {
    // **Validates: Requirements 10.4**
    const hex = fc
      .integer({ min: 0, max: 0xffffff })
      .map((n) => `#${n.toString(16).padStart(6, '0')}`);
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 12 }),
        hex,
        fc.boolean(),
        fc.nat(12),
        (len, terminal, nested, startRaw) => {
          const start = startRaw % (len + 1);
          const path = (i: number) => (nested ? `grp.sub.t${i}` : `t${i}`);
          const entries: Record<string, { $type: 'color'; $value: string }> = {};
          for (let i = 0; i <= len; i++) {
            entries[`t${i}`] = {
              $type: 'color',
              $value: i === len ? terminal : `{${path(i + 1)}}`,
            };
          }
          const tokens: TokenTree = nested ? { grp: { sub: entries } } : entries;
          const set: TokenSet = {
            tokens,
            modes: [{ id: 'default', name: 'Default' }],
            activeMode: 'default',
            overrides: {},
          };
          const r = resolve(set, path(start), 'default');
          expect(r.ok).toBe(true);
          if (r.ok) {
            expect(r.value).toEqual({ type: 'color', value: terminal });
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});
