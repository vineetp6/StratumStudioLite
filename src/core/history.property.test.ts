import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { createDoc, createNode, addNode, type Doc } from './document';
import { History } from './history';

// Feature: stratum-studio-lite, Property 9: Undo and redo are inverses
// **Validates: Requirements 5.1, 5.2, 5.3, 5.4**
describe('Feature: stratum-studio-lite, Property 9: Undo and redo are inverses', () => {
  const ids = fc.uniqueArray(fc.stringMatching(/^[a-z]{1,6}$/), { minLength: 1, maxLength: 20 });

  const build = (names: string[]) => {
    const docs: Doc[] = [createDoc()];
    for (const n of names) docs.push(addNode(docs[docs.length - 1], createNode(n, 'rect')));
    return docs;
  };

  it('commit/undo/redo are inverses, add one step each, and a new edit clears redo', () => {
    fc.assert(
      fc.property(ids, fc.stringMatching(/^[A-Z]{1,6}$/), (names, extra) => {
        const docs = build(names);
        const h = new History(docs[0]);
        for (let i = 1; i < docs.length; i++) {
          h.commit(`e${i}`, docs[i]);
          expect(h.undoCount).toBe(i);
          expect(h.undo()).toBe(docs[i - 1]);
          expect(h.redo()).toBe(docs[i]);
          expect(h.doc).toBe(docs[i]);
        }
        // Undo everything, then redo everything.
        for (let i = docs.length - 1; i > 0; i--) expect(h.undo()).toBe(docs[i - 1]);
        expect(h.canUndo).toBe(false);
        for (let i = 1; i < docs.length; i++) expect(h.redo()).toBe(docs[i]);

        // New edit after an undo empties redo.
        h.undo();
        expect(h.canRedo).toBe(true);
        const before = h.undoCount;
        h.commit('new', addNode(h.doc, createNode(extra, 'rect')));
        expect(h.redoCount).toBe(0);
        expect(h.canRedo).toBe(false);
        expect(h.undoCount).toBe(before + 1);
      }),
      { numRuns: 100 },
    );
  });
});
