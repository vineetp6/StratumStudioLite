import { describe, expect, it } from 'vitest';
import {
  addNode,
  createDoc,
  createNode,
  deleteNodes,
  reorderNodes,
  setScratchpad,
  toggleScratchpad,
  type Doc,
  type Node,
} from '../document';
import type { FlexConfig, Sizing } from './flex';
import { computeLayout, IncrementalLayout } from './incremental';

const cfg = (o: Partial<FlexConfig> = {}): FlexConfig => ({
  direction: 'row',
  wrap: false,
  gap: 0,
  padding: { top: 0, right: 0, bottom: 0, left: 0 },
  justify: 'start',
  align: 'start',
  ...o,
});
const fixed = (value: number): Sizing => ({ mode: 'fixed', value });
const hug: Sizing = { mode: 'hug' };
const fill: Sizing = { mode: 'fill' };

const frame = (id: string, w: number, h: number, layout: FlexConfig, sizing?: { w: Sizing; h: Sizing }) =>
  createNode(id, 'frame', { width: w, height: h, layout, sizing });
const rect = (id: string, w: number, h: number, sizing?: { w: Sizing; h: Sizing }) =>
  createNode(id, 'rect', { width: w, height: h, sizing });

function build(): Doc {
  let d = createDoc();
  d = addNode(d, frame('root', 400, 200, cfg({ gap: 10, padding: { top: 5, right: 5, bottom: 5, left: 5 } })));
  d = addNode(d, rect('a', 50, 20, { w: fixed(50), h: fixed(20) }), 'root');
  d = addNode(d, frame('inner', 0, 0, cfg({ direction: 'column', gap: 4 }), { w: hug, h: fill }), 'root');
  d = addNode(d, rect('b', 30, 10, { w: fixed(30), h: fixed(10) }), 'inner');
  d = addNode(d, rect('c', 40, 12, { w: fixed(40), h: fixed(12) }), 'inner');
  d = addNode(d, rect('f', 0, 0, { w: fill, h: fixed(30) }), 'root');
  return d;
}

const asObj = (r: ReadonlyMap<string, unknown>) => Object.fromEntries(r);

function patch(d: Doc, id: string, p: Partial<Node>): Doc {
  return { ...d, nodes: { ...d.nodes, [id]: { ...d.nodes[id], ...p } } };
}

describe('incremental layout', () => {
  it('sizes hug bottom-up and fill top-down', () => {
    const r = computeLayout(build());
    // inner hugs width: max(30, 40) = 40; fills height of root content (190)
    expect(r.get('inner')).toMatchObject({ x: 65, y: 5, width: 40, height: 190 });
    // f fills remaining main space: 390 - 50 - 40 - 2*10 = 280
    expect(r.get('f')).toMatchObject({ x: 115, width: 280, height: 30 });
    expect(r.get('c')).toMatchObject({ x: 0, y: 14, width: 40, height: 12 });
  });

  it('hug frame sizes to children plus padding and gap', () => {
    let d = createDoc();
    d = addNode(d, frame('h', 1, 1, cfg({ gap: 6, padding: { top: 2, right: 3, bottom: 2, left: 3 } }), { w: hug, h: hug }));
    d = addNode(d, rect('x', 10, 8, { w: fixed(10), h: fixed(8) }), 'h');
    d = addNode(d, rect('y', 20, 14, { w: fixed(20), h: fixed(14) }), 'h');
    expect(computeLayout(d).get('h')).toMatchObject({ width: 10 + 20 + 6 + 6, height: 14 + 4 });
  });

  const edits: Array<[string, (d: Doc) => Doc, string[]]> = [
    ['resize leaf', (d) => patch(d, 'b', { sizing: { w: fixed(70), h: fixed(10) } }), ['inner']],
    ['frame resize', (d) => patch(d, 'root', { width: 600, height: 300 }), ['root']],
    ['add child', (d) => addNode(d, rect('n', 25, 25, { w: fixed(25), h: fixed(25) }), 'inner'), ['inner']],
    ['remove child', (d) => deleteNodes(d, ['a']), ['root']],
    ['reorder', (d) => reorderNodes(d, ['a'], 'front'), ['root']],
    ['remove subtree', (d) => deleteNodes(d, ['inner']), ['root']],
  ];

  for (const [name, edit] of edits) {
    it(`matches full solve after: ${name}`, () => {
      const base = build();
      const eng = new IncrementalLayout();
      eng.update(base);
      const next = edit(base);
      const inc = eng.update(next);
      expect(asObj(inc)).toEqual(asObj(computeLayout(next)));
    });
  }

  it('matches full solve with an explicit dirty list', () => {
    const base = build();
    const eng = new IncrementalLayout();
    eng.update(base);
    const next = patch(base, 'c', { sizing: { w: fixed(90), h: fixed(12) } });
    const inc = eng.update(next, ['c']);
    expect(asObj(inc)).toEqual(asObj(computeLayout(next)));
    expect(inc.get('inner')?.width).toBe(90);
  });

  it('only recomputes the dirty path, not unrelated subtrees', () => {
    let d = build();
    d = addNode(d, frame('other', 100, 100, cfg()));
    d = addNode(d, rect('o1', 10, 10), 'other');
    const eng = new IncrementalLayout();
    eng.update(d);
    eng.update(patch(d, 'o1', { width: 20 }));
    expect(eng.recomputed).toEqual(['other']);
  });

  it('skips descendants when a changed frame keeps the same assigned size', () => {
    const base = build();
    const eng = new IncrementalLayout();
    eng.update(base);
    // Moving `a` by a fixed size change that keeps `inner` size identical.
    eng.update(patch(base, 'a', { sizing: { w: fixed(50), h: fixed(25) } }));
    expect(eng.recomputed).toEqual(['root']);
  });
});

describe('Scratchpad_Mode (Req 4.1-4.3)', () => {
  it('skips layout while enabled, keeps config, and resumes when disabled', () => {
    const d = build();
    const laidOut = computeLayout(d);
    const on = setScratchpad(d, true);
    const res = computeLayout(on);
    expect(res.get('f')).toEqual({ id: 'f', x: d.nodes.f.x, y: d.nodes.f.y, width: 0, height: 0 });
    expect(res.get('f')).not.toEqual(laidOut.get('f'));
    expect(on.nodes).toBe(d.nodes);
    const off = toggleScratchpad(on);
    expect(off.scratchpad).toBe(false);
    expect(off.nodes).toBe(d.nodes);
    expect(computeLayout(off)).toEqual(laidOut);
  });

  it('IncrementalLayout resumes with a full solve after disabling', () => {
    const d = build();
    const inc = new IncrementalLayout();
    inc.update(d);
    inc.update(setScratchpad(d, true));
    expect(inc.update(d)).toEqual(computeLayout(d));
  });
});
