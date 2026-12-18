import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { addNode, createDoc, createNode, type Doc, type Node } from '../document';
import {
  addProperty,
  addVariant,
  convertToComponent,
  createInstance,
  materialize,
  setInstanceOverride,
  setInstanceProperty,
  setInstanceVariant,
  setVariantOverride,
  type MaterializedNode,
  type NodeProps,
} from './index';

/** Master: frame n1 with children text n2 (path "0") and rect n3 (path "1"). */
function setup() {
  let d: Doc = { ...createDoc(), nextId: 10 };
  d = addNode(d, createNode('n1', 'frame', { width: 100, height: 40, fills: [{ color: '#00f' }] }));
  d = addNode(d, createNode('n2', 'text', { width: 80, height: 20, text: { content: 'Click' } }), 'n1');
  d = addNode(d, createNode('n3', 'rect', { x: 5, width: 10, height: 10, fills: [{ color: '#111' }] }), 'n1');
  const r = convertToComponent(d, ['n1'], 'Button');
  return { doc: r.doc, cid: r.componentId as string };
}

const PATHS = ['', '0', '1'] as const;
const MASTER_IDS: Record<string, string> = { '': 'n1', '0': 'n2', '1': 'n3' };

const propsArb: fc.Arbitrary<NodeProps> = fc.record(
  {
    width: fc.integer({ min: 1, max: 500 }),
    height: fc.integer({ min: 1, max: 500 }),
    fills: fc.constantFrom([{ color: '#f00' }], [{ color: '#0f0' }], []),
    visible: fc.boolean(),
  },
  { requiredKeys: [] },
);
const overrideTableArb = fc.dictionary(fc.constantFrom(...PATHS), propsArb, { maxKeys: 3 });
const editArb = fc.record({
  path: fc.constantFrom(...PATHS),
  props: fc.record(
    { width: fc.integer({ min: 501, max: 900 }), height: fc.integer({ min: 501, max: 900 }), fills: fc.constantFrom([{ color: '#abc' }], [{ color: '#def' }]) },
    { requiredKeys: [] },
  ),
});

function flatten(m: MaterializedNode, path = '', out: Record<string, MaterializedNode> = {}) {
  out[path] = m;
  m.children.forEach((c, i) => flatten(c, path === '' ? `${i}` : `${path}/${i}`, out));
  return out;
}

describe('components property tests', () => {
  // Feature: stratum-studio-lite, Property 24: Instances follow the master except for overrides
  it('Property 24: Instances follow the master except for overrides', () => {
    // **Validates: Requirements 13.4, 13.6**
    fc.assert(
      fc.property(
        overrideTableArb,
        overrideTableArb,
        fc.boolean(),
        fc.boolean(),
        fc.string({ maxLength: 8 }),
        fc.boolean(),
        fc.array(editArb, { maxLength: 4 }),
        (variantOv, instOv, useVariant, setBool, textVal, setText, edits) => {
          const s = setup();
          let doc = s.doc;
          const cid = s.cid;
          const vr = addVariant(doc, cid, 'Hover');
          doc = vr.doc;
          const vid = vr.variantId as string;
          for (const [p, props] of Object.entries(variantOv)) doc = setVariantOverride(doc, cid, vid, p, props);
          doc = addProperty(doc, cid, { name: 'show', type: 'boolean', default: true, targetPath: '1' });
          doc = addProperty(doc, cid, { name: 'label', type: 'text', default: 'Default', targetPath: '0' });
          const ci = createInstance(doc, cid, 7, 9);
          doc = ci.doc;
          const iid = ci.instanceId as string;
          if (useVariant) doc = setInstanceVariant(doc, iid, vid);
          for (const [p, props] of Object.entries(instOv)) doc = setInstanceOverride(doc, iid, p, props);
          if (setBool) doc = setInstanceProperty(doc, iid, 'show', false);
          if (setText) doc = setInstanceProperty(doc, iid, 'label', textVal);

          // Edit the master.
          for (const e of edits) {
            const id = MASTER_IDS[e.path];
            doc = { ...doc, nodes: { ...doc.nodes, [id]: { ...doc.nodes[id], ...e.props } as Node } };
          }

          const flat = flatten(materialize(doc, iid) as MaterializedNode);
          for (const p of PATHS) {
            const master = doc.nodes[MASTER_IDS[p]];
            const expected: Record<string, unknown> = {
              width: master.width,
              height: master.height,
              fills: master.fills,
              visible: master.visible,
              ...(useVariant ? variantOv[p] : {}),
              ...instOv[p],
            };
            // The boolean property always drives `visible` (default true).
            if (p === '1') expected.visible = !setBool;
            if (p === '0') expected.content = setText ? textVal : 'Default';
            const got = flat[p] as unknown as Record<string, unknown>;
            for (const k of ['width', 'height', 'fills', 'visible']) expect(got[k]).toEqual(expected[k]);
            if (p === '0') expect((got.text as { content: string }).content).toBe(expected.content);
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});
