import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { solve } from './flex';
import type { FlexAlign, FlexJustify, LayoutChild, Placement, Sizing } from './flex';

// Feature: stratum-studio-lite, Property 14: Flex layout invariants
// **Validates: Requirements 8.1, 8.4, 8.6**

const EPS = 1e-6;
const JUSTIFY: FlexJustify[] = [
  'start',
  'center',
  'end',
  'space-between',
  'space-around',
  'space-evenly',
];
const ALIGN: FlexAlign[] = ['start', 'center', 'end', 'stretch'];

const sizingArb: fc.Arbitrary<Sizing> = fc.oneof(
  fc.integer({ min: 0, max: 80 }).map((value): Sizing => ({ mode: 'fixed', value })),
  fc.constant<Sizing>({ mode: 'hug' }),
  fc.constant<Sizing>({ mode: 'fill' }),
);

const childArb = (i: number): fc.Arbitrary<LayoutChild> =>
  fc.record({
    id: fc.constant(`c${i}`),
    width: fc.integer({ min: 0, max: 80 }),
    height: fc.integer({ min: 0, max: 80 }),
    sizing: fc.record({ w: sizingArb, h: sizingArb }),
  });

const scenarioArb = fc
  .record({
    n: fc.integer({ min: 0, max: 6 }),
    row: fc.boolean(),
    gap: fc.integer({ min: 0, max: 20 }),
    pad: fc.record({
      top: fc.integer({ min: 0, max: 20 }),
      right: fc.integer({ min: 0, max: 20 }),
      bottom: fc.integer({ min: 0, max: 20 }),
      left: fc.integer({ min: 0, max: 20 }),
    }),
    justify: fc.constantFrom(...JUSTIFY),
    align: fc.constantFrom(...ALIGN),
    slackMain: fc.integer({ min: 0, max: 100 }),
    slackCross: fc.integer({ min: 0, max: 100 }),
  })
  .chain((s) =>
    fc.tuple(...Array.from({ length: s.n }, (_, i) => childArb(i))).map((children) => ({
      s,
      children: children as LayoutChild[],
    })),
  );

function baseSize(sz: Sizing, intrinsic: number): number {
  return sz.mode === 'fixed' ? (sz.value ?? intrinsic) : sz.mode === 'hug' ? intrinsic : 0;
}

/** Simple independent CSS flexbox reference (nowrap, children fit, min size 0). */
function reference(
  row: boolean,
  gap: number,
  mainAvail: number,
  crossAvail: number,
  justify: FlexJustify,
  align: FlexAlign,
  children: LayoutChild[],
): { main: number; cross: number; mainSize: number; crossSize: number }[] {
  const n = children.length;
  const info = children.map((c) => {
    const ms = row ? c.sizing!.w : c.sizing!.h;
    const cs = row ? c.sizing!.h : c.sizing!.w;
    return {
      ms,
      cs,
      base: baseSize(ms, row ? c.width : c.height),
      cross: baseSize(cs, row ? c.height : c.width),
    };
  });
  const fills = info.filter((i) => i.ms.mode === 'fill').length;
  const used = info.reduce((s, i) => s + i.base, 0) + gap * Math.max(0, n - 1);
  const free = mainAvail - used;
  const share = fills > 0 ? free / fills : 0;
  const rest = fills > 0 ? 0 : free;
  let lead = 0;
  let between = 0;
  if (justify === 'center') lead = rest / 2;
  else if (justify === 'end') lead = rest;
  else if (justify === 'space-between') between = n > 1 ? rest / (n - 1) : 0;
  else if (justify === 'space-around') {
    between = rest / n;
    lead = between / 2;
  } else if (justify === 'space-evenly') {
    between = rest / (n + 1);
    lead = between;
  }
  let pos = lead;
  return info.map((i) => {
    const mainSize = i.ms.mode === 'fill' ? share : i.base;
    const crossSize =
      i.cs.mode === 'fill' || (align === 'stretch' && i.cs.mode !== 'fixed')
        ? crossAvail
        : i.cross;
    const cross =
      align === 'center'
        ? (crossAvail - crossSize) / 2
        : align === 'end'
          ? crossAvail - crossSize
          : 0;
    const out = { main: pos, cross, mainSize, crossSize };
    pos += mainSize + gap + between;
    return out;
  });
}

