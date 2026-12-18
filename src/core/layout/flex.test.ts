import { describe, expect, it } from 'vitest';
import { solve, type FlexConfig, type LayoutChild, type Sizing } from './flex';

const cfg = (o: Partial<FlexConfig> = {}): FlexConfig => ({
  direction: 'row',
  wrap: false,
  gap: 0,
  padding: { top: 0, right: 0, bottom: 0, left: 0 },
  justify: 'start',
  align: 'start',
  ...o,
});
const fx = (value: number): Sizing => ({ mode: 'fixed', value });
const kid = (id: string, w: number, h: number, sizing?: LayoutChild['sizing']): LayoutChild => ({
  id,
  width: w,
  height: h,
  sizing,
});
const fixedKid = (id: string, w: number, h: number): LayoutChild =>
  kid(id, w, h, { w: fx(w), h: fx(h) });

describe('solve (flex)', () => {
  it('places row children with gap and padding', () => {
    const p = solve(
      { width: 300, height: 100, layout: cfg({ gap: 10, padding: { top: 5, right: 5, bottom: 5, left: 20 } }) },
      [fixedKid('a', 50, 20), fixedKid('b', 60, 30)],
    );
    expect(p).toEqual([
      { id: 'a', x: 20, y: 5, width: 50, height: 20 },
      { id: 'b', x: 80, y: 5, width: 60, height: 30 },
    ]);
  });

  it('lays out columns', () => {
    const p = solve({ width: 100, height: 300, layout: cfg({ direction: 'column', gap: 4 }) }, [
      fixedKid('a', 50, 20),
      fixedKid('b', 50, 30),
    ]);
    expect(p.map((q) => [q.x, q.y])).toEqual([
      [0, 0],
      [0, 24],
    ]);
  });

  it('applies justify modes', () => {
    const kids = [fixedKid('a', 20, 10), fixedKid('b', 20, 10)];
    const xs = (j: FlexConfig['justify']): number[] =>
      solve({ width: 100, height: 10, layout: cfg({ justify: j }) }, kids).map((q) => q.x);
    expect(xs('start')).toEqual([0, 20]);
    expect(xs('center')).toEqual([30, 50]);
    expect(xs('end')).toEqual([60, 80]);
    expect(xs('space-between')).toEqual([0, 80]);
    expect(xs('space-around')).toEqual([15, 65]);
    expect(xs('space-evenly')).toEqual([20, 60]);
  });

  it('applies align modes including stretch', () => {
    const kids = [fixedKid('a', 20, 10), kid('b', 20, 10)];
    const ys = (a: FlexConfig['align']): number[][] =>
      solve({ width: 100, height: 50, layout: cfg({ align: a }) }, kids).map((q) => [q.y, q.height]);
    expect(ys('start')).toEqual([[0, 10], [0, 10]]);
    expect(ys('center')).toEqual([[20, 10], [20, 10]]);
    expect(ys('end')).toEqual([[40, 10], [40, 10]]);
    // fixed child keeps its size; hug child stretches
    expect(ys('stretch')).toEqual([[0, 10], [0, 50]]);
  });

  it('shares free space among fill children and honors fixed siblings', () => {
    const p = solve({ width: 200, height: 40, layout: cfg({ gap: 10 }) }, [
      fixedKid('a', 50, 10),
      kid('b', 0, 10, { w: { mode: 'fill' }, h: fx(10) }),
      kid('c', 0, 10, { w: { mode: 'fill' }, h: { mode: 'fill' } }),
    ]);
    expect(p[1]).toMatchObject({ x: 60, width: 65 });
    expect(p[2]).toMatchObject({ x: 135, width: 65, height: 40 });
  });

  it('shrinks overflowing children proportionally to base size (wrap off)', () => {
    const p = solve({ width: 100, height: 10, layout: cfg() }, [
      kid('a', 100, 10, { w: fx(100), h: fx(10) }),
      kid('b', 50, 10, { w: fx(50), h: fx(10) }),
    ]);
    expect(p[0].width).toBeCloseTo(66.6667, 3);
    expect(p[1].width).toBeCloseTo(33.3333, 3);
    expect(p[1].x).toBeCloseTo(66.6667, 3);
  });

  it('shrinks a hug child but not a fill child', () => {
    const p = solve({ width: 100, height: 10, layout: cfg() }, [
      kid('a', 150, 10),
      kid('b', 0, 10, { w: { mode: 'fill' }, h: fx(10) }),
    ]);
    expect(p[0].width).toBe(100);
    expect(p[1].width).toBe(0);
  });

  it('overflows when only zero-shrink room remains (children clamp at 0)', () => {
    const p = solve({ width: 10, height: 10, layout: cfg({ gap: 20 }) }, [
      fixedKid('a', 50, 10),
      fixedKid('b', 50, 10),
    ]);
    expect(p.map((q) => q.width)).toEqual([0, 0]);
    expect(p[1].x).toBe(20);
  });

  it('wraps into lines and stretches line cross size (align-content: normal)', () => {
    const p = solve({ width: 100, height: 100, layout: cfg({ wrap: true, gap: 10 }) }, [
      fixedKid('a', 60, 10),
      fixedKid('b', 60, 20),
      fixedKid('c', 30, 10),
    ]);
    // lines: [a], [b, c]; free cross = 100 - 30 - 10 = 60 -> +30 each
    expect(p[0]).toMatchObject({ x: 0, y: 0 });
    expect(p[1]).toMatchObject({ x: 0, y: 50 });
    expect(p[2]).toMatchObject({ x: 70, y: 50 });
  });

  it('returns no placements for no children', () => {
    expect(solve({ width: 10, height: 10, layout: cfg() }, [])).toEqual([]);
  });
});
