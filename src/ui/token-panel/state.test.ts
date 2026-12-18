import { describe, expect, it } from 'vitest';
import type { FileAdapter } from '../../adapters/file';
import { exportDtcg, getToken, resolve, setOverride, type TokenSet } from '../../core/tokens';
import { exportTokensFile, importTokensFile } from './io';
import {
  createGroup,
  createToken,
  deleteNode,
  formatValue,
  listTokens,
  moveNode,
  moveToGroup,
  parseValueInput,
  updateToken,
} from './state';

const base = (): TokenSet => ({
  tokens: {
    brand: { primary: { $type: 'color', $value: '#ff0000' } },
    accent: { $type: 'color', $value: '{brand.primary}' },
  },
  modes: [{ id: 'light', name: 'Light' }, { id: 'dark', name: 'Dark' }],
  activeMode: 'light',
  overrides: { light: {}, dark: { 'brand.primary': '#00ff00' } },
});

const must = <T, E>(r: { ok: true; value: T } | { ok: false; error: E }): T => {
  if (!r.ok) throw new Error(JSON.stringify(r.error));
  return r.value;
};

describe('token panel state', () => {
  it('creates tokens and groups, rejecting duplicates and bad names', () => {
    const s = must(createToken(base(), 'size.sm', { $type: 'number', $value: 1 }));
    expect(getToken(s.tokens, 'size.sm')?.$value).toBe(1);
    expect(createToken(s, 'size.sm', { $type: 'number', $value: 2 }).ok).toBe(false);
    expect(createToken(s, 'a..b', { $type: 'number', $value: 2 }).ok).toBe(false);
    expect(createToken(s, 'accent.x', { $type: 'number', $value: 2 }).ok).toBe(false);
    expect(createGroup(s, 'empty').ok).toBe(true);
  });

  it('updates a token value and clears an empty description', () => {
    const s = must(updateToken(base(), 'brand.primary', { $value: '#111111', $description: '' }));
    expect(getToken(s.tokens, 'brand.primary')).toEqual({ $type: 'color', $value: '#111111' });
    expect(updateToken(base(), 'nope', {}).ok).toBe(false);
  });

  it('rename rewrites aliases and override keys', () => {
    const s = must(moveNode(base(), 'brand.primary', 'brand.main'));
    expect(getToken(s.tokens, 'brand.primary')).toBeUndefined();
    expect(getToken(s.tokens, 'accent')?.$value).toBe('{brand.main}');
    expect(s.overrides.dark['brand.main']).toBe('#00ff00');
    expect(resolve(s, 'accent', 'dark')).toEqual({ ok: true, value: { type: 'color', value: '#00ff00' } });
  });

  it('renaming a group moves its contents; invalid moves are rejected', () => {
    const s = must(moveNode(base(), 'brand', 'colors'));
    expect(getToken(s.tokens, 'colors.primary')).toBeDefined();
    expect(getToken(s.tokens, 'accent')?.$value).toBe('{colors.primary}');
    expect(moveNode(base(), 'brand', 'brand.inner').ok).toBe(false);
    expect(moveNode(base(), 'brand.primary', 'accent').ok).toBe(false);
  });

  it('groups a token by moving it', () => {
    const s = must(moveToGroup(base(), 'accent', 'brand'));
    expect(getToken(s.tokens, 'brand.accent')).toBeDefined();
  });

  it('delete removes the node and its overrides', () => {
    const s = must(deleteNode(base(), 'brand'));
    expect(listTokens(s.tokens).map((r) => r.path)).toEqual(['accent']);
    expect(s.overrides.dark).toEqual({});
  });

  it('parses and formats values', () => {
    expect(parseValueInput('dimension', '1.5rem')).toEqual({ ok: true, value: { value: 1.5, unit: 'rem' } });
    expect(parseValueInput('color', 'red').ok).toBe(false);
    expect(parseValueInput('number', '').ok).toBe(false);
    expect(parseValueInput('boolean', 'true')).toEqual({ ok: true, value: true });
    expect(parseValueInput('color', '{brand.primary}').ok).toBe(true);
    expect(parseValueInput('border', '[1]').ok).toBe(false);
    expect(formatValue({ value: 16, unit: 'px' })).toBe('16px');
  });

  it('per-mode override editing via core/modes resolves in that mode', () => {
    const s = must(setOverride(base(), 'light', 'brand.primary', '#0000ff'));
    expect(resolve(s, 'brand.primary', 'light')).toEqual({ ok: true, value: { type: 'color', value: '#0000ff' } });
  });
});

describe('token panel io', () => {
  const adapter = (text: string | null, fail = false): FileAdapter & { saved?: string } => {
    const a: FileAdapter & { saved?: string } = {
      open: async () => {
        if (fail) throw new Error('boom');
        return text === null ? null : { name: 'tokens.json', text };
      },
      save: async (_k, _n, t) => {
        if (fail) throw new Error('disk full');
        a.saved = t;
      },
    };
    return a;
  };

  it('imports valid DTCG and reports errors without a set', async () => {
    const good = await importTokensFile(adapter(exportDtcg(base())));
    expect(good.ok && good.value?.tokens).toEqual(base().tokens);
    const bad = await importTokensFile(adapter('{"a":{"$type":"color","$value":"red"}}'));
    expect(bad.ok).toBe(false);
    expect(!bad.ok && bad.error[0]).toContain('a:');
    expect(await importTokensFile(adapter(null))).toEqual({ ok: true, value: null });
    const failed = await importTokensFile(adapter('', true));
    expect(!failed.ok && failed.error[0]).toContain('boom');
  });

  it('exports and surfaces write failures', async () => {
    const a = adapter('');
    expect((await exportTokensFile(a, base())).ok).toBe(true);
    expect(a.saved).toBe(exportDtcg(base()));
    const r = await exportTokensFile(adapter('', true), base());
    expect(!r.ok && r.error[0]).toContain('disk full');
  });
});
