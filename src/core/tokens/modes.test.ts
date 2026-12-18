import { describe, expect, it } from 'vitest';
import {
  clearOverride,
  createMode,
  deleteMode,
  renameMode,
  setActiveMode,
  setOverride,
  type ModeError,
} from './modes';
import { resolve } from './resolve';
import type { TokenSet } from './types';

const base = (): TokenSet => ({
  tokens: {
    bg: { $type: 'color', $value: '#ffffff' },
    fg: { $type: 'color', $value: '#000000' },
  },
  modes: [{ id: 'light', name: 'Light' }],
  activeMode: 'light',
  overrides: { light: {} },
});

function must<T>(r: { ok: true; value: T } | { ok: false; error: ModeError }): T {
  if (!r.ok) throw new Error(JSON.stringify(r.error));
  return r.value;
}

describe('theme modes', () => {
  it('creates many modes, rejects duplicates, and does not mutate the input', () => {
    const s0 = base();
    let s = s0;
    for (let i = 0; i < 25; i++) s = must(createMode(s, `m${i}`, `Mode ${i}`));
    expect(s.modes).toHaveLength(26);
    expect(s0.modes).toHaveLength(1);
    expect(createMode(s, 'm3', 'Dup')).toEqual({ ok: false, error: { kind: 'duplicate-mode', mode: 'm3' } });
  });

  it('renames a mode without losing its overrides', () => {
    let s = must(createMode(base(), 'dark', 'Dark'));
    s = must(setOverride(s, 'dark', 'bg', '#111111'));
    s = must(renameMode(s, 'dark', 'Night'));
    expect(s.modes.find((m) => m.id === 'dark')?.name).toBe('Night');
    expect(resolve(s, 'bg', 'dark')).toEqual({ ok: true, value: { type: 'color', value: '#111111' } });
    expect(renameMode(s, 'nope', 'x').ok).toBe(false);
  });

  it('deletes a mode with its overrides and moves the active mode', () => {
    let s = must(createMode(base(), 'dark', 'Dark'));
    s = must(setOverride(s, 'dark', 'bg', '#111111'));
    s = must(setActiveMode(s, 'dark'));
    s = must(deleteMode(s, 'dark'));
    expect(s.modes.map((m) => m.id)).toEqual(['light']);
    expect(s.overrides.dark).toBeUndefined();
    expect(s.activeMode).toBe('light');
    expect(deleteMode(s, 'dark').ok).toBe(false);
  });

  it('resolves override first, then falls back to the default value', () => {
    let s = must(createMode(base(), 'dark', 'Dark'));
    s = must(setOverride(s, 'dark', 'bg', '#111111'));
    expect(resolve(s, 'bg', 'dark')).toEqual({ ok: true, value: { type: 'color', value: '#111111' } });
    expect(resolve(s, 'fg', 'dark')).toEqual({ ok: true, value: { type: 'color', value: '#000000' } });
    expect(resolve(s, 'bg', 'light')).toEqual({ ok: true, value: { type: 'color', value: '#ffffff' } });
    s = must(clearOverride(s, 'dark', 'bg'));
    expect(resolve(s, 'bg', 'dark')).toEqual({ ok: true, value: { type: 'color', value: '#ffffff' } });
  });

  it('switches the active mode and rejects unknown modes', () => {
    const s = must(createMode(base(), 'dark', 'Dark'));
    expect(must(setActiveMode(s, 'dark')).activeMode).toBe('dark');
    expect(setActiveMode(s, 'nope')).toEqual({ ok: false, error: { kind: 'unknown-mode', mode: 'nope' } });
    expect(setOverride(s, 'nope', 'bg', '#000000').ok).toBe(false);
  });
});
