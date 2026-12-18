import { describe, expect, it } from 'vitest';
import { addProperty, addVariant, convertToComponent, createInstance } from '../../core/components';
import { addNode, createDoc, createNode, type Doc } from '../../core/document';
import {
  canConvert,
  confirmDeleteWithDetach,
  convertSelection,
  coercePropertyValue,
  deleteWarning,
  editProperty,
  propertyRows,
  requestDelete,
  selectVariant,
  variantOptions,
} from './state';

function setup() {
  let d: Doc = createDoc();
  d = { ...d, nextId: 10 };
  d = addNode(d, createNode('n1', 'frame', { width: 100, height: 40 }));
  d = addNode(d, createNode('n2', 'text', { width: 80, height: 20, text: { content: 'Click' } }), 'n1');
  const c = convertToComponent(d, ['n1'], 'Button');
  const cid = c.componentId as string;
  d = addVariant(c.doc, cid, 'Hover').doc;
  d = addProperty(d, cid, { name: 'Label', type: 'text', default: 'Click', targetPath: '0' });
  d = addProperty(d, cid, { name: 'Shown', type: 'boolean', default: true, targetPath: '0' });
  const i = createInstance(d, cid, 200, 0);
  return { doc: i.doc, cid, iid: i.instanceId as string };
}

describe('components panel state', () => {
  it('lists variants with the Instance variant selected and switches it', () => {
    const { doc, iid } = setup();
    const opts = variantOptions(doc, iid)!;
    expect(opts.map((o) => o.name)).toEqual(['Default', 'Hover']);
    expect(opts.filter((o) => o.selected).map((o) => o.name)).toEqual(['Default']);
    const hover = opts.find((o) => o.name === 'Hover')!;
    const next = selectVariant(doc, iid, hover.id);
    expect(variantOptions(next, iid)!.find((o) => o.selected)!.name).toBe('Hover');
  });

  it('returns null options for a non-instance node', () => {
    const { doc } = setup();
    expect(variantOptions(doc, 'n1')).toBeNull();
    expect(propertyRows(doc, 'n1')).toBeNull();
  });

  it('builds property rows with defaults and edits values by type', () => {
    const { doc, iid } = setup();
    expect(propertyRows(doc, iid)!.map((r) => [r.name, r.value])).toEqual([
      ['Label', 'Click'],
      ['Shown', true],
    ]);
    let d = editProperty(doc, iid, 'Label', 'text', 'Go');
    d = editProperty(d, iid, 'Shown', 'boolean', 'false');
    expect(propertyRows(d, iid)!.map((r) => r.value)).toEqual(['Go', false]);
  });

  it('coerces raw values', () => {
    expect(coercePropertyValue('boolean', 'true')).toBe(true);
    expect(coercePropertyValue('boolean', false)).toBe(false);
    expect(coercePropertyValue('text', 'x')).toBe('x');
  });

  it('offers other components as instance-swap choices', () => {
    const { doc, cid, iid } = setup();
    let d = addNode(doc, createNode('n50', 'frame', { width: 10, height: 10 }));
    const other = convertToComponent(d, ['n50'], 'Icon');
    d = addProperty(other.doc, cid, { name: 'Icon', type: 'instance-swap', default: '', targetPath: '0' });
    const row = propertyRows(d, iid)!.find((r) => r.name === 'Icon')!;
    expect(row.choices).toEqual([{ id: other.componentId, name: 'Icon' }]);
    const swapped = editProperty(d, iid, 'Icon', 'instance-swap', other.componentId as string);
    expect(propertyRows(swapped, iid)!.find((r) => r.name === 'Icon')!.value).toBe(other.componentId);
  });

  it('converts the selection to a component', () => {
    let d: Doc = createDoc();
    d = addNode(d, createNode('a', 'frame', { width: 10, height: 10 }));
    expect(canConvert(d)).toBe(false);
    d = { ...d, selection: ['a'] };
    expect(canConvert(d)).toBe(true);
    const r = convertSelection(d, '  ');
    expect(r.componentId).not.toBeNull();
    expect(r.doc.components[r.componentId as string].name).toBe('Component');
  });

  it('warns with the instance count and detaches on confirmation', () => {
    const { doc, cid, iid } = setup();
    const req = requestDelete(doc, cid);
    expect(req.status).toBe('needs-confirmation');
    if (req.status !== 'needs-confirmation') return;
    expect(req.instanceCount).toBe(1);
    expect(req.warning).toContain('1 instance.');
    expect(req.doc).toBe(doc);
    const after = confirmDeleteWithDetach(doc, cid);
    expect(after.components[cid]).toBeUndefined();
    expect(after.nodes[iid]).toBeDefined();
    expect(after.nodes[iid].instance).toBeUndefined();
  });

  it('deletes directly when there are no instances; reports unknown ids', () => {
    const { doc, cid, iid } = setup();
    const detached = confirmDeleteWithDetach(doc, cid);
    expect(requestDelete(detached, cid).status).toBe('not-found');
    const c2 = convertToComponent(detached, ['n50x'].filter((id) => detached.nodes[id]), 'X');
    expect(c2.componentId).toBeNull();
    expect(iid).toBeTruthy();
    expect(deleteWarning('B', 3)).toContain('3 instances');
  });
});
