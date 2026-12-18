import { describe, expect, it } from 'vitest';
import { addNode, createDoc, createNode, select } from './document';
import { FORMAT_VERSION, parse, parseProject, serialize } from './serializer';

function sample() {
  let d = createDoc();
  d = addNode(d, createNode('n1', 'frame', { width: 200, height: 100, fills: [{ color: '#fff' }] }));
  d = addNode(d, createNode('n2', 'rect', { x: 5, y: 6, width: 10, height: 10 }), 'n1');
  return { ...d, nextId: 3 };
}

describe('serializer', () => {
  it('writes sorted keys, 2-space indent, trailing newline, formatVersion', () => {
    const text = serialize(sample(), { name: 'Demo' });
    expect(text.endsWith('}\n')).toBe(true);
    expect(text).toContain('\n  "assets": [],\n  "doc": {');
    const json = JSON.parse(text);
    expect(json.formatVersion).toBe(FORMAT_VERSION);
    expect(Object.keys(json)).toEqual(['assets', 'doc', 'formatVersion', 'name']);
    expect(Object.keys(json.doc.nodes.n1)).toEqual([...Object.keys(json.doc.nodes.n1)].sort());
  });

  it('is byte-identical regardless of key insertion order', () => {
    const a = sample();
    const n = a.nodes.n1;
    const reordered = { ...a, nodes: { n2: a.nodes.n2, n1: Object.fromEntries(Object.entries(n).reverse()) as typeof n } };
    expect(serialize(reordered)).toBe(serialize(a));
  });

  it('normalizes -0 to 0', () => {
    const d = sample();
    d.nodes.n1 = { ...d.nodes.n1, x: -0 };
    expect(serialize(d)).not.toContain('-0');
  });

  it('excludes selection and round-trips the rest', () => {
    const d = select(sample(), ['n1']);
    const text = serialize(d);
    expect(text).not.toContain('selection');
    const r = parse(text);
    expect(r.ok && r.value).toEqual({ ...d, selection: [] });
  });

  it('reports invalid JSON', () => {
    const r = parse('{nope');
    expect(!r.ok && r.error.kind).toBe('invalidJson');
  });

  it('reports a JSON pointer for schema failures', () => {
    const json = JSON.parse(serialize(sample()));
    json.doc.nodes.n2.width = 'wide';
    const r = parse(JSON.stringify(json));
    expect(!r.ok && r.error.pointer).toBe('/doc/nodes/n2/width');
  });

  it('refuses newer format versions and names the supported one', () => {
    const json = JSON.parse(serialize(sample()));
    json.formatVersion = FORMAT_VERSION + 1;
    const r = parse(JSON.stringify(json));
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.kind).toBe('unsupportedVersion');
      expect(r.error.message).toContain(`version ${FORMAT_VERSION}`);
    }
  });

  it('keeps relative WebP/SVG asset references and rejects non-relative ones', () => {
    const assets = [
      { path: 'assets/logo.svg', kind: 'svg' as const },
      { path: 'assets/hero.webp', kind: 'webp' as const },
    ];
    const r = parseProject(serialize(sample(), { assets }));
    expect(r.ok && r.value.assets).toEqual(assets);

    const json = JSON.parse(serialize(sample(), { assets }));
    json.assets[0].path = '/abs/logo.svg';
    const bad = parse(JSON.stringify(json));
    expect(!bad.ok && bad.error.pointer).toBe('/assets/0/path');
  });
});

import { createDoc as _cd, setScratchpad as _ss } from './document';
import { parse as _p, serialize as _s } from './serializer';
describe('scratchpad flag', () => {
  it('round-trips and defaults to false when absent', () => {
    const r = _p(_s(_ss(_cd(), true)));
    expect(r.ok && r.value.scratchpad).toBe(true);
    const old = JSON.parse(_s(_cd()));
    delete old.doc.scratchpad;
    const r2 = _p(JSON.stringify(old));
    expect(r2.ok && r2.value.scratchpad).toBe(false);
  });
});
