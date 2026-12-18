import { describe, expect, it } from 'vitest';
import { addNode, createDoc, createNode } from '../../core/document';
import { buildPreviewDocument, clampPreviewWidth, PREVIEW_PRESETS } from './build';

const flex = {
  direction: 'row',
  wrap: true,
  gap: 8,
  padding: { top: 0, right: 0, bottom: 0, left: 0 },
  justify: 'start',
  align: 'start',
};

function sample() {
  let d = createDoc();
  d = addNode(d, createNode('f', 'frame', { width: 400, height: 300, layout: flex }));
  d = addNode(d, createNode('t', 'text', { text: { content: 'Hello' } }), 'f');
  return d;
}

describe('clampPreviewWidth', () => {
  it('raises widths below 320 to 320', () => {
    expect(clampPreviewWidth(0)).toBe(320);
    expect(clampPreviewWidth(-50)).toBe(320);
    expect(clampPreviewWidth(319)).toBe(320);
  });
  it('leaves 320..1920 unchanged', () => {
    for (const w of [320, 321, ...PREVIEW_PRESETS, 1000, 1920]) expect(clampPreviewWidth(w)).toBe(w);
  });
  it('does not clamp above 1920', () => {
    expect(clampPreviewWidth(2560)).toBe(2560);
  });
});

describe('buildPreviewDocument', () => {
  it('produces a full document with real flex CSS, content and data-theme', () => {
    const html = buildPreviewDocument(sample(), 'f', 'dark');
    expect(html.startsWith('<!DOCTYPE html>')).toBe(true);
    expect(html).toContain('data-theme="dark"');
    expect(html).toContain('display: flex;');
    expect(html).toContain('flex-wrap: wrap;');
    expect(html).toContain('Hello');
    expect(html).toContain('.stratum-preview > .n-f');
  });
  it('reflects the active mode and includes theme CSS when tokens are given', () => {
    const tokens = {
      tokens: { color: { bg: { $type: 'color', $value: '#ffffff' } } },
      modes: [{ id: 'dark', name: 'Dark' }],
      activeMode: 'dark',
      overrides: { dark: { 'color.bg': { $type: 'color', $value: '#000000' } } },
    } as never;
    const html = buildPreviewDocument(sample(), 'f', 'dark', tokens);
    expect(html).toContain(':root');
    expect(html).toContain('--color-bg');
    expect(buildPreviewDocument(sample(), 'f', 'light', tokens)).toContain('data-theme="light"');
  });
  it('returns an empty document for an unknown frame', () => {
    const html = buildPreviewDocument(sample(), 'missing', 'light');
    expect(html).toContain('<body></body>');
  });
});
