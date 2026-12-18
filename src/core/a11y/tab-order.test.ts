import { describe, expect, it } from 'vitest';
import { addNode, createDoc, createNode, type Doc } from '../document';
import { setTabIndex, tabOrder, tabOrderMarkers } from './tab-order';

function build(): Doc {
  let d = createDoc();
  d = addNode(d, createNode('a', 'rect', { a11y: { role: 'button' } }));
  d = addNode(d, createNode('b', 'rect', { a11y: { tabIndex: 2 } }));
  d = addNode(d, createNode('c', 'rect')); // not focusable
  d = addNode(d, createNode('d', 'rect', { a11y: { tabIndex: 1 } }));
  d = addNode(d, createNode('e', 'rect', { a11y: { role: 'link', tabIndex: -1 } })); // skipped
  return d;
}

const ids = (d: Doc) => tabOrder(d).map((n) => n.id);

describe('tabOrder', () => {
  it('orders positive tabIndex first, then document order', () => {
    expect(ids(build())).toEqual(['d', 'b', 'a']);
  });
  it('visits children depth-first in document order', () => {
    let d = createDoc();
    d = addNode(d, createNode('p', 'frame', { a11y: { tabIndex: 0 } }));
    d = addNode(d, createNode('q', 'rect', { a11y: { tabIndex: 0 } }));
    d = addNode(d, createNode('k', 'rect', { a11y: { tabIndex: 0 } }), 'p');
    expect(ids(d)).toEqual(['p', 'k', 'q']);
  });
});

describe('setTabIndex and markers', () => {
  it('updates order and numbered markers live', () => {
    const d = build();
    expect(tabOrderMarkers(d).map((m) => [m.id, m.position])).toEqual([
      ['d', 1],
      ['b', 2],
      ['a', 3],
    ]);
    const d2 = setTabIndex(d, 'a', 1);
    expect(tabOrderMarkers(d2).map((m) => [m.id, m.position])).toEqual([
      ['a', 1],
      ['d', 2],
      ['b', 3],
    ]);
    expect(d.nodes.a.a11y.tabIndex).toBeUndefined();
  });
  it('clears tabIndex and ignores unknown ids', () => {
    const d = build();
    expect(setTabIndex(d, 'b', undefined).nodes.b.a11y).toEqual({});
    expect(setTabIndex(d, 'zzz', 1)).toBe(d);
  });
  it('uses absolute coordinates for nested nodes', () => {
    let d = createDoc();
    d = addNode(d, createNode('p', 'frame', { x: 10, y: 20 }));
    d = addNode(d, createNode('k', 'rect', { x: 5, y: 6, a11y: { tabIndex: 0 } }), 'p');
    expect(tabOrderMarkers(d)).toEqual([{ id: 'k', position: 1, x: 15, y: 26 }]);
  });
});