describe('Property 14: Flex layout invariants', () => {
  it('Feature: stratum-studio-lite, Property 14: Flex layout invariants', () => {
    fc.assert(
      fc.property(scenarioArb, ({ s, children }) => {
        const n = children.length;
        const info = children.map((c) => {
          const ms = s.row ? c.sizing!.w : c.sizing!.h;
          const cs = s.row ? c.sizing!.h : c.sizing!.w;
          return {
            base: baseSize(ms, s.row ? c.width : c.height),
            cross: baseSize(cs, s.row ? c.height : c.width),
          };
        });
        const mainNeeded =
          info.reduce((a, i) => a + i.base, 0) + s.gap * Math.max(0, n - 1);
        const crossNeeded = info.reduce((m, i) => Math.max(m, i.cross), 0);
        const mainAvail = mainNeeded + s.slackMain;
        const crossAvail = crossNeeded + s.slackCross;
        const padMain = s.row ? s.pad.left + s.pad.right : s.pad.top + s.pad.bottom;
        const padCross = s.row ? s.pad.top + s.pad.bottom : s.pad.left + s.pad.right;
        const width = s.row ? mainAvail + padMain : crossAvail + padCross;
        const height = s.row ? crossAvail + padCross : mainAvail + padMain;

        const out: Placement[] = solve(
          {
            width,
            height,
            layout: {
              direction: s.row ? 'row' : 'column',
              wrap: false,
              gap: s.gap,
              padding: s.pad,
              justify: s.justify,
              align: s.align,
            },
          },
          children,
        );

        expect(out.length).toBe(n);
        out.forEach((p, i) => expect(p.id).toBe(children[i].id));

        const ref = reference(s.row, s.gap, mainAvail, crossAvail, s.justify, s.align, children);
        const oMain = s.row ? s.pad.left : s.pad.top;
        const oCross = s.row ? s.pad.top : s.pad.left;

        out.forEach((p, i) => {
          const r = ref[i];
          const pMain = s.row ? p.x : p.y;
          const pCross = s.row ? p.y : p.x;
          const pMainSize = s.row ? p.width : p.height;
          const pCrossSize = s.row ? p.height : p.width;
          // matches reference
          expect(Math.abs(pMain - (oMain + r.main))).toBeLessThan(EPS);
          expect(Math.abs(pCross - (oCross + r.cross))).toBeLessThan(EPS);
          expect(Math.abs(pMainSize - r.mainSize)).toBeLessThan(EPS);
          expect(Math.abs(pCrossSize - r.crossSize)).toBeLessThan(EPS);
          // inside padded content box
          expect(pMain).toBeGreaterThanOrEqual(oMain - EPS);
          expect(pMain + pMainSize).toBeLessThanOrEqual(oMain + mainAvail + EPS);
          expect(pCross).toBeGreaterThanOrEqual(oCross - EPS);
          expect(pCross + pCrossSize).toBeLessThanOrEqual(oCross + crossAvail + EPS);
        });

        // in order, with exactly gap (+ equal justify spacing) between children
        const hasFill = children.some((c) => (s.row ? c.sizing!.w : c.sizing!.h).mode === 'fill');
        const extra =
          hasFill || n < 2
            ? 0
            : s.justify === 'space-between'
              ? s.slackMain / (n - 1)
              : s.justify === 'space-around'
                ? s.slackMain / n
                : s.justify === 'space-evenly'
                  ? s.slackMain / (n + 1)
                  : 0;
        for (let i = 1; i < n; i++) {
          const prevEnd = s.row ? out[i - 1].x + out[i - 1].width : out[i - 1].y + out[i - 1].height;
          const start = s.row ? out[i].x : out[i].y;
          expect(Math.abs(start - prevEnd - (s.gap + extra))).toBeLessThan(EPS);
        }

        // fixed / hug sizing honored
        out.forEach((p, i) => {
          const c = children[i];
          for (const axis of ['w', 'h'] as const) {
            const sz = c.sizing![axis];
            const actual = axis === 'w' ? p.width : p.height;
            const intrinsic = axis === 'w' ? c.width : c.height;
            const isMain = (axis === 'w') === s.row;
            if (sz.mode === 'fixed') expect(actual).toBeCloseTo(sz.value!, 6);
            if (sz.mode === 'hug' && (isMain || s.align !== 'stretch')) {
              expect(actual).toBeCloseTo(intrinsic, 6);
            }
          }
        });
      }),
      { numRuns: 200 },
    );
  });
});
