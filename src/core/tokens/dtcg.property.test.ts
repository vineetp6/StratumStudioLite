import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { exportDtcg, importDtcg } from './dtcg';
import type { Token, TokenGroup, TokenSet, TokenType, TokenValue } from './types';

// Feature: stratum-studio-lite, Property 22: DTCG export is canonical and round-trips
// **Validates: Requirements 12.1, 12.3**

const name = fc.stringMatching(/^[a-z][a-zA-Z0-9_-]{0,5}$/).filter((s) => s !== '__proto__');
const num = fc.double({ noNaN: true, noDefaultInfinity: true }).map((x) => x + 0);
const hex = fc.oneof(
  fc.stringMatching(/^#[0-9a-f]{6}$/),
  fc.stringMatching(/^#[0-9A-F]{8}$/),
);
const dim = fc.record({ value: num, unit: fc.constantFrom('px' as const, 'rem' as const) });
const alias = fc
  .array(name, { minLength: 1, maxLength: 3 })
  .map((p) => `{${p.join('.')}}`);

const valueFor: Record<TokenType, fc.Arbitrary<TokenValue>> = {
  color: hex,
  dimension: dim,
  number: num,
  boolean: fc.boolean(),
  typography: fc.record(
    { fontFamily: fc.string(), fontSize: dim, fontWeight: num, lineHeight: num, letterSpacing: dim },
    { requiredKeys: ['fontFamily', 'fontSize', 'fontWeight', 'lineHeight'] },
  ),
  shadow: fc.record({ color: hex, offsetX: dim, offsetY: dim, blur: dim, spread: dim }),
  border: fc.record({
    color: hex,
    width: dim,
    style: fc.constantFrom('solid' as const, 'dashed' as const, 'dotted' as const),
  }),
  gradient: fc.record(
    {
      stops: fc.array(fc.record({ color: hex, position: num }), { maxLength: 3 }),
      angle: num,
    },
    { requiredKeys: ['stops'] },
  ),
};
const types = Object.keys(valueFor) as TokenType[];

const tokenArb: fc.Arbitrary<Token> = fc
  .constantFrom(...types)
  .chain((t) =>
    fc.record(
      {
        $type: fc.constant(t),
        $value: fc.oneof({ weight: 4, arbitrary: valueFor[t] }, { weight: 1, arbitrary: alias }),
        $description: fc.string(),
      },
      { requiredKeys: ['$type', '$value'] },
    ),
  ) as fc.Arbitrary<Token>;

const groupArb = fc.letrec<{ group: TokenGroup }>((tie) => ({
  group: fc.dictionary(
    name,
    fc.oneof({ weight: 3, arbitrary: tokenArb }, { weight: 1, arbitrary: tie('group') }),
    { maxKeys: 4 },
  ),
})).group;

const overrideValue: fc.Arbitrary<TokenValue> = fc.oneof(
  fc.constantFrom(...types).chain((t) => valueFor[t]),
  alias,
);

const setArb: fc.Arbitrary<TokenSet> = fc
  .record({
    tokens: groupArb,
    modeIds: fc.uniqueArray(name, { minLength: 1, maxLength: 3 }),
    names: fc.array(fc.string(), { minLength: 3, maxLength: 3 }),
    active: fc.nat(),
  })
  .chain(({ tokens, modeIds, names, active }) =>
    fc
      .tuple(
        ...modeIds.map(() =>
          fc.dictionary(
            fc.array(name, { minLength: 1, maxLength: 3 }).map((p) => p.join('.')),
            overrideValue,
            { maxKeys: 3 },
          ),
        ),
      )
      .map((ovs) => {
        const overrides: TokenSet['overrides'] = {};
        modeIds.forEach((id, i) => (overrides[id] = ovs[i]));
        return {
          tokens,
          modes: modeIds.map((id, i) => ({ id, name: names[i] })),
          activeMode: modeIds[active % modeIds.length],
          overrides,
        };
      }),
  );

function keysSorted(v: unknown): boolean {
  if (Array.isArray(v)) return v.every(keysSorted);
  if (v && typeof v === 'object') {
    const keys = Object.keys(v);
    const sorted = [...keys].sort();
    return keys.every((k, i) => k === sorted[i]) && Object.values(v).every(keysSorted);
  }
  return true;
}

describe('Property 22: DTCG export is canonical and round-trips', () => {
  it('exports with sorted keys and round-trips without errors', () => {
    fc.assert(
      fc.property(setArb, (set) => {
        const text = exportDtcg(set);
        expect(keysSorted(JSON.parse(text))).toBe(true);
        const { set: back, errors } = importDtcg(text);
        expect(errors).toEqual([]);
        expect(back).toEqual(set);
        expect(exportDtcg(back)).toBe(text);
      }),
      { numRuns: 200 },
    );
  });
});
