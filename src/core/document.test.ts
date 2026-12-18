import { describe, expect, it } from 'vitest';
import {
  addNode,
  createDoc,
  createNode,
  deleteNodes,
  duplicateNodes,
  groupNodes,
  newId,
  reorderNodes,
  select,
  ungroupNodes,
  type Doc,
} from './document';

function build(): Doc {
  let d = createDoc();
  d = addNode(d, createNode('a', 'frame', { x: 10, y: 20, width: 100, height: 100 }));
  d = addNode(d, createNode('b', 'rect', { x: 5, y: 6, width: 10, height: 10 }), 'a');
  d = addNode(d, createNode('c', 'rect', { x: 1, y: 2, width: 10, height: 10 }), 'b');
  d = addNode(d, createNode('d', 'ellipse', { x: 200, y: 0, width: 50, height: 50 }));
  d = addNode(d, createNode('e', 'text', { x: 300, y: 0, width: 50, height: 20 }));
  return d;
}

describe('document reducers', () => {
  it('select supports replace, add and toggle and ignores unknown ids', () => {
    let d = select(build(), ['a', 'zzz']);
    expect(d.selection).toEqual(['a']);
    d = select(d, ['d'], 'add');
    expect(d.selection).toEqual(['a', 'd']);
    d = select(d, ['a'], 'toggle');
    expect(d.selection).toEqual(['d']);
  });

  it('delete removes descendants and detaches from the parent', () => {
    const before = build();
    const d = deleteNodes(select(before, ['b']), ['b']);
    expect(Object.keys(d.nodes).sort()).toEqual(['a', 'd', 'e']);
    expect(d.nodes.a.children).toEqual([]);
    expect(d.selection).toEqual([]);
    expect(before.nodes.b).toBeDefined(); // input not mutated
  });

  it('duplicate copies subtrees with fresh ids and leaves originals intact', () => {
    const before = build();
    const d = duplicateNodes(before, ['a']);
    expect(d.rootOrder).toHaveLength(4);
    expect(d.rootOrder[0]).toBe('a');
    const copyId = d.rootOrder[1];
    expect(copyId).not.toBe('a');
    const copy = d.nodes[copyId];
    expect(copy.children).toHaveLength(1);
    expect(['a', 'b', 'c']).not.toContain(copy.children[0]);
    expect(d.nodes[copy.children[0]].parent).toBe(copyId);
    expect(d.selection).toEqual([copyId]);
    for (const id of ['a', 'b', 'c', 'd', 'e']) expect(d.nodes[id]).toBe(before.nodes[id]);
  });

  it('newId never collides with existing ids', () => {
    let d = createDoc();
    d = addNode(d, createNode('n1', 'rect'));
    expect(newId(d).id).toBe('n2');
  });

  it('group then ungroup restores structure and positions', () => {
    const before = build();
    const grouped = groupNodes(before, ['d', 'e']);
    const gid = grouped.selection[0];
    expect(grouped.nodes[gid].type).toBe('group');
    expect(grouped.nodes[gid].children).toEqual(['d', 'e']);
    expect(grouped.rootOrder).toEqual(['a', gid]);
    expect(grouped.nodes.d.parent).toBe(gid);

    const restored = ungroupNodes(grouped, [gid]);
    expect(restored.rootOrder).toEqual(before.rootOrder);
    expect(restored.nodes).toEqual(before.nodes);
    expect(restored.selection).toEqual(['d', 'e']);
  });

  it('group refuses nodes with different parents', () => {
    const d = build();
    expect(groupNodes(d, ['b', 'd'])).toBe(d);
  });

  it('reorder moves nodes among siblings', () => {
    const d = build();
    expect(reorderNodes(d, ['a'], 'front').rootOrder).toEqual(['d', 'e', 'a']);
    expect(reorderNodes(d, ['e'], 'back').rootOrder).toEqual(['e', 'a', 'd']);
    expect(reorderNodes(d, ['a'], 'forward').rootOrder).toEqual(['d', 'a', 'e']);
    expect(reorderNodes(d, ['e'], 'backward').rootOrder).toEqual(['a', 'e', 'd']);
    expect(reorderNodes(d, ['e'], 'front')).toBe(d);
  });
});
