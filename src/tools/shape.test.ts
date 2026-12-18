import { describe, expect, it } from 'vitest';
import { createDoc } from '../core/document';
import { createShapeFromDrag, createTextAt, dropNodes, hitTestFrame, reparentNode, snapRect } from './shape';
import { selectAt } from './select';

describe('createShapeFromDrag', () => {
  it('creates a rect matching the drag bounds in any direction', () => {
    const doc = createShapeFromDrag(createDoc(), 'rect', { x: 50, y: 70 }, { x: 10, y: 20 });
    const n = doc.nodes[doc.rootOrder[0]];
    expect(n).toMatchObject({ type: 'rect', x: 10, y: 20, width: 40, height: 50 });
    expect(doc.selection).toEqual([n.id]);
  });

  it('ignores zero-area drags', () => {
    const doc = createDoc();
    expect(createShapeFromDrag(doc, 'frame', { x: 5, y: 5 }, { x: 5, y: 30 })).toBe(doc);
  });
});

describe('createTextAt', () => {
  it('creates a text node with the typed content', () => {
    const doc = createTextAt(createDoc(), { x: 12, y: 8 }, 'Hello');
    const n = doc.nodes[doc.rootOrder[0]];
    expect(n.type).toBe('text');
    expect(n.text?.content).toBe('Hello');
    expect(n).toMatchObject({ x: 12, y: 8 });
  });

  it('creates nothing for empty content', () => {
    const doc = createDoc();
    expect(createTextAt(doc, { x: 0, y: 0 }, '')).toBe(doc);
  });
});

describe('reparenting', () => {
  const setup = () => {
    let doc = createShapeFromDrag(createDoc(), 'frame', { x: 100, y: 100 }, { x: 300, y: 300 });
    const frame = doc.rootOrder[0];
    doc = createShapeFromDrag(doc, 'rect', { x: 0, y: 0 }, { x: 20, y: 20 });
    return { doc, frame, rect: doc.rootOrder[1] };
  };

  it('finds the frame under a point and honors exclusions', () => {
    const { doc, frame } = setup();
    expect(hitTestFrame(doc, { x: 150, y: 150 })).toBe(frame);
    expect(hitTestFrame(doc, { x: 150, y: 150 }, [frame])).toBeNull();
    expect(hitTestFrame(doc, { x: 10, y: 10 })).toBeNull();
  });

  it('dropping a node on a frame makes it a child and keeps world position', () => {
    const { doc, frame, rect } = setup();
    const next = dropNodes(doc, [rect], { x: 150, y: 150 });
    expect(next.nodes[rect].parent).toBe(frame);
    expect(next.nodes[frame].children).toEqual([rect]);
    expect(next.rootOrder).toEqual([frame]);
    expect(next.nodes[rect]).toMatchObject({ x: -100, y: -100 });
  });

  it('refuses to reparent a frame into its own descendant', () => {
    const { doc, frame, rect } = setup();
    const nested = reparentNode(doc, rect, frame);
    expect(reparentNode(nested, frame, rect)).toBe(nested);
  });

  it('creates shapes inside the frame under the drag start', () => {
    const { doc, frame } = setup();
    const next = createShapeFromDrag(doc, 'ellipse', { x: 120, y: 130 }, { x: 160, y: 170 });
    const id = next.selection[0];
    expect(next.nodes[id].parent).toBe(frame);
    expect(next.nodes[id]).toMatchObject({ x: 20, y: 30, width: 40, height: 40 });
  });
});

describe('snapRect and selectAt', () => {
  it('snaps to another rect edge and reports a guide', () => {
    const other = { x: 100, y: 0, width: 50, height: 50 };
    const { rect, guides } = snapRect({ x: 98.5, y: 200, width: 10, height: 10 }, [other], { threshold: 5 });
    expect(rect.x).toBe(100);
    expect(guides.some((g) => g.axis === 'x' && g.position === 100)).toBe(true);
  });

  it('snaps to grid when no guide applies', () => {
    const { rect } = snapRect({ x: 19.2, y: 41, width: 10, height: 10 }, [], { grid: 10, threshold: 2 });
    expect(rect).toMatchObject({ x: 20, y: 40 });
  });

  it('selects the top-most node on click and clears on empty space', () => {
    let doc = createShapeFromDrag(createDoc(), 'rect', { x: 0, y: 0 }, { x: 50, y: 50 });
    const id = doc.selection[0];
    doc = selectAt({ ...doc, selection: [] }, { x: 10, y: 10 });
    expect(doc.selection).toEqual([id]);
    expect(selectAt(doc, { x: 500, y: 500 }).selection).toEqual([]);
  });
});
