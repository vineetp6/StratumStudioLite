import { describe, expect, it } from 'vitest';
import { addNode, createDoc, createNode } from '../document';
import { applyBindings, dirtyNodesForToken, resolveNodeProps } from './bindings';
import type { TokenSet } from './types';

const px = (value: number) => ({ value, unit: 'px' as const });

const set = (): TokenSet => ({
  tokens: {
    color: {
      brand: { $type: 'color', $value: '#ff0000' },
      primary: { $type: 'color', $value: '{color.brand}' },
      other: { $type: 'color', $value: '#00ff00' },
    },
    space: { md: { $type: 'dimension', $value: px(16) } },
  },
  modes: [
    { id: 'light', name: 'Light' },
    { id: 'dark', name: 'Dark' },
  ],
  activeMode: 'light',
  overrides: { dark: { 'color.brand': '#0000ff' } },
});

describe('resolveNodeProps', () => {
  it('applies resolved values to bound props only', () => {
    const n = createNode('a', 'rect', {
      width: 5,
      fills: [{ color: '#111111' }],
      bindings: { width: 'space.md', 'fills.0.color': 'color.primary' },
    });
    const out = resolveNodeProps(n, set());
    expect(out.width).toBe(16);
    expect(out.fills[0].color).toBe('#ff0000');
    expect(out.height).toBe(n.height);
    expect(n.width).toBe(5);
  });

  it('uses the requested mode and skips unresolved or invalid bindings', () => {
    const n = createNode('a', 'rect', {
      fills: [{ color: '#111111' }],
      bindings: { 'fills.0.color': 'color.primary', 'fills.3.color': 'color.brand', height: 'nope' },
    });
    const out = resolveNodeProps(n, set(), 'dark');
    expect(out.fills[0].color).toBe('#0000ff');
    expect(out.fills).toHaveLength(1);
    expect(out.height).toBe(0);
  });
});

describe('applyBindings', () => {
  it('updates bound nodes after a token change', () => {
    let doc = addNode(createDoc(), createNode('a', 'rect', { bindings: { width: 'space.md' } }));
    doc = addNode(doc, createNode('b', 'rect', { width: 7 }));
    const s = set();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (s.tokens.space as any).md.$value = px(32);
    const out = applyBindings(doc, s);
    expect(out.nodes.a.width).toBe(32);
    expect(out.nodes.b.width).toBe(7);
  });
});

describe('dirtyNodesForToken', () => {
  it('includes direct and alias-chain bound nodes only', () => {
    let doc = createDoc();
    doc = addNode(doc, createNode('direct', 'rect', { bindings: { 'fills.0.color': 'color.brand' } }));
    doc = addNode(doc, createNode('alias', 'rect', { bindings: { 'fills.0.color': 'color.primary' } }));
    doc = addNode(doc, createNode('unrelated', 'rect', { bindings: { 'fills.0.color': 'color.other' } }));
    doc = addNode(doc, createNode('plain', 'rect'));
    expect([...dirtyNodesForToken(doc, set(), 'color.brand')].sort()).toEqual(['alias', 'direct']);
    expect([...dirtyNodesForToken(doc, set(), 'color.primary')]).toEqual(['alias']);
  });
});
