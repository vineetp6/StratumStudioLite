import { describe, expect, it } from 'vitest';
import { buildFlexOverlay, buildGridOverlay } from './spacing-overlay';
import type { FlexFrame, LayoutChild } from '../core/layout/flex';
import type { GridFrame } from '../core/layout/grid';

const flex = (over: Partial<FlexFrame['layout']> = {}): FlexFrame => ({
  width: 200,
  height: 100,
  layout: {
    direction: 'row',
    wrap: false,
    gap: 10,
    padding: { top: 5, right: 6, bottom: 7, left: 8 },
    justify: 'start',
    align: 'start',
    ...over,
  },
});
const kids: LayoutChild[] = [
  { id: 'a', width: 40, height: 20 },
  { id: 'b', width: 40, height: 30 },
];

describe('buildFlexOverlay', () => {
  it('emits padding bands for each non-zero side', () => {
    const { rects } = buildFlexOverlay(flex(), kids);
    const pad = rects.filter((r) => r.kind === 'padding');
    expect(pad).toHaveLength(4);
    expect(pad.find((r) => r.side === 'top')).toMatchObject({ x: 0, y: 0, width: 200, height: 5 });
    expect(pad.find((r) => r.side === 'left')).toMatchObject({ x: 0, y: 5, width: 8, height: 88 });
    expect(pad.find((r) => r.side === 'right')).toMatchObject({ x: 194, width: 6 });
  });

  it('places a row gap band between adjacent children', () => {
    const gaps = buildFlexOverlay(flex(), kids).rects.filter((r) => r.kind === 'gap');
    expect(gaps).toEqual([{ kind: 'gap', x: 48, y: 5, width: 10, height: 30, value: 10 }]);
  });

  it('places a column gap band for column direction', () => {
    const gaps = buildFlexOverlay(flex({ direction: 'column' }), kids).rects.filter((r) => r.kind === 'gap');
    expect(gaps).toEqual([{ kind: 'gap', x: 8, y: 25, width: 40, height: 10, value: 10 }]);
  });

  it('omits zero padding and zero gap', () => {
    const f = flex({ gap: 0, padding: { top: 0, right: 0, bottom: 0, left: 0 } });
    expect(buildFlexOverlay(f, kids).rects).toEqual([]);
  });
});

describe('buildGridOverlay', () => {
  const grid: GridFrame = {
    width: 110,
    height: 60,
    layout: {
      columns: [{ kind: 'px', v: 50 }, { kind: 'fr', v: 1 }],
      rows: [{ kind: 'px', v: 20 }, { kind: 'px', v: 20 }],
      gap: { row: 10, column: 10 },
      padding: { top: 5, right: 0, bottom: 5, left: 0 },
    },
  };

  it('emits gap bands between tracks', () => {
    const gaps = buildGridOverlay(grid).rects.filter((r) => r.kind === 'gap');
    expect(gaps).toEqual([
      { kind: 'gap', x: 50, y: 5, width: 10, height: 50, value: 10 },
      { kind: 'gap', x: 0, y: 25, width: 110, height: 10, value: 10 },
    ]);
  });

  it('emits track boundary lines', () => {
    const { lines } = buildGridOverlay(grid);
    const xs = lines.filter((l) => l.orientation === 'vertical').map((l) => l.position);
    expect(xs).toEqual([0, 50, 60, 110]);
    const ys = lines.filter((l) => l.orientation === 'horizontal').map((l) => l.position);
    expect(ys).toEqual([5, 25, 35, 55]);
  });
});
