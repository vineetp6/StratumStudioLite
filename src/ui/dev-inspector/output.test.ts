import { describe, expect, it } from 'vitest';
import { addNode, createDoc, createNode } from '../../core/document';
import { buildOutputs, pickTab, safeName } from './output';

function sample() {
  let d = createDoc();
  d = addNode(d, createNode('f', 'frame', { width: 200, height: 100 }), null);
  d = addNode(
    d,
    createNode('p', 'path', {
      width: 10,
      height: 10,
      path: { anchors: [{ x: 0, y: 0 }, { x: 10, y: 10 }], closed: false },
    }),
    'f',
  );
  return d;
}

describe('buildOutputs', () => {
  it('gives HTML, CSS and Tailwind for a frame, without SVG', () => {
    const d = sample();
    const out = buildOutputs(d.nodes['f'], d);
    expect(out.map((o) => o.tab)).toEqual(['html', 'css', 'tailwind']);
    expect(out[0].code).toContain('<div');
    expect(out[1].code).toContain('width');
  });

  it('adds an SVG tab for path nodes', () => {
    const d = sample();
    const out = buildOutputs(d.nodes['p'], d);
    const svg = out.find((o) => o.tab === 'svg');
    expect(svg?.code).toContain('<svg');
    expect(svg?.fileName).toBe('p.svg');
  });
});

describe('helpers', () => {
  it('sanitizes file names', () => {
    expect(safeName(createNode('a/b c', 'frame'))).toBe('a-b-c');
  });

  it('falls back to the first tab when the wanted one is missing', () => {
    const d = sample();
    const out = buildOutputs(d.nodes['f'], d);
    expect(pickTab(out, 'svg')?.tab).toBe('html');
    expect(pickTab(out, 'css')?.tab).toBe('css');
  });
});
