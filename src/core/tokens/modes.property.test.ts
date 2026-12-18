import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { resolve } from './resolve';
import { createMode, setOverride } from './modes';
import type { TokenSet } from './types';

/** Feature: stratum-studio-lite, Property 21: Theme mode resolution with fallback */
describe('Property 21: Theme mode resolution with fallback', () => {
  const hex = fc.integer({ min: 0, max: 0xffffff }).map((n) => '#' + n.toString(16).padStart(6, '0'));
  const modeId = fc.stringMatching(/^[a-z]{1,6}$/);

  it('resolves to the override when present, else to the default', () => {
    // **Validates: Requirements 11.3, 11.4**
    fc.assert(
      fc.property(
        fc.uniqueArray(modeId, { minLength: 1, maxLength: 5 }),
        hex,
        fc.array(fc.tuple(hex, fc.boolean()), { minLength: 5, maxLength: 5 }),
        (ids, def, picks) => {
          let set: TokenSet = {
            tokens: { c: { t: { $type: 'color', $value: def } } },
            modes: [],
            activeMode: ids[0],
            overrides: {},
          };
          const expected: Record<string, string> = {};
          ids.forEach((id, i) => {
            const r = createMode(set, id, id);
            if (!r.ok) throw new Error('createMode failed');
            set = r.value;
            const [color, has] = picks[i];
            if (has) {
              const o = setOverride(set, id, 'c.t', color);
              if (!o.ok) throw new Error('setOverride failed');
              set = o.value;
              expected[id] = color;
            } else expected[id] = def;
          });
          for (const id of ids) {
            const res = resolve(set, 'c.t', id);
            expect(res.ok).toBe(true);
            if (res.ok) expect(res.value.value).toBe(expected[id]);
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});
