import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { createDoc, createNode, type Doc, type Node } from './document';
import { parse, serialize } from './serializer';

// Feature: stratum-studio-lite, Property 10: Canonical serialization
// **Validates: Requirements 6.1, 6.2**

// Keys are prefixed so they are never integer-like (JS orders those numerically
// regardless of insertion order, which no JSON writer can override).
const keyArb = fc.string({ maxLength: 6 }).map((s) => `k${s}`);
const jsonArb: fc.Arbitrary<unknown> = fc.letrec((tie) => ({
  value: fc.oneof(
    { depthSize: 'small', maxDepth: 3 },
    fc.constant(null),
    fc.boolean(),
    fc.integer(),
    fc.string({ maxLength: 6 }),
    fc.array(tie('value'), { maxLength: 3 }),
    fc.dictionary(keyArb, tie('value'), { maxKeys: 4 }),
  ),
})).value;

const num = fc.double({ noNaN: true, noDefaultInfinity: true, min: -1e6, max: 1e6 });

const nodeArb = (id: string): fc.Arbitrary<Node> =>
  fc
    .record({
      type: fc.constantFrom('frame', 'rect', 'ellipse', 'group' as const),
      x: num,
      y: num,
      width: num,
      height: num,
      rotation: num,
      fills: fc.array(fc.record({ color: fc.string({ maxLength: 7 }), opacity: num }), { maxLength: 3 }),
      strokes: fc.array(fc.record({ color: fc.string({ maxLength: 7 }), width: num }), { maxLength: 2 }),
      bindings: fc.dictionary(keyArb, fc.string({ maxLength: 6 }), { maxKeys: 4 }),
      a11y: fc.record({ role: fc.string({ maxLength: 5 }), label: fc.string({ maxLength: 5 }) }, { requiredKeys: [] }),
      layout: fc.option(jsonArb, { nil: undefined }),
    })
    .map(({ type, layout, ...rest }) => {
      const n = createNode(id, type, rest);
      if (layout !== undefined) n.layout = layout;
      return n;
    });

const docArb: fc.Arbitrary<Doc> = fc
  .integer({ min: 0, max: 5 })
  .chain((count) => {
    const ids = Array.from({ length: count }, (_, i) => `n${i + 1}`);
    return fc.tuple(...ids.map(nodeArb)).map((nodes) => {
      const doc = createDoc();
      for (const n of nodes) doc.nodes[n.id] = n;
      doc.rootOrder = ids;
      doc.nextId = count + 1;
      return doc;
    });
  });

/** Deep-copies a value, rebuilding every object with a shuffled key insertion order. */
function reorder(value: unknown, seed: number): unknown {
  if (Array.isArray(value)) return value.map((v, i) => reorder(v, seed + i + 1));
  if (value !== null && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>);
    const rotated = entries.map((_, i) => entries[(i + seed) % entries.length]).reverse();
    return Object.fromEntries(rotated.map(([k, v], i) => [k, reorder(v, seed + i + 1)]));
  }
  return value;
}

function assertSortedKeys(value: unknown): void {
  if (Array.isArray(value)) return value.forEach(assertSortedKeys);
  if (value !== null && typeof value === 'object') {
    const keys = Object.keys(value);
    expect(keys).toEqual([...keys].sort());
    Object.values(value).forEach(assertSortedKeys);
  }
}

describe('Property 10: Canonical serialization', () => {
  it('every object in the output has sorted keys at all depths', () => {
    fc.assert(
      fc.property(docArb, fc.string({ maxLength: 8 }), (doc, name) => {
        const text = serialize(doc, { name });
        assertSortedKeys(JSON.parse(text));
      }),
      { numRuns: 100 },
    );
  });

  it('structurally equal docs with different key insertion orders serialize byte-identically', () => {
    fc.assert(
      fc.property(docArb, fc.nat(50), (doc, seed) => {
        const shuffled = reorder(doc, seed) as Doc;
        expect(serialize(shuffled, { name: 'p' })).toBe(serialize(doc, { name: 'p' }));
        const reparsed = parse(serialize(doc));
        expect(reparsed.ok).toBe(true);
      }),
      { numRuns: 100 },
    );
  });
});
