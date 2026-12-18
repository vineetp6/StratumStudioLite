import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import {
  addNode,
  createDoc,
  createNode,
  collectSubtree,
  deleteNodes,
  duplicateNodes,
  groupNodes,
  ungroupNodes,
  type Doc,
  type NodeId,
} from './document';

// Feature: stratum-studio-lite, Property 6: Document operations are scoped
// **Validates: Requirements 2.6**

/** Builds a random forest: each entry picks a parent among earlier nodes (or root). */
const docArb = fc
  .array(
    fc.record({
      parentPick: fc.nat(1000),
      x: fc.integer({ min: 0, max: 500 }),
      y: fc.integer({ min: 0, max: 500 }),
      w: fc.integer({ min: 1, max: 200 }),
      h: fc.integer({ min: 1, max: 200 }),
    }),
    { minLength: 1, maxLength: 20 },
  )
  .map((specs) => {
    let doc: Doc = createDoc();
    specs.forEach((s, i) => {
      const id = `t${i}`;
      const parent = i === 0 || s.parentPick % (i + 1) === i ? null : `t${s.parentPick % (i + 1)}`;
      doc = addNode(
        doc,
        createNode(id, 'rect', { x: s.x, y: s.y, width: s.w, height: s.h }),
        parent,
      );
    });
    return doc;
  });

const ids = (doc: Doc): NodeId[] => Object.keys(doc.nodes);

describe('Property 6: Document operations are scoped', () => {
  it('delete removes exactly the selected nodes and their descendants', () => {
    fc.assert(
      fc.property(docArb, fc.array(fc.nat(1000), { maxLength: 6 }), (doc, picks) => {
        const all = ids(doc);
        const sel = picks.map((p) => all[p % all.length]);
        const expectedRemoved = new Set<NodeId>();
        for (const id of sel) for (const d of collectSubtree(doc, id)) expectedRemoved.add(d);

        const out = deleteNodes(doc, sel);
        const remaining = new Set(ids(out));
        for (const id of all) expect(remaining.has(id)).toBe(!expectedRemoved.has(id));
        for (const id of remaining) {
          expect(out.nodes[id].children.every((c) => remaining.has(c))).toBe(true);
          const p = out.nodes[id].parent;
          expect(p === null || remaining.has(p)).toBe(true);
          expect(out.nodes[id].x).toBe(doc.nodes[id].x);
        }
        expect(out.rootOrder.every((id) => remaining.has(id))).toBe(true);
      }),
      { numRuns: 100 },
    );
  });

  it('duplicate adds copies with fresh ids and leaves originals unchanged', () => {
    fc.assert(
      fc.property(docArb, fc.array(fc.nat(1000), { minLength: 1, maxLength: 6 }), (doc, picks) => {
        const all = ids(doc);
        const sel = picks.map((p) => all[p % all.length]);
        const out = duplicateNodes(doc, sel);

        for (const id of all) expect(out.nodes[id].x).toBe(doc.nodes[id].x);
        for (const id of all) {
          const before = doc.nodes[id];
          const after = out.nodes[id];
          // Originals keep their data; only a parent's children list may gain copies.
          expect({ ...after, children: after.children.filter((c) => before.children.includes(c)) }).toEqual(
            { ...before },
          );
        }
        const fresh = ids(out).filter((id) => !(id in doc.nodes));
        expect(new Set(fresh).size).toBe(fresh.length);
        const expectedTop = new Set<NodeId>();
        const selSet = new Set(sel);
        for (const id of selSet) {
          let p = doc.nodes[id].parent;
          let covered = false;
          while (p !== null) {
            if (selSet.has(p)) covered = true;
            p = doc.nodes[p].parent;
          }
          if (!covered) expectedTop.add(id);
        }
        const copiedCount = [...expectedTop].reduce((n, id) => n + collectSubtree(doc, id).length, 0);
        expect(fresh.length).toBe(copiedCount);
      }),
      { numRuns: 100 },
    );
  });

  it('group then ungroup restores structure and positions', () => {
    fc.assert(
      fc.property(docArb, fc.nat(1000), fc.nat(5), fc.integer({ min: 1, max: 5 }), (doc, pick, start, len) => {
        const all = ids(doc);
        const parent = doc.nodes[all[pick % all.length]].parent;
        const sibs = parent === null ? doc.rootOrder : doc.nodes[parent].children;
        const s = start % sibs.length;
        const members = sibs.slice(s, s + len); // contiguous siblings

        const grouped = groupNodes(doc, members);
        const group = grouped.selection[0];
        expect(grouped.nodes[group].type).toBe('group');
        const restored = ungroupNodes(grouped, [group]);

        expect(restored.nodes).toEqual(doc.nodes);
        expect(restored.rootOrder).toEqual(doc.rootOrder);
      }),
      { numRuns: 100 },
    );
  });
});
