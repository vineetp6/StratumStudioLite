import { describe, expect, it } from 'vitest';
import { createDoc, createNode, addNode, type Doc } from './document';
import { History } from './history';

const add = (d: Doc, id: string): Doc => addNode(d, createNode(id, 'rect'));

describe('History', () => {
  it('records one step per commit and undoes/redoes it', () => {
    const d0 = createDoc();
    const h = new History(d0);
    const d1 = add(d0, 'a');
    h.commit('add', d1);
    expect(h.doc).toBe(d1);
    expect(h.undo()).toBe(d0);
    expect(h.redo()).toBe(d1);
  });

  it('returns null when nothing to undo/redo', () => {
    const h = new History(createDoc());
    expect(h.undo()).toBeNull();
    expect(h.redo()).toBeNull();
  });

  it('clears redo on a new edit after undo', () => {
    const d0 = createDoc();
    const h = new History(d0);
    h.commit('a', add(d0, 'a'));
    h.undo();
    h.commit('b', add(d0, 'b'));
    expect(h.canRedo).toBe(false);
    expect(h.redo()).toBeNull();
  });

  it('coalesces a gesture into a single step', () => {
    const d0 = createDoc();
    const h = new History(d0);
    h.beginGesture();
    let d = d0;
    for (const id of ['a', 'b', 'c']) {
      d = add(d, id);
      h.commit('drag', d);
    }
    h.endGesture();
    expect(h.undoCount).toBe(1);
    expect(h.undo()).toBe(d0);
    expect(h.redo()).toBe(d);
  });

  it('records no step for an empty gesture', () => {
    const h = new History(createDoc());
    h.beginGesture();
    h.endGesture();
    expect(h.undoCount).toBe(0);
  });

  it('retains at least 200 steps and drops the oldest beyond the cap', () => {
    const h = new History(createDoc(), 10); // clamped up to 200
    let d = h.doc;
    for (let i = 0; i < 250; i++) {
      d = add(d, `n${i}`);
      h.commit('add', d);
    }
    expect(h.undoCount).toBe(200);

    const big = new History(createDoc());
    d = big.doc;
    for (let i = 0; i < 600; i++) {
      d = add(d, `n${i}`);
      big.commit('add', d);
    }
    expect(big.undoCount).toBe(500);
  });
});
