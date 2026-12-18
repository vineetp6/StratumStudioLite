import { describe, expect, it } from 'vitest';
import { addNode, createDoc, createNode } from '../core/document';
import { createPathNode, mergeGeometry, parseHexColor, setNodeRect, textContrast } from './ops';
import { sampleDoc } from './ops';
import { AppStore } from './store';

describe('ops', () => {
  it('parses hex colors', () => {
    expect(parseHexColor('#fff')).toEqual({ r: 255, g: 255, b: 255, a: 1 });
    expect(parseHexColor('#00000080')?.a).toBeCloseTo(0.5, 2);
    expect(parseHexColor('red')).toBeNull();
  });

  it('createPathNode stores anchors relative to the node and ignores one-point paths', () => {
    const doc = createDoc();
    expect(createPathNode(doc, { anchors: [{ x: 5, y: 5 }], closed: false })).toBe(doc);
    const out = createPathNode(doc, { anchors: [{ x: 10, y: 20 }, { x: 40, y: 60 }], closed: false });
    const n = out.nodes[out.rootOrder[0]];
    expect([n.x, n.y, n.width, n.height]).toEqual([10, 20, 30, 40]);
    expect(n.path?.anchors[1]).toEqual({ x: 30, y: 40 });
  });

  it('setNodeRect turns an axis of an Auto-Layout sized node into fixed', () => {
    let doc = addNode(createDoc(), createNode('a', 'rect', { width: 10, height: 10, sizing: { w: { mode: 'fill' }, h: { mode: 'hug' } } }));
    doc = setNodeRect(doc, 'a', { width: 50 });
    expect(doc.nodes.a.sizing).toEqual({ w: { mode: 'fixed', value: 50 }, h: { mode: 'hug' } });
  });

  it('mergeGeometry keeps authoring sizes for nodes a tool did not resize', () => {
    const authoring = sampleDoc();
    const laid = new AppStore({ doc: authoring }).getState().derived.toolDoc;
    const loginId = authoring.rootOrder[0];
    const childId = authoring.nodes[loginId].children[1];
    const moved = { ...laid, nodes: { ...laid.nodes, [loginId]: { ...laid.nodes[loginId], x: laid.nodes[loginId].x + 5 } } };
    const merged = mergeGeometry(authoring, laid, moved);
    expect(merged.nodes[loginId].x).toBe(authoring.nodes[loginId].x + 5);
    expect(merged.nodes[loginId].height).toBe(authoring.nodes[loginId].height);
    expect(merged.nodes[childId]).toBe(authoring.nodes[childId]);
  });

  it('textContrast reports white text on the primary button as passing AA', () => {
    const s = new AppStore();
    const { renderDoc } = s.getState().derived;
    const login = renderDoc.nodes[renderDoc.rootOrder[0]];
    const button = renderDoc.nodes[login.children[login.children.length - 1]];
    const c = textContrast(renderDoc, button.children[0]);
    expect(c?.aa).toBe(true);
  });
});
