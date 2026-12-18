import { describe, expect, it } from 'vitest';
import { resolve } from './resolve';
import type { TokenSet } from './types';

const px = (value: number) => ({ value, unit: 'px' as const });

const base = (): TokenSet => ({
  tokens: {
    color: {
      brand: { $type: 'color', $value: '#ff0000' },
      primary: { $type: 'color', $value: '{color.brand}' },
    },
    space: { md: { $type: 'dimension', $value: px(16) } },
    flag: { $type: 'boolean', $value: true },
    shadow: {
      card: {
        $type: 'shadow',
        $value: { color: '#000000', offsetX: px(0), offsetY: px(2), blur: px(4), spread: px(0) },
      },
    },
  },
  modes: [
    { id: 'light', name: 'Light' },
    { id: 'dark', name: 'Dark' },
  ],
  activeMode: 'light',
  overrides: { dark: { 'color.brand': '#0000ff' } },
});

describe('token resolve', () => {
  it('resolves primitive and composite values directly', () => {
    expect(resolve(base(), 'space.md', 'light')).toEqual({
      ok: true,
      value: { type: 'dimension', value: px(16) },
    });
    expect(resolve(base(), 'flag', 'light')).toEqual({ ok: true, value: { type: 'boolean', value: true } });
    const s = resolve(base(), 'shadow.card', 'light');
    expect(s.ok && s.value.type).toBe('shadow');
  });

  it('follows alias chains to the terminal value', () => {
    expect(resolve(base(), 'color.primary', 'light')).toEqual({
      ok: true,
      value: { type: 'color', value: '#ff0000' },
    });
  });

  it('applies mode override, including through aliases, and falls back to default', () => {
    expect(resolve(base(), 'color.primary', 'dark')).toEqual({
      ok: true,
      value: { type: 'color', value: '#0000ff' },
    });
    expect(resolve(base(), 'space.md', 'dark').ok).toBe(true);
  });

  it('reports a missing alias target naming the token', () => {
    const set = base();
    set.tokens.color = { ...(set.tokens.color as object), bad: { $type: 'color', $value: '{nope.x}' } };
    expect(resolve(set, 'color.bad', 'light')).toEqual({
      ok: false,
      error: { kind: 'missing', path: 'color.bad', target: 'nope.x' },
    });
  });

  it('reports a missing token path', () => {
    const r = resolve(base(), 'does.not.exist', 'light');
    expect(r.ok).toBe(false);
  });

  it('reports cycles and returns no value', () => {
    const set = base();
    set.tokens.a = { $type: 'number', $value: '{b}' };
    set.tokens.b = { $type: 'number', $value: '{a}' };
    const r = resolve(set, 'a', 'light');
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.error.kind).toBe('cycle');
      expect(r.error.path).toBeDefined();
    }
  });

  it('detects self-reference', () => {
    const set = base();
    set.tokens.self = { $type: 'number', $value: '{self}' };
    const r = resolve(set, 'self', 'light');
    expect(!r.ok && r.error.kind).toBe('cycle');
  });
});
