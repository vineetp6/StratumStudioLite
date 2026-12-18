import { describe, expect, it } from 'vitest';
import { addNode, createDoc, createNode, type Doc } from '../document';
import type { TokenSet } from '../tokens/types';
import { toCss, toHtml, toSvg, toTailwind, toThemeCss, tokenVarName } from './index';

const flex = {
  direction: 'column',
  wrap: false,
  gap: 8,
  padding: { top: 4, right: 4, bottom: 4, left: 4 },
  justify: 'space-between',
  align: 'center',
};

function sample(): Doc {
  let d = createDoc();
  d = addNode(
    d,
    createNode('f', 'frame', { width: 200, height: 100, x: 10, y: 20, layout: flex, bindings: { 'layout.gap': 'space.md' } }),
  );
  d = addNode(
    d,
    createNode('t', 'text', {
      text: { content: 'Hi <b>', fontSize: 14 },
      fills: [{ color: '#112233' }],
      bindings: { 'fills.0.color': 'color.brand.primary' },
      a11y: { role: 'button' },
    }),
    'f',
  );
  return d;
}

describe('codegen', () => {
  it('maps token paths to custom properties', () => {
    expect(tokenVarName('color.brand.primary')).toBe('--color-brand-primary');
  });

  it('emits flex CSS with bound values as var()', () => {
    const d = sample();
    const css = toCss(d.nodes.f, { doc: d });
    expect(css).toContain('display: flex;');
    expect(css).toContain('flex-direction: column;');
    expect(css).toContain('gap: var(--space-md);');
    expect(css).toContain('justify-content: space-between;');
    expect(css).toContain('position: absolute;');
    expect(css).toContain('color: var(--color-brand-primary);');
    expect(css).not.toContain('#112233');
  });

  it('emits grid CSS', () => {
    let d = createDoc();
    d = addNode(
      d,
      createNode('g', 'frame', {
        width: 10,
        height: 10,
        layout: {
          columns: [{ kind: 'px', v: 100 }, { kind: 'fr', v: 1 }, { kind: 'minmax', min: 10, max: 'fr:2' }],
          rows: [{ kind: 'px', v: 50 }],
          gap: { row: 2, column: 3 },
          padding: { top: 0, right: 0, bottom: 0, left: 0 },
        },
      }),
    );
    const css = toCss(d.nodes.g, { doc: d });
    expect(css).toContain('grid-template-columns: 100px 1fr minmax(10px, 2fr);');
    expect(css).toContain('column-gap: 3px;');
    expect(css).toContain('row-gap: 2px;');
  });

  it('emits html with escaping and aria', () => {
    const d = sample();
    const html = toHtml(d.nodes.f, { doc: d });
    expect(html).toContain('<button class="n-t" type="button">Hi &lt;b&gt;</button>');
  });

  it('emits tailwind utilities with arbitrary values', () => {
    const d = sample();
    const tw = toTailwind(d.nodes.f, { doc: d });
    expect(tw).toContain('flex');
    expect(tw).toContain('flex-col');
    expect(tw).toContain('gap-[var(--space-md)]');
    expect(tw).toContain('justify-between');
    expect(tw).toContain('left-[10px]');
  });

  it('emits :root and [data-theme] blocks', () => {
    const set: TokenSet = {
      tokens: {
        color: {
          bg: { $type: 'color', $value: '#ffffff' },
          fg: { $type: 'color', $value: '{color.bg}' },
        },
        space: { md: { $type: 'dimension', $value: { value: 8, unit: 'px' } } },
      },
      modes: [{ id: 'dark', name: 'Dark' }],
      activeMode: 'dark',
      overrides: { dark: { 'color.bg': '#000000' } },
    };
    const css = toThemeCss(set);
    expect(css).toContain(':root {\n  --color-bg: #ffffff;\n  --color-fg: #ffffff;\n  --space-md: 8px;\n}');
    expect(css).toContain('[data-theme="dark"] {\n  --color-bg: #000000;\n  --color-fg: #000000;\n}');
  });

  it('emits svg for paths', () => {
    const svg = toSvg({
      anchors: [
        { x: 0, y: 0 },
        { x: 10, y: 5 },
      ],
      closed: false,
    });
    expect(svg).toContain('d="M 0 0 L 10 5"');
    expect(svg).toContain('viewBox="0 0 10 5"');
  });
});
