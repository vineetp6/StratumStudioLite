import { describe, expect, it } from 'vitest';
import { exportDtcg, importDtcg } from './dtcg';
import type { TokenSet } from './types';

const sample = (): TokenSet => ({
  tokens: {
    z: { $type: 'number', $value: 2 },
    color: {
      brand: { $type: 'color', $value: '#112233', $description: 'Brand' },
      alias: { $type: 'color', $value: '{color.brand}' },
    },
    space: { sm: { $type: 'dimension', $value: { value: 4, unit: 'px' } } },
  },
  modes: [
    { id: 'light', name: 'Light' },
    { id: 'dark', name: 'Dark' },
  ],
  activeMode: 'dark',
  overrides: { light: {}, dark: { 'color.brand': '#ffffff' } },
});

describe('DTCG export/import', () => {
  it('exports with sorted keys', () => {
    const json = JSON.parse(exportDtcg(sample()));
    expect(Object.keys(json)).toEqual(['$extensions', 'color', 'space', 'z']);
    expect(Object.keys(json.color)).toEqual(['alias', 'brand']);
    expect(Object.keys(json.color.brand)).toEqual(['$description', '$type', '$value']);
  });

  it('round-trips tokens, modes and overrides with no errors', () => {
    const set = sample();
    const { set: back, errors } = importDtcg(exportDtcg(set));
    expect(errors).toEqual([]);
    expect(back).toEqual(set);
  });

  it('reports malformed entries by path and imports the rest', () => {
    const text = JSON.stringify({
      ok: { $type: 'color', $value: '#000000' },
      grp: {
        bad: { $type: 'color', $value: 'red' },
        weird: { $type: 'sound', $value: 1 },
        fine: { $type: 'boolean', $value: true },
      },
      notObj: 5,
    });
    const { set, errors } = importDtcg(text);
    expect(errors.map((e) => e.path).sort()).toEqual(['grp.bad', 'grp.weird', 'notObj']);
    expect(set.tokens).toEqual({
      ok: { $type: 'color', $value: '#000000' },
      grp: { fine: { $type: 'boolean', $value: true } },
    });
  });

  it('reports invalid JSON without throwing', () => {
    const { set, errors } = importDtcg('{nope');
    expect(errors).toHaveLength(1);
    expect(set.tokens).toEqual({});
  });
});
