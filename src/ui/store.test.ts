import { describe, expect, it } from 'vitest';
import { AppStore } from './store';
import { createDoc } from '../core/document';
import { createShapeFromDrag } from '../tools/shape';

const empty = () => new AppStore({ doc: createDoc() });

describe('AppStore', () => {
  it('starts with the sample Login frame and starter tokens', () => {
    const s = new AppStore();
    const d = s.getState().doc;
    expect(d.rootOrder).toHaveLength(1);
    expect(d.nodes[d.rootOrder[0]].type).toBe('frame');
    expect(s.getState().tokens.modes.map((m) => m.id)).toEqual(['light', 'dark']);
  });

  it('lays out the sample frame so fill-sized children stretch to the content width', () => {
    const s = new AppStore();
    const { toolDoc } = s.getState().derived;
    const login = toolDoc.nodes[toolDoc.rootOrder[0]];
    const field = toolDoc.nodes[login.children[1]];
    expect(field.width).toBe(login.width - 48);
    expect(login.height).toBeGreaterThan(100);
  });

  it('resolves token bindings for rendering but keeps authoring values', () => {
    const s = new AppStore();
    const rootId = s.getState().doc.rootOrder[0];
    expect(s.getState().derived.renderDoc.nodes[rootId].fills[0].color).toBe('#ffffff');
    s.setActiveMode('dark');
    expect(s.getState().derived.renderDoc.nodes[rootId].fills[0].color).toBe('#1f2937');
    expect(s.getState().doc.nodes[rootId].fills[0].color).toBe('#ffffff');
  });

  it('commits create, undo and redo; selection changes are not undo steps', () => {
    const s = empty();
    s.commitToolResult('Create', createShapeFromDrag(s.getState().derived.toolDoc, 'rect', { x: 0, y: 0 }, { x: 40, y: 30 }));
    const id = s.getState().doc.rootOrder[0];
    expect(s.getState().doc.selection).toEqual([id]);
    s.setSelection([]);
    expect(s.getState().canUndo).toBe(true);
    s.undo();
    expect(s.getState().doc.rootOrder).toHaveLength(0);
    expect(s.getState().canRedo).toBe(true);
    s.redo();
    expect(s.getState().doc.nodes[id].width).toBe(40);
  });

  it('coalesces edits with the same key into one undo step', () => {
    const s = empty();
    s.commitToolResult('Create', createShapeFromDrag(s.getState().derived.toolDoc, 'rect', { x: 0, y: 0 }, { x: 10, y: 10 }));
    const id = s.getState().doc.rootOrder[0];
    for (const x of [1, 2, 3]) {
      const d = s.doc;
      s.edit('x', { ...d, nodes: { ...d.nodes, [id]: { ...d.nodes[id], x } } });
    }
    expect(s.getState().doc.nodes[id].x).toBe(3);
    s.undo();
    expect(s.getState().doc.nodes[id].x).toBe(0);
    expect(s.getState().doc.rootOrder).toEqual([id]);
  });

  it('duplicate, group and ungroup act on the selection; delete removes it', () => {
    const s = empty();
    s.commitToolResult('Create', createShapeFromDrag(s.getState().derived.toolDoc, 'rect', { x: 0, y: 0 }, { x: 10, y: 10 }));
    s.duplicateSelection();
    expect(s.getState().doc.rootOrder).toHaveLength(2);
    s.setSelection(s.getState().doc.rootOrder);
    s.groupSelection();
    const group = s.getState().doc.selection[0];
    expect(s.getState().doc.nodes[group].type).toBe('group');
    s.ungroupSelection();
    expect(s.getState().doc.rootOrder).toHaveLength(2);
    s.deleteSelection();
    expect(s.getState().doc.rootOrder).toHaveLength(0);
  });

  it('round-trips through serializeProject and openProject', () => {
    const a = new AppStore();
    const text = a.serializeProject();
    const b = empty();
    expect(b.openProject(text, 'x.stratum.json').ok).toBe(true);
    expect(b.getState().doc.rootOrder).toEqual(a.getState().doc.rootOrder);
  });

  it('keeps the current document and reports an error when opening invalid text', () => {
    const s = new AppStore();
    const before = s.getState().doc;
    const r = s.openProject('{ nope', 'bad.json');
    expect(r.ok).toBe(false);
    expect(s.getState().doc).toBe(before);
    expect(s.getState().notices.at(-1)?.kind).toBe('error');
  });

  it('zooms about a point and fits content', () => {
    const s = new AppStore();
    s.resizeViewport(1000, 800);
    s.zoomTo(2, 0, 0);
    expect(s.getState().viewport.scale).toBe(2);
    s.fit();
    const v = s.getState().viewport;
    expect(v.scale).toBeGreaterThan(0.2);
    expect(v.scale).toBeLessThanOrEqual(2);
  });
});
