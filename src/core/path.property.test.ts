import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { pathToSvgD, svgDToPath, type Anchor, type PathData } from './path';

const TOL = 1e-9;
const coord = fc.double({ min: -1000, max: 1000, noNaN: true, noDefaultInfinity: true });

// Handle offset from its anchor, never zero-length.
const handleOffset = fc
  .tuple(coord, coord)
  .filter(([dx, dy]) => Math.hypot(dx, dy) > 1e-3);

const anchor: fc.Arbitrary<Anchor> = fc
  .record({
    x: coord,
    y: coord,
    hIn: fc.option(handleOffset, { nil: undefined }),
    hOut: fc.option(handleOffset, { nil: undefined }),
  })
  .map(({ x, y, hIn, hOut }) => {
    const a: Anchor = { x, y };
    if (hIn) a.hIn = { x: x + hIn[0], y: y + hIn[1] };
    if (hOut) a.hOut = { x: x + hOut[0], y: y + hOut[1] };
    return a;
  });

const pathData: fc.Arbitrary<PathData> = fc
  .record({ anchors: fc.array(anchor, { minLength: 2, maxLength: 12 }), closed: fc.boolean() })
  .filter(({ anchors }) =>
    // anchors must be distinct so a closing segment is not mistaken for a duplicate point
    anchors.every((a, i) => anchors.every((b, j) => i === j || a.x !== b.x || a.y !== b.y)),
  )
  .map(({ anchors, closed }) => {
    // In an open path, the first anchor's hIn and the last anchor's hOut have no
    // segment to live on and cannot be expressed in an SVG `d` string.
    if (!closed) {
      delete anchors[0].hIn;
      delete anchors[anchors.length - 1].hOut;
    }
    return { anchors, closed };
  });

const close = (a: number, b: number) => Math.abs(a - b) <= TOL;
const expectPt = (a?: { x: number; y: number }, b?: { x: number; y: number }) => {
  expect(a === undefined).toBe(b === undefined);
  if (a && b) {
    expect(close(a.x, b.x)).toBe(true);
    expect(close(a.y, b.y)).toBe(true);
  }
};

// Feature: stratum-studio-lite, Property 7: Path SVG round trip
// **Validates: Requirements 3.5**
describe('Feature: stratum-studio-lite, Property 7: Path SVG round trip', () => {
  it('svgDToPath(pathToSvgD(p)) equals p within 1e-9', () => {
    fc.assert(
      fc.property(pathData, (p) => {
        const q = svgDToPath(pathToSvgD(p));
        expect(q.closed).toBe(p.closed);
        expect(q.anchors.length).toBe(p.anchors.length);
        p.anchors.forEach((a, i) => {
          const b = q.anchors[i];
          expectPt(b, a);
          expectPt(b.hIn, a.hIn);
          expectPt(b.hOut, a.hOut);
        });
      }),
      { numRuns: 200 },
    );
  });
});
