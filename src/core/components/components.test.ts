import { describe, expect, it } from 'vitest';
import { addNode, createDoc, createNode, type Doc } from '../document';
import { parse, serialize } from '../serializer';
import {
  addProperty,
  addVariant,
  clearInstanceOverride,
  convertToComponent,
  createInstance,
  deleteComponent,
  detachInstance,
  materialize,
  setInstanceOverride,
  setInstanceProperty,
  setInstanceVariant,
  setVariantOverride,
} from './index';

/** A button frame (n1) with a label text child (n2). */
function setup() {
  let d: Doc = createDoc();
  d = { ...d, nextId: 10 };
  d = addNode(d, createNode('n1', 'frame', { width: 100, height: 40, fills: [{ color: '#00f' }] }));
  d = addNode(
    d,
    createNode('n2', 'text', { width: 80, height: 20, text: { content: 'Click' } }),
    'n1',
  );
  const { doc, componentId } = convertToComponent(d, ['n1'], 'Button');
  return { doc, cid: componentId as string };
}

describe('components', () => {
  it('converts a single node to a master with a Default variant', () => {
    const { doc, cid } = setup();
    expect(doc.components[cid].masterNodeId).toBe('n1');
    expect(doc.components[cid].variants.map((v) => v.name)).toEqual(['Default']);
  });

  it('groups multiple selected nodes into the master', () => {
    let d = createDoc();
    d = addNode(d, createNode('a', 'rect', { width: 10, height: 10 }));
    d = addNode(d, createNode('b', 'rect', { x: 20, width: 10, height: 10 }));
    const r = convertToComponent(d, ['a', 'b']);
    const master = r.doc.nodes[r.doc.components[r.componentId as string].masterNodeId];
    expect(master.type).toBe('group');
    expect(master.children).toEqual(['a', 'b']);
  });

  it('adds variants, rejecting duplicates', () => {
    const { doc, cid } = setup();
    const a = addVariant(doc, cid, 'Hover');
    expect(a.variantId).not.toBeNull();
    expect(addVariant(a.doc, cid, 'Hover').variantId).toBeNull();
    for (const n of ['Active', 'Error', 'Disabled']) expect(addVariant(a.doc, cid, n).variantId).not.toBeNull();
  });

  it('instances follow master edits except overridden fields', () => {
    const { doc, cid } = setup();
    const { doc: d1, instanceId } = createInstance(doc, cid, 300, 50);
    const id = instanceId as string;
    const d2 = setInstanceOverride(d1, id, '0', { text: { content: 'Buy' } });
    // Edit the master: change fill and text.
    const d3 = {
      ...d2,
      nodes: {
        ...d2.nodes,
        n1: { ...d2.nodes.n1, fills: [{ color: '#f00' }] },
        n2: { ...d2.nodes.n2, text: { content: 'Edited' } },
      },
    };
    const m = materialize(d3, id)!;
    expect(m.id).toBe(id);
    expect([m.x, m.y]).toEqual([300, 50]);
    expect(m.fills).toEqual([{ color: '#f00' }]);
    expect(m.children[0].text?.content).toBe('Buy'); // overridden
    expect(materialize(clearInstanceOverride(d3, id, '0'), id)!.children[0].text?.content).toBe('Edited');
  });

  it('renders the selected variant, with instance overrides on top', () => {
    const { doc, cid } = setup();
    const v = addVariant(doc, cid, 'Hover');
    const d1 = setVariantOverride(v.doc, cid, v.variantId as string, '', { fills: [{ color: '#0ff' }] });
    const { doc: d2, instanceId } = createInstance(d1, cid);
    const id = instanceId as string;
    expect(materialize(d2, id)!.fills).toEqual([{ color: '#00f' }]);
    const d3 = setInstanceVariant(d2, id, v.variantId as string);
    expect(materialize(d3, id)!.fills).toEqual([{ color: '#0ff' }]);
    const d4 = setInstanceOverride(d3, id, '', { fills: [{ color: '#111' }] });
    expect(materialize(d4, id)!.fills).toEqual([{ color: '#111' }]);
    expect(setInstanceVariant(d4, id, 'bogus')).toBe(d4);
  });

  it('applies boolean, text and instance-swap properties', () => {
    const { doc, cid } = setup();
    let d = addProperty(doc, cid, { name: 'showLabel', type: 'boolean', default: true, targetPath: '0' });
    d = addProperty(d, cid, { name: 'label', type: 'text', default: 'Default text', targetPath: '0' });
    // A second component to swap in.
    d = addNode(d, createNode('i1', 'rect', { width: 5, height: 5 }));
    const icon = convertToComponent(d, ['i1'], 'Icon');
    d = addProperty(icon.doc, cid, { name: 'icon', type: 'instance-swap', default: '', targetPath: '0' });
    const { doc: d1, instanceId } = createInstance(d, cid);
    const id = instanceId as string;
    expect(materialize(d1, id)!.children[0]).toMatchObject({ visible: true, text: { content: 'Default text' } });

    let d2 = setInstanceProperty(d1, id, 'showLabel', false);
    d2 = setInstanceProperty(d2, id, 'label', 'Go');
    expect(materialize(d2, id)!.children[0]).toMatchObject({ visible: false, text: { content: 'Go' } });
    expect(setInstanceProperty(d2, id, 'label', true)).toBe(d2); // wrong type rejected

    const d3 = setInstanceProperty(d2, id, 'icon', icon.componentId as string);
    const swapped = materialize(d3, id)!.children[0];
    expect(swapped.type).toBe('instance');
    expect(swapped.instance?.componentId).toBe(icon.componentId);
  });

  it('detaches an instance into ordinary nodes', () => {
    const { doc, cid } = setup();
    const { doc: d1, instanceId } = createInstance(doc, cid, 5, 6);
    const id = instanceId as string;
    const d2 = detachInstance(setInstanceOverride(d1, id, '0', { text: { content: 'Hi' } }), id);
    const n = d2.nodes[id];
    expect(n.instance).toBeUndefined();
    expect(n.type).toBe('frame');
    expect([n.x, n.y]).toEqual([5, 6]);
    expect(d2.nodes[n.children[0]].text?.content).toBe('Hi');
    expect(d2.nodes[n.children[0]].parent).toBe(id);
    expect(d2.rootOrder).toContain(id);
  });

  it('warns with the instance count before deleting, and can detach', () => {
    const { doc, cid } = setup();
    let d = createInstance(doc, cid).doc;
    d = createInstance(d, cid).doc;
    const warn = deleteComponent(d, cid);
    expect(warn).toMatchObject({ deleted: false, instanceCount: 2 });
    expect(warn.doc).toBe(d);
    const done = deleteComponent(d, cid, { detach: true });
    expect(done.deleted).toBe(true);
    expect(done.doc.components[cid]).toBeUndefined();
    expect(done.doc.nodes.n1).toBeUndefined();
    expect(Object.values(done.doc.nodes).some((n) => n.instance)).toBe(false);
    expect(Object.values(done.doc.nodes).filter((n) => n.type === 'frame')).toHaveLength(2);
  });

  it('serializes and round-trips components and instances', () => {
    const { doc, cid } = setup();
    let d = addProperty(doc, cid, { name: 'label', type: 'text', default: 'x', targetPath: '0' });
    const v = addVariant(d, cid, 'Error');
    d = setVariantOverride(v.doc, cid, v.variantId as string, '', { fills: [{ color: '#f00' }] });
    d = createInstance(d, cid).doc;
    const inst = Object.values(d.nodes).find((n) => n.instance)!;
    d = setInstanceProperty(setInstanceOverride(d, inst.id, '0', { width: 7 }), inst.id, 'label', 'y');
    const text = serialize(d);
    const back = parse(text);
    expect(back.ok).toBe(true);
    if (back.ok) {
      expect(back.value).toEqual({ ...d, selection: [] });
      expect(serialize(back.value)).toBe(text);
    }
  });
});
