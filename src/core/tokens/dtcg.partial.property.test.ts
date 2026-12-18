import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { importDtcg } from './dtcg';

// Feature: stratum-studio-lite, Property 23: Partial import on malformed entries
// **Validates: Requirements 12.4**

const keyArb = fc.stringMatching(/^[a-z][a-z0-9]{0,6}$/);

const validArb = fc.oneof(
  fc
    .stringMatching(/^[0-9a-f]{6}$/)
    .map((h) => ({ $type: 'color', $value: `#${h}` })),
  fc.integer({ min: -1000, max: 1000 }).map((n) => ({ $type: 'number', $value: n })),
  fc.boolean().map((b) => ({ $type: 'boolean', $value: b })),
  fc
    .tuple(fc.integer({ min: 0, max: 500 }), fc.constantFrom('px', 'rem'))
    .map(([value, unit]) => ({ $type: 'dimension', $value: { value, unit } })),
);

const malformedArb: fc.Arbitrary<unknown> = fc.oneof(
  fc.constant({ $type: 'color', $value: 'not-a-color' }),
  fc.constant({ $type: 'number', $value: 'abc' }),
  fc.constant({ $type: 'boolean', $value: 1 }),
  fc.constant({ $type: 'dimension', $value: { value: 'x', unit: 'em' } }),
  fc.constant({ $type: 'bogus', $value: 1 }),
  fc.constant({ $value: '#ffffff' }),
  fc.constant(42),
  fc.constant('str'),
  fc.constant(null),
);

describe('Property 23: Partial import on malformed entries', () => {
  it('reports one error per malformed path and imports every valid entry', () => {
    fc.assert(
      fc.property(
        fc.uniqueArray(keyArb, { minLength: 1, maxLength: 12 }),
        fc.array(fc.boolean(), { minLength: 12, maxLength: 12 }),
        fc.array(validArb, { minLength: 12, maxLength: 12 }),
        fc.array(malformedArb, { minLength: 12, maxLength: 12 }),
        fc.boolean(),
        (keys, nestFlags, valids, bads, nested) => {
          const root: Record<string, unknown> = {};
          const group: Record<string, unknown> = {};
          const validPaths = new Map<string, unknown>();
          const badPaths: string[] = [];
          keys.forEach((k, i) => {
            const target = nested && nestFlags[i] ? group : root;
            const path = target === group ? `grp.${k}` : k;
            if (i % 2 === 0) {
              target[k] = valids[i];
              validPaths.set(path, valids[i]);
            } else {
              target[k] = bads[i];
              badPaths.push(path);
            }
          });
          // avoid a root key colliding with the nested group name
          if (Object.keys(group).length > 0) {
            if ('grp' in root) return true;
            root.grp = group;
          }

          const { set, errors } = importDtcg(JSON.stringify(root));

          expect(errors.map((e) => e.path).sort()).toEqual([...badPaths].sort());
          for (const [path, tok] of validPaths) {
            let node: unknown = set.tokens;
            for (const seg of path.split('.')) node = (node as Record<string, unknown>)[seg];
            expect(node).toEqual(tok);
          }
          return true;
        },
      ),
      { numRuns: 200 },
    );
  });
});
