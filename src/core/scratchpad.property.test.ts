import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { addNode, createDoc, createNode, setScratchpad, toggleScratchpad, type Doc } from './document';
import { IncrementalLayout } from './layout';

// Feature: stratum-studio-lite, Property 8: Scratchpad toggling preserves layout settings
// **Validates: Requirements 4.2**

const layoutArb = fc.record({
  direction: fc.constantFrom('row', 'column'),
  gap: fc.integer({ min: 0, max: 40 }),
  padding: fc.record({
    top: fc.integer({ min: 0, max: 20 }),
    right: fc.integer({ min: 0, max: 20 }),
    bottom: fc.integer({ min: 0, max: 20 }),
    left: fc.integer({ min: 0, max: 20 }),
  }),
  justify: fc.constantFrom('start', 'center', 'end', 'space-between'),
  align: fc.constantFrom('start', 'center', 'end', 'stretch'),
  wrap: fc.boolean(),
});

const docArb = fc
  .array(
    fc.record({
      type: fc.constantFrom('frame', 'rect'),
      layout: layoutArb,
      parentPick: fc.nat(1000),
      w: fc.integer({ min: 1, max: 200 }),
      h: fc.integer({ min: 1, max: 200 }),
    }),
    { minLength: 1, maxLength: 12 },
  )
  .map((specs) => {
    let doc: Doc = createDoc();
    const frames: string[] = [];
    specs.forEach((s, i) => {
      const id = `n${i}`;
      const parent = frames.length > 0 && i > 0 ? frames[s.parentPick % frames.length] : null;
      doc = addNode(
        doc,
        createNode(id, s.type as 'frame' | 'rect', {
          width: s.w,
          height: s.h,
          layout: s.type === 'frame' ? s.layout : undefined,
        }),
        parent,
      );
      if (s.type === 'frame') frames.push(id);
    });
    return doc;
  });

type Op = { kind: 'move'; pick: number; x: number; y: number } | { kind: 'toggle' } | { kind: 'set'; on: boolean };

const opArb: fc.Arbitrary<Op> = fc.oneof(
  fc.record({
    kind: fc.constant('move' as const),
    pick: fc.nat(1000),
    x: fc.integer({ min: -1000, max: 1000 }),
    y: fc.integer({ min: -1000, max: 1000 }),
  }),
  fc.constant({ kind: 'toggle' as const }),
  fc.record({ kind: fc.constant('set' as const), on: fc.boolean() }),
);

const layouts = (doc: Doc): Record<string, unknown> =>
  Object.fromEntries(Object.entries(doc.nodes).map(([id, n]) => [id, structuredClone(n.layout)]));

describe('Property 8: Scratchpad toggling preserves layout settings', () => {
  it('free moves and scratchpad toggles never change any frame layout config', () => {
    fc.assert(
      fc.property(docArb, fc.array(opArb, { maxLength: 30 }), (initial, ops) => {
        const before = layouts(initial);
        const inc = new IncrementalLayout();
        let doc = initial;
        for (const op of ops) {
          if (op.kind === 'toggle') doc = toggleScratchpad(doc);
          else if (op.kind === 'set') doc = setScratchpad(doc, op.on);
          else {
            const ids = Object.keys(doc.nodes);
            const id = ids[op.pick % ids.length];
            doc = { ...doc, nodes: { ...doc.nodes, [id]: { ...doc.nodes[id], x: op.x, y: op.y } } };
          }
          inc.update(doc);
          expect(layouts(doc)).toEqual(before);
        }
      }),
      { numRuns: 100 },
    );
  });
});
