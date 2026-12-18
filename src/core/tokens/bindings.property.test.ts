import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { addNode, createDoc, createNode, type Doc } from '../document';
import { applyBindings } from './bindings';
import { resolve } from './resolve';
import type { TokenSet } from './types';

const hex = fc.integer({ min: 0, max: 0xffffff }).map((n) => '#' + n.toString(16).padStart(6, '0'));
const dim = fc.record({
  value: fc.integer({ min: 0, max: 500 }),
  unit: fc.constantFrom('px' as const, 'rem' as const),
});
const toPx = (d: { value: number; unit: 'px' | 'rem' }) => (d.unit === 'rem' ? d.value * 16 : d.value);

type Scenario = {
  colors: string[];
  dims: { value: number; unit: 'px' | 'rem' }[];
  newColors: string[];
  newDims: { value: number; unit: 'px' | 'rem' }[];
  // per node: binds fill color to color token index (or null), width to dim token index (or null)
  nodes: { color: number | null; width: number | null; baseColor: string; baseWidth: number }[];
  aliasColor: boolean;
};

const scenario: fc.Arbitrary<Scenario> = fc
  .record({ nc: fc.integer({ min: 1, max: 4 }), nd: fc.integer({ min: 1, max: 4 }) })
  .chain(({ nc, nd }) =>
    fc.record({
      colors: fc.array(hex, { minLength: nc, maxLength: nc }),
      dims: fc.array(dim, { minLength: nd, maxLength: nd }),
      newColors: fc.array(hex, { minLength: nc, maxLength: nc }),
      newDims: fc.array(dim, { minLength: nd, maxLength: nd }),
      nodes: fc.array(
        fc.record({
          color: fc.option(fc.nat({ max: nc - 1 }), { nil: null }),
          width: fc.option(fc.nat({ max: nd - 1 }), { nil: null }),
          baseColor: hex,
          baseWidth: fc.integer({ min: 0, max: 1000 }),
        }),
        { minLength: 1, maxLength: 6 },
      ),
      aliasColor: fc.boolean(),
    }),
  );

function build(colors: string[], dims: Scenario['dims'], aliasColor: boolean): TokenSet {
  const c: Record<string, { $type: 'color'; $value: string }> = {};
  colors.forEach((v, i) => (c[`c${i}`] = { $type: 'color', $value: v }));
  // When aliasColor, token c0 is an alias to a base token so alias chains are exercised.
  const base: Record<string, { $type: 'color'; $value: string }> = {};
  if (aliasColor) {
    base.base = { $type: 'color', $value: colors[0] };
    c.c0 = { $type: 'color', $value: '{base.base}' };
  }
  const d: Record<string, { $type: 'dimension'; $value: { value: number; unit: 'px' | 'rem' } }> = {};
  dims.forEach((v, i) => (d[`d${i}`] = { $type: 'dimension', $value: v }));
  return {
    tokens: { color: c, size: d, ...(aliasColor ? { base } : {}) },
    modes: [{ id: 'light', name: 'Light' }],
    activeMode: 'light',
    overrides: {},
  };
}

function buildDoc(s: Scenario): Doc {
  let doc = createDoc();
  s.nodes.forEach((n, i) => {
    const bindings: Record<string, string> = {};
    if (n.color !== null) bindings['fills.0.color'] = `color.c${n.color}`;
    if (n.width !== null) bindings.width = `size.d${n.width}`;
    doc = addNode(
      doc,
      createNode(`n${i}`, 'rect', {
        width: n.baseWidth,
        height: 77,
        fills: [{ color: n.baseColor }],
        bindings,
      }),
    );
  });
  return doc;
}

function checkBound(doc: Doc, set: TokenSet, s: Scenario, original: Doc) {
  s.nodes.forEach((n, i) => {
    const node = doc.nodes[`n${i}`];
    const orig = original.nodes[`n${i}`];
    if (n.color !== null) {
      const r = resolve(set, `color.c${n.color}`, set.activeMode);
      expect(r.ok).toBe(true);
      if (r.ok) expect(node.fills[0].color).toBe(r.value.value);
    } else {
      expect(node.fills[0].color).toBe(orig.fills[0].color);
    }
    if (n.width !== null) {
      const r = resolve(set, `size.d${n.width}`, set.activeMode);
      expect(r.ok).toBe(true);
      if (r.ok) expect(node.width).toBe(toPx(r.value.value as { value: number; unit: 'px' | 'rem' }));
    } else {
      expect(node.width).toBe(orig.width);
    }
    expect(node.height).toBe(orig.height);
  });
}

describe('Feature: stratum-studio-lite, Property 20: Bindings follow token values', () => {
  it('bound props equal resolved tokens, and follow token changes while unbound props stay', () => {
    // **Validates: Requirements 10.6, 10.7**
    fc.assert(
      fc.property(scenario, (s) => {
        const doc = buildDoc(s);
        const set1 = build(s.colors, s.dims, s.aliasColor);
        const out1 = applyBindings(doc, set1);
        checkBound(out1, set1, s, doc);

        const set2 = build(s.newColors, s.newDims, s.aliasColor);
        const out2 = applyBindings(out1, set2);
        checkBound(out2, set2, s, doc);
      }),
      { numRuns: 100 },
    );
  });
});
