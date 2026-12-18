import { describe, expect, it } from 'vitest';
import {
  contrastRatio,
  effectiveBackground,
  nodeContrast,
  relativeLuminance,
  wcagResult,
} from './contrast';

const black = { r: 0, g: 0, b: 0 };
const white = { r: 255, g: 255, b: 255 };

describe('Contrast_Checker', () => {
  it('computes luminance extremes', () => {
    expect(relativeLuminance(black)).toBe(0);
    expect(relativeLuminance(white)).toBeCloseTo(1, 10);
  });

  it('black on white is 21:1, identical colors are 1:1, and it is symmetric', () => {
    expect(contrastRatio(black, white)).toBeCloseTo(21, 5);
    expect(contrastRatio(white, black)).toBeCloseTo(21, 5);
    expect(contrastRatio(white, white)).toBeCloseTo(1, 10);
  });

  it('#777 on white is about 4.48:1', () => {
    expect(contrastRatio({ r: 119, g: 119, b: 119 }, white)).toBeCloseTo(4.48, 2);
  });

  it('alpha-composites fg over bg', () => {
    // 50% black over white == #808080 (approx) on white
    const half = contrastRatio({ ...black, a: 0.5 }, white);
    const grey = contrastRatio({ r: 127.5, g: 127.5, b: 127.5 }, white);
    expect(half).toBeCloseTo(grey, 8);
    expect(contrastRatio({ ...black, a: 0 }, white)).toBeCloseTo(1, 10);
  });

  it('applies AA/AAA thresholds', () => {
    expect(wcagResult(4.5, false)).toEqual({ aa: true, aaa: false });
    expect(wcagResult(4.49, false)).toEqual({ aa: false, aaa: false });
    expect(wcagResult(7, false)).toEqual({ aa: true, aaa: true });
    expect(wcagResult(3, true)).toEqual({ aa: true, aaa: false });
    expect(wcagResult(4.5, true)).toEqual({ aa: true, aaa: true });
    expect(wcagResult(2.99, true)).toEqual({ aa: false, aaa: false });
  });

  it('finds effective background by walking ancestors', () => {
    const root = { fill: { r: 0, g: 0, b: 0 }, parent: null };
    const transparent = { fill: null, parent: root };
    const child = { parent: transparent };
    expect(effectiveBackground(child)).toEqual({ r: 0, g: 0, b: 0 });
  });

  it('composites translucent ancestor fills and defaults to white', () => {
    const root = { fill: white, parent: null };
    const overlay = { fill: { ...black, a: 0.5 }, parent: root };
    const child = { parent: overlay };
    const bg = effectiveBackground(child);
    expect(bg.r).toBeCloseTo(127.5, 5);
    expect(effectiveBackground({})).toEqual(white);
  });

  it('nodeContrast reports ratio and flags', () => {
    const parent = { fill: white, parent: null };
    const res = nodeContrast({ parent }, black, false);
    expect(res.ratio).toBeCloseTo(21, 5);
    expect(res.aa && res.aaa).toBe(true);
  });
});
