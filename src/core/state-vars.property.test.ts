import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { resetState, setVar, stateRuntimeScript, type StateVar, type StateVal } from './state-vars';

// Feature: stratum-studio-lite, Property 26: State variable binding and reset
// **Validates: Requirements 15.3, 15.5**

const defsArb = fc
  .array(fc.oneof(
    fc.string().map((d) => ({ type: 'string' as const, default: d as StateVal })),
    fc.integer({ min: -1000, max: 1000 }).map((d) => ({ type: 'number' as const, default: d as StateVal })),
    fc.boolean().map((d) => ({ type: 'boolean' as const, default: d as StateVal })),
  ), { minLength: 1, maxLength: 6 })
  .map((xs) => xs.map((x, i): StateVar => ({ name: `v${i}`, ...x })));

/** A valid raw input and the value it should produce for the given definition. */
function validUpdate(def: StateVar): fc.Arbitrary<{ raw: string | boolean; expected: StateVal }> {
  switch (def.type) {
    case 'string':
      return fc.string().map((s) => ({ raw: s, expected: s }));
    case 'number':
      return fc.integer({ min: -100000, max: 100000 }).map((n) => ({ raw: String(n), expected: n }));
    case 'boolean':
      return fc.boolean().map((b) => ({ raw: b, expected: b }));
  }
}

describe('Property 26: State variable binding and reset', () => {
  it('holds latest values after valid updates; resetState restores defaults', () => {
    fc.assert(
      fc.property(
        defsArb.chain((defs) =>
          fc.record({
            defs: fc.constant(defs),
            updates: fc.array(
              fc.integer({ min: 0, max: defs.length - 1 }).chain((i) =>
                validUpdate(defs[i]!).map((u) => ({ i, ...u })),
              ),
              { maxLength: 30 },
            ),
          }),
        ),
        ({ defs, updates }) => {
          let state = resetState(defs);
          const latest: Record<string, StateVal> = {};
          for (const d of defs) latest[d.name] = d.default;
          for (const u of updates) {
            const def = defs[u.i]!;
            const r = setVar(state, def, u.raw);
            expect(r.valid).toBe(true);
            state = r.state;
            latest[def.name] = u.expected;
          }
          expect(state).toEqual(latest);
          expect(resetState(defs)).toEqual(Object.fromEntries(defs.map((d) => [d.name, d.default])));
        },
      ),
      { numRuns: 100 },
    );
  });

  it('preview runtime script embeds the definitions and binding/reset hooks', () => {
    fc.assert(
      fc.property(defsArb, (defs) => {
        const script = stateRuntimeScript(defs);
        for (const d of defs) expect(script).toContain(JSON.stringify(d.name));
        for (const a of ['data-state-input', 'data-state-text', 'data-state-show', 'data-state-reset']) {
          expect(script).toContain(a);
        }
      }),
      { numRuns: 100 },
    );
  });
});
