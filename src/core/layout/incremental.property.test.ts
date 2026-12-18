import { describe, it } from 'vitest';
import * as fc from 'fast-check';
import { addNode, createDoc, createNode, deleteNodes, reorderNodes, type Doc, type Node, type NodeId } from '../document';
import type { FlexConfig, Sizing } from './flex';
import { computeLayout, IncrementalLayout } from './incremental';

// Feature: stratum-studio-lite, Property 15: Incremental layout equals full layout
// **Validates: Requirements 8.2**

const sizingArb: fc.Arbitrary<Sizing> = fc.oneof(
  fc.record({ mode: fc.constant('fixed' as const), value: fc.integer({ min: 0, max: 200 }) }),
  fc.constant<Sizing>({ mode: 'hug' }),
  fc.constant<Sizing>({ mode: 'fill' }),
);
const sizePairArb = fc.record({ w: sizingArb, h: sizingArb });
const sideArb = fc.integer({ min: 0, max: 20 });
const cfgArb: fc.Arbitrary<FlexConfig> = fc.record({
  direction: fc.constantFrom('row' as const, 'column' as const),
  wrap: fc.boolean(),
  gap: fc.integer({ min: 0, max: 20 }),
  padding: fc.record({ top: sideArb, right: sideArb, bottom: sideArb, left: sideArb }),
  justify: fc.constantFrom('start' as const, 'center' as const, 'end' as const, 'space-between' as const),
  align: fc.constantFrom('start' as const, 'center' as const, 'end' as const, 'stretch' as const),
});

interface Spec {
  parent: number; // index into earlier specs (mod), ignored for first
  isFrame: boolean;
  w: number;
  h: number;
  layout: FlexConfig;
  sizing: { w: Sizing; h: Sizing };
}
const specArb: fc.Arbitrary<Spec> = fc.record({
  parent: fc.nat(100),
  isFrame: fc.boolean(),
  w: fc.integer({ min: 0, max: 300 }),
  h: fc.integer({ min: 0, max: 300 }),
  layout: cfgArb,
  sizing: sizePairArb,
});

const mk = (id: string, s: Spec): Node =>
  s.isFrame
    ? createNode(id, 'frame', { width: s.w, height: s.h, layout: s.layout, sizing: s.sizing })
    : createNode(id, 'rect', { width: s.w, height: s.h, sizing: s.sizing });

type Edit =
  | { kind: 'add'; spec: Spec; target: number }
  | { kind: 'remove'; target: number }
  | { kind: 'resize'; target: number; sizing: { w: Sizing; h: Sizing } }
  | { kind: 'frameResize'; target: number; w: number; h: number }
  | { kind: 'reorder'; target: number; op: 'front' | 'back' | 'forward' | 'backward' };

const editArb: fc.Arbitrary<Edit> = fc.oneof(
  fc.record({ kind: fc.constant('add' as const), spec: specArb, target: fc.nat(100) }),
  fc.record({ kind: fc.constant('remove' as const), target: fc.nat(100) }),
  fc.record({ kind: fc.constant('resize' as const), target: fc.nat(100), sizing: sizePairArb }),
  fc.record({
    kind: fc.constant('frameResize' as const),
    target: fc.nat(100),
    w: fc.integer({ min: 0, max: 500 }),
    h: fc.integer({ min: 0, max: 500 }),
  }),
  fc.record({
    kind: fc.constant('reorder' as const),
    target: fc.nat(100),
    op: fc.constantFrom('front' as const, 'back' as const, 'forward' as const, 'backward' as const),
  }),
);

function buildDoc(specs: Spec[]): Doc {
  let d = createDoc();
  const ids: NodeId[] = [];
  specs.forEach((s, i) => {
    const id = `n${i}`;
    const frames = ids.filter((x) => d.nodes[x].type === 'frame');
    const parent = i === 0 || frames.length === 0 ? null : frames[s.parent % frames.length];
    d = addNode(d, mk(id, s), parent);
    ids.push(id);
  });
  return d;
}

/** Applies an edit; returns the new doc and the dirty ids for it. */
function applyEdit(d: Doc, e: Edit, counter: number): { doc: Doc; dirty: NodeId[] } {
  const ids = Object.keys(d.nodes);
  if (e.kind === 'add') {
    const frames = ids.filter((x) => d.nodes[x].type === 'frame');
    const parent = frames.length === 0 || e.target % (frames.length + 1) === frames.length ? null : frames[e.target % (frames.length + 1)];
    const id = `e${counter}`;
    return { doc: addNode(d, mk(id, e.spec), parent), dirty: [id] };
  }
  if (ids.length === 0) return { doc: d, dirty: [] };
  const id = ids[e.target % ids.length];
  const node = d.nodes[id];
  const patch = (p: Partial<Node>): Doc => ({ ...d, nodes: { ...d.nodes, [id]: { ...node, ...p } } });
  switch (e.kind) {
    case 'remove':
      return { doc: deleteNodes(d, [id]), dirty: node.parent ? [node.parent] : [] };
    case 'resize':
      return { doc: patch({ sizing: e.sizing }), dirty: [id] };
    case 'frameResize':
      return { doc: patch({ width: e.w, height: e.h }), dirty: [id] };
    case 'reorder':
      return { doc: reorderNodes(d, [id], e.op), dirty: node.parent ? [node.parent] : [] };
  }
}

const asObj = (r: ReadonlyMap<string, unknown>) => Object.fromEntries(r);

describe('Property 15: Incremental layout equals full layout', () => {
  for (const useDirty of [true, false]) {
    it(`Feature: stratum-studio-lite, Property 15: Incremental layout equals full layout (${
      useDirty ? 'explicit dirty list' : 'identity diff'
    })`, () => {
      fc.assert(
        fc.property(
          fc.array(specArb, { minLength: 1, maxLength: 12 }),
          fc.array(editArb, { minLength: 1, maxLength: 8 }),
          (specs, edits) => {
            let doc = buildDoc(specs);
            const eng = new IncrementalLayout();
            eng.update(doc);
            edits.forEach((e, i) => {
              const r = applyEdit(doc, e, i);
              doc = r.doc;
              const inc = useDirty ? eng.update(doc, r.dirty) : eng.update(doc);
              const full = computeLayout(doc);
              if (JSON.stringify(Object.entries(asObj(inc)).sort()) !== JSON.stringify(Object.entries(asObj(full)).sort())) {
                throw new Error(`mismatch after ${JSON.stringify(e)}`);
              }
            });
          },
        ),
        { numRuns: 200 },
      );
    });
  }
});
