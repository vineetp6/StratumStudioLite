import { describe, expect, it } from 'vitest';
import {
  penFinish,
  penInitial,
  penPointerDown,
  penPointerMove,
  penPointerUp,
} from './pen';
import { pathOverlayData, pathToSvgD, svgDToPath, type PathData } from '../core/path';

const click = (s: ReturnType<typeof penInitial>, x: number, y: number) =>
  penPointerUp(penPointerDown(s, { x, y }));

describe('Pen_Tool', () => {
  it('click adds a corner anchor', () => {
    const s = click(penInitial(), 10, 20);
    expect(s.anchors).toEqual([{ x: 10, y: 20 }]);
    expect(s.phase).toBe('placing');
  });

  it('press and drag adds a curve anchor with symmetric handles', () => {
    let s = penPointerDown(penInitial(), { x: 10, y: 10 });
    s = penPointerMove(s, { x: 15, y: 12 });
    s = penPointerUp(s);
    expect(s.anchors[0]).toEqual({
      x: 10,
      y: 10,
      hOut: { x: 15, y: 12 },
      hIn: { x: 5, y: 8 },
    });
  });

  it('clicking the first anchor closes the path', () => {
    let s = penInitial();
    s = click(s, 0, 0);
    s = click(s, 50, 0);
    s = click(s, 50, 50);
    s = click(s, 1, 1);
    expect(s.phase).toBe('closed');
    const { path } = penFinish(s);
    expect(path).toEqual({
      anchors: [
        { x: 0, y: 0 },
        { x: 50, y: 0 },
        { x: 50, y: 50 },
      ],
      closed: true,
    });
  });

  it('discards the path when finished with fewer than two anchors', () => {
    expect(penFinish(penInitial()).path).toBeNull();
    expect(penFinish(click(penInitial(), 1, 1)).path).toBeNull();
    expect(penFinish(click(click(penInitial(), 1, 1), 5, 5)).path).not.toBeNull();
  });
});

describe('SVG path conversion', () => {
  const near = (a: PathData, b: PathData) => {
    expect(a.closed).toBe(b.closed);
    expect(a.anchors.length).toBe(b.anchors.length);
    const keys = ['x', 'y'] as const;
    a.anchors.forEach((p, i) => {
      for (const k of keys) expect(p[k]).toBeCloseTo(b.anchors[i][k], 9);
      for (const h of ['hIn', 'hOut'] as const) {
        expect(!!p[h]).toBe(!!b.anchors[i][h]);
        if (p[h]) for (const k of keys) expect(p[h]![k]).toBeCloseTo(b.anchors[i][h]![k], 9);
      }
    });
  };

  it('emits M/L/C/Z', () => {
    const p: PathData = {
      anchors: [{ x: 0, y: 0 }, { x: 10, y: 0, hIn: { x: 8, y: 2 } }, { x: 10, y: 10 }],
      closed: true,
    };
    expect(pathToSvgD(p)).toBe('M 0 0 C 0 0 8 2 10 0 L 10 10 Z');
  });

  it('round-trips open, closed, and curved-closing paths', () => {
    const paths: PathData[] = [
      { anchors: [{ x: 0.1, y: -2.5 }, { x: 3e-7, y: 4 }], closed: false },
      {
        anchors: [
          { x: 0, y: 0, hOut: { x: 5, y: -5 }, hIn: { x: -5, y: 5 } },
          { x: 10, y: 0, hIn: { x: 8, y: 3 }, hOut: { x: 12, y: -3 } },
          { x: 10, y: 10 },
        ],
        closed: true,
      },
      {
        anchors: [{ x: 0, y: 0, hIn: { x: -1, y: 1 } }, { x: 4, y: 4, hOut: { x: 5, y: 6 } }],
        closed: true,
      },
    ];
    for (const p of paths) near(svgDToPath(pathToSvgD(p)), p);
  });

  it('builds overlay data for anchors and handles', () => {
    const o = pathOverlayData({
      anchors: [{ x: 0, y: 0, hOut: { x: 1, y: 1 } }, { x: 5, y: 5 }],
      closed: false,
    });
    expect(o.anchors).toEqual([
      { x: 0, y: 0, first: true },
      { x: 5, y: 5, first: false },
    ]);
    expect(o.handles).toEqual([{ anchor: { x: 0, y: 0 }, handle: { x: 1, y: 1 }, kind: 'out' }]);
  });
});
