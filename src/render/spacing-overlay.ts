/**
 * Spacing_Overlay data builder (Req 8.5, 9.5). Pure: turns a selected
 * Auto-Layout frame into rectangles/lines describing padding, gaps and grid
 * track boundaries. Coordinates are relative to the frame's top-left corner.
 */

import { solve as solveFlex, type FlexFrame, type LayoutChild, type Sides } from '../core/layout/flex';
import { resolveTracks, type GridFrame } from '../core/layout/grid';

export interface OverlayRect {
  kind: 'padding' | 'gap';
  x: number;
  y: number;
  width: number;
  height: number;
  /** Value in px shown as the band's label. */
  value: number;
  side?: 'top' | 'right' | 'bottom' | 'left';
}

export interface OverlayLine {
  orientation: 'vertical' | 'horizontal';
  /** x for vertical lines, y for horizontal lines. */
  position: number;
  from: number;
  to: number;
}

export interface SpacingOverlayData {
  rects: OverlayRect[];
  /** Track boundaries (grid frames only). */
  lines: OverlayLine[];
}

const nz = (n: number): number => (Number.isFinite(n) ? Math.max(0, n) : 0);
const EPS = 1e-9;

function paddingRects(width: number, height: number, pad: Sides): OverlayRect[] {
  const t = nz(pad.top);
  const r = nz(pad.right);
  const b = nz(pad.bottom);
  const l = nz(pad.left);
  const innerH = nz(height - t - b);
  const rects: OverlayRect[] = [];
  if (t > 0) rects.push({ kind: 'padding', side: 'top', x: 0, y: 0, width, height: t, value: t });
  if (b > 0)
    rects.push({ kind: 'padding', side: 'bottom', x: 0, y: height - b, width, height: b, value: b });
  if (l > 0) rects.push({ kind: 'padding', side: 'left', x: 0, y: t, width: l, height: innerH, value: l });
  if (r > 0)
    rects.push({ kind: 'padding', side: 'right', x: width - r, y: t, width: r, height: innerH, value: r });
  return rects;
}

/** Padding bands plus a gap band between each pair of adjacent siblings on a line. */
export function buildFlexOverlay(frame: FlexFrame, children: readonly LayoutChild[]): SpacingOverlayData {
  const rects = paddingRects(frame.width, frame.height, frame.layout.padding);
  const gap = nz(frame.layout.gap);
  if (gap > 0) {
    const row = frame.layout.direction === 'row';
    const ps = solveFlex(frame, children);
    for (let i = 0; i + 1 < ps.length; i++) {
      const a = ps[i];
      const b = ps[i + 1];
      const aEnd = row ? a.x + a.width : a.y + a.height;
      const bStart = row ? b.x : b.y;
      if (bStart < aEnd - EPS) continue; // next item wrapped onto a new line
      const crossA = row ? a.y : a.x;
      const crossB = row ? b.y : b.x;
      const crossEnd = Math.max(row ? a.y + a.height : a.x + a.width, row ? b.y + b.height : b.x + b.width);
      const cross = Math.min(crossA, crossB);
      const main = Math.min(gap, bStart - aEnd > EPS ? bStart - aEnd : gap);
      rects.push(
        row
          ? { kind: 'gap', x: aEnd, y: cross, width: main, height: crossEnd - cross, value: gap }
          : { kind: 'gap', x: cross, y: aEnd, width: crossEnd - cross, height: main, value: gap },
      );
    }
  }
  return { rects, lines: [] };
}

/** Padding bands, column/row gap bands and track boundary lines. */
export function buildGridOverlay(frame: GridFrame): SpacingOverlayData {
  const cfg = frame.layout;
  const rects = paddingRects(frame.width, frame.height, cfg.padding);
  const lines: OverlayLine[] = [];
  const pad = cfg.padding;
  const left = nz(pad.left);
  const top = nz(pad.top);
  const innerW = nz(frame.width - left - nz(pad.right));
  const innerH = nz(frame.height - top - nz(pad.bottom));
  const cg = nz(cfg.gap.column);
  const rg = nz(cfg.gap.row);
  const cols = resolveTracks(cfg.columns, innerW, cg);
  const rows = resolveTracks(cfg.rows, innerH, rg);

  let x = left;
  cols.forEach((w, i) => {
    lines.push({ orientation: 'vertical', position: x, from: top, to: top + innerH });
    x += w;
    lines.push({ orientation: 'vertical', position: x, from: top, to: top + innerH });
    if (i < cols.length - 1) {
      if (cg > 0) rects.push({ kind: 'gap', x, y: top, width: cg, height: innerH, value: cg });
      x += cg;
    }
  });
  let y = top;
  rows.forEach((h, i) => {
    lines.push({ orientation: 'horizontal', position: y, from: left, to: left + innerW });
    y += h;
    lines.push({ orientation: 'horizontal', position: y, from: left, to: left + innerW });
    if (i < rows.length - 1) {
      if (rg > 0) rects.push({ kind: 'gap', x: left, y, width: innerW, height: rg, value: rg });
      y += rg;
    }
  });
  return { rects, lines };
}
