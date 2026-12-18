import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { createDoc, createNode, type Doc, type Node } from './document';
import type { Component, NodeProps } from './components/types';
import type { StateVar } from './state-vars';
import { parse, parseProject, serialize } from './serializer';

// Feature: stratum-studio-lite, Property 11: Project file round trip
// **Validates: Requirements 6.3**

// JSON cannot represent -0 (serialize normalizes it to 0), so generate +0 only.
const num = fc
  .double({ noNaN: true, noDefaultInfinity: true, min: -1e6, max: 1e6 })
  .map((n) => (n === 0 ? 0 : n));
const short = fc.string({ maxLength: 6 });
// Non-integer-like keys: JS orders integer keys numerically regardless of insertion order.
const keyArb = short.map((s) => `k${s}`);
const point = fc.record({ x: num, y: num });

const nodePropsArb: fc.Arbitrary<NodeProps> = fc.record(
  {
    x: num,
    y: num,
    width: num,
    height: num,
    rotation: num,
    visible: fc.boolean(),
    fills: fc.array(fc.record({ color: short, opacity: num }, { requiredKeys: ['color'] }), { maxLength: 2 }),
    text: fc.record({ content: short, fontSize: num, fontFamily: short }, { requiredKeys: ['content'] }),
  },
  { requiredKeys: [] },
);

const baseNodeArb = (id: string): fc.Arbitrary<Node> =>
  fc
    .record({
      type: fc.constantFrom('frame', 'rect', 'ellipse', 'text', 'path', 'group' as const),
      x: num,
      y: num,
      width: num,
      height: num,
      rotation: num,
      fills: fc.array(fc.record({ color: short, opacity: num }, { requiredKeys: ['color'] }), { maxLength: 3 }),
      strokes: fc.array(fc.record({ color: short, width: num }), { maxLength: 2 }),
      bindings: fc.dictionary(keyArb, short, { maxKeys: 3 }),
      a11y: fc.record({ role: short, label: short, tabIndex: fc.integer({ min: -1, max: 10 }) }, { requiredKeys: [] }),
      text: fc.option(fc.record({ content: short, fontSize: num, fontFamily: short }, { requiredKeys: ['content'] }), {
        nil: undefined,
      }),
      path: fc.option(
        fc.record({
          anchors: fc.array(fc.record({ x: num, y: num, hIn: point, hOut: point }, { requiredKeys: ['x', 'y'] }), {
            maxLength: 3,
          }),
          closed: fc.boolean(),
        }),
        { nil: undefined },
      ),
      visible: fc.option(fc.boolean(), { nil: undefined }),
      layout: fc.option(fc.record({ mode: fc.constantFrom('flex', 'grid'), gap: num }), { nil: undefined }),
      sizing: fc.option(fc.record({ w: fc.constantFrom('fixed', 'fill', 'hug') }), { nil: undefined }),
      state: fc.option(
        fc.record(
          {
            input: short,
            text: short,
            toggle: short,
            show: fc.record({ var: short, value: fc.boolean() }),
          },
          { requiredKeys: [] },
        ),
        { nil: undefined },
      ),
    })
    .map(({ type, ...rest }) => {
      const props: Partial<Node> = {};
      for (const [k, v] of Object.entries(rest)) if (v !== undefined) (props as Record<string, unknown>)[k] = v;
      return createNode(id, type, props);
    });

const overridesArb = fc.dictionary(
  fc.constantFrom('', '0', '0/1', '1'),
  nodePropsArb,
  { maxKeys: 3 },
);

const componentArb = (id: string, masterNodeId: string): fc.Arbitrary<Component> =>
  fc.record({
    id: fc.constant(id),
    name: short,
    masterNodeId: fc.constant(masterNodeId),
    variants: fc.array(fc.record({ id: short, name: short, overrides: overridesArb }), { minLength: 1, maxLength: 3 }),
    properties: fc.array(
      fc.record({
        name: short,
        type: fc.constantFrom('boolean', 'text', 'instance-swap' as const),
        default: fc.oneof(fc.boolean(), short),
        targetPath: fc.constantFrom('', '0', '0/1'),
      }),
      { maxLength: 3 },
    ),
  });

const stateVarArb: fc.Arbitrary<StateVar> = fc.oneof(
  fc.record({ name: short, type: fc.constant('string' as const), default: short }),
  fc.record({ name: short, type: fc.constant('number' as const), default: num }),
  fc.record({ name: short, type: fc.constant('boolean' as const), default: fc.boolean() }),
);

/** A valid document: root nodes with optional children, components, scratchpad flag and a selection. */
const docArb: fc.Arbitrary<Doc> = fc
  .record({ roots: fc.integer({ min: 0, max: 3 }), kids: fc.integer({ min: 0, max: 3 }) })
  .chain(({ roots, kids }) => {
    const total = roots + (roots > 0 ? kids : 0);
    const ids = Array.from({ length: total }, (_, i) => `n${i + 1}`);
    return fc
      .tuple(
        fc.tuple(...ids.map(baseNodeArb)),
        fc.boolean(),
        fc.integer({ min: 0, max: 3 }),
        fc.array(fc.nat(), { maxLength: 3 }),
        fc.shuffledSubarray(ids.slice(0, roots), { minLength: roots, maxLength: roots }),
      )
      .chain(([nodes, scratchpad, compCount, selSeeds, rootOrder]) => {
        const doc = createDoc();
        for (const n of nodes) doc.nodes[n.id] = n;
        // Children (ids after the roots) attach to the first root.
        if (roots > 0) {
          for (const n of nodes.slice(roots)) {
            n.parent = ids[0];
            doc.nodes[ids[0]].children.push(n.id);
          }
        }
        doc.rootOrder = rootOrder;
        doc.nextId = total + 1;
        doc.scratchpad = scratchpad;
        doc.selection = ids.length ? selSeeds.map((s) => ids[s % ids.length]) : [];
        const count = ids.length ? compCount : 0;
        return fc
          .tuple(...Array.from({ length: count }, (_, i) => componentArb(`c${i + 1}`, ids[i % ids.length])))
          .map((comps) => {
            for (const c of comps) doc.components[c.id] = c;
            return doc;
          });
      });
  });

describe('Property 11: Project file round trip', () => {
  it('parse(serialize(doc)) equals doc, ignoring transient selection', () => {
    fc.assert(
      fc.property(docArb, (doc) => {
        const r = parse(serialize(doc));
        expect(r.ok).toBe(true);
        if (!r.ok) return;
        expect(r.value).toEqual({ ...doc, selection: [] });
      }),
      { numRuns: 100 },
    );
  });

  it('name, assets and state variables survive the round trip', () => {
    fc.assert(
      fc.property(docArb, short, fc.array(stateVarArb, { maxLength: 4 }), (doc, name, stateVars) => {
        const assets = [
          { path: 'assets/a.webp', kind: 'webp' as const },
          { path: 'b.svg', kind: 'svg' as const },
        ];
        const r = parseProject(serialize(doc, { name, assets, stateVars }));
        expect(r.ok).toBe(true);
        if (!r.ok) return;
        expect(r.value.name).toBe(name);
        expect(r.value.assets).toEqual(assets);
        expect(r.value.stateVars ?? []).toEqual(stateVars);
        expect(r.value.doc).toEqual({ ...doc, selection: [] });
      }),
      { numRuns: 100 },
    );
  });
});
