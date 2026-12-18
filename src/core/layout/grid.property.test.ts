import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { resolveTracks, solve, type Track, type GridChild } from './grid';

// Feature: stratum-studio-lite, Property 16: Grid track resolution
// **Validates: Requirements 9.1, 9.2**

const EPS = 1e-6;
const num = (max: number) => fc.integer({ min: 0, max }).map((n) => n / 4);

const trackArb: fc.Arbitrary<Track> = fc.oneof(
  num(400).map((v): Track => ({ kind: 'px', v })),
  fc.integer({ min: 1, max: 40 }).map((v): Track => ({ kind: 'fr', v: v / 4 })),
  fc
    .tuple(num(200), num(200))
    .map(([a, b]): Track => ({ kind: 'minmax', min: Math.min(a, b), max: Math.max(a, b) })),
  fc
    .tuple(num(200), fc.integer({ min: 1, max: 40 }))
    .map(([min, f]): Track => ({ kind: 'minmax', min, max: `fr:${f / 4}` })),
);

const tracksArb = fc.array(trackArb, { minLength: 1, maxLength: 8 });

const minSize = (t: Track): number => (t.kind === 'px' ? t.v : t.kind === 'minmax' ? t.min : 0);
const hasFr = (t: Track): boolean =>
  t.kind === 'fr' || (t.kind === 'minmax' && typeof t.max === 'string');

describe('Property 16: Grid track resolution', () => {
  it('respects fixed sizes and minmax bounds; fr tracks fill available space', () => {
    fc.assert(
      fc.property(tracksArb, num(200), num(1000), (tracks, gap, extra) => {
        const required = tracks.reduce((s, t) => s + minSize(t), 0) + gap * (tracks.length - 1);
        const available = required + extra;
        const sizes = resolveTracks(tracks, available, gap);
        expect(sizes).toHaveLength(tracks.length);
        tracks.forEach((t, i) => {
          const s = sizes[i];
          if (t.kind === 'px') expect(s).toBeCloseTo(t.v, 6);
          if (t.kind === 'minmax') {
            expect(s).toBeGreaterThanOrEqual(t.min - EPS);
            if (typeof t.max === 'number') expect(s).toBeLessThanOrEqual(t.max + EPS);
          }
          if (t.kind === 'fr') expect(s).toBeGreaterThanOrEqual(-EPS);
        });
        if (tracks.some(hasFr)) {
          const total = sizes.reduce((a, b) => a + b, 0) + gap * (tracks.length - 1);
          expect(Math.abs(total - available)).toBeLessThan(1e-4);
        }
      }),
      { numRuns: 100 },
    );
  });

  it('places children within the grid cells', () => {
    fc.assert(
      fc.property(
        tracksArb,
        tracksArb,
        num(50),
        num(50),
        num(30),
        num(500),
        num(500),
        (columns, rows, cg, rg, pad, extraW, extraH) => {
          const reqW = columns.reduce((s, t) => s + minSize(t), 0) + cg * (columns.length - 1);
          const reqH = rows.reduce((s, t) => s + minSize(t), 0) + rg * (rows.length - 1);
          const width = reqW + extraW + 2 * pad;
          const height = reqH + extraH + 2 * pad;
          const children: GridChild[] = Array.from({ length: columns.length * rows.length }, (_, i) => ({
            id: `c${i}`,
          }));
          const placed = solve(
            {
              width,
              height,
              layout: {
                columns,
                rows,
                gap: { row: rg, column: cg },
                padding: { top: pad, right: pad, bottom: pad, left: pad },
              },
            },
            children,
          );
          expect(placed).toHaveLength(children.length);
          for (const p of placed) {
            expect(p.x).toBeGreaterThanOrEqual(pad - EPS);
            expect(p.y).toBeGreaterThanOrEqual(pad - EPS);
            expect(p.width).toBeGreaterThanOrEqual(-EPS);
            expect(p.height).toBeGreaterThanOrEqual(-EPS);
            expect(p.x + p.width).toBeLessThanOrEqual(width - pad + EPS);
            expect(p.y + p.height).toBeLessThanOrEqual(height - pad + EPS);
          }
        },
      ),
      { numRuns: 100 },
    );
  });
});
