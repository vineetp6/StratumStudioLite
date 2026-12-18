/**
 * Flexbox solver (Req 8.1, 8.4, 8.6, 8.7). Pure and deterministic.
 *
 * Mirrors the CSS Flexbox behaviour the Preview emits:
 *  - fixed  -> `flex: 0 1 <value>px` on the main axis, `<value>px` on the cross axis
 *  - hug    -> `flex: 0 1 auto` using the child's intrinsic size (`LayoutChild.width/height`)
 *  - fill   -> `flex: 1 1 0` on the main axis, stretched on the cross axis
 * Min sizes are 0 (no `min-content` clamping). `align: 'stretch'` stretches
 * hug and fill children on the cross axis (CSS `auto` size), never fixed ones.
 * Wrapped lines follow CSS `align-content: normal` (stretch).
 * Placement coordinates are relative to the frame's top-left corner.
 */

export interface Sides {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

export type FlexDirection = 'row' | 'column';
export type FlexJustify =
  | 'start'
  | 'center'
  | 'end'
  | 'space-between'
  | 'space-around'
  | 'space-evenly';
export type FlexAlign = 'start' | 'center' | 'end' | 'stretch';

export interface FlexConfig {
  direction: FlexDirection;
  wrap: boolean;
  gap: number;
  padding: Sides;
  justify: FlexJustify;
  align: FlexAlign;
}

export type SizingMode = 'fixed' | 'hug' | 'fill';
export interface Sizing {
  mode: SizingMode;
  /** Size in px for `fixed`; falls back to the child's current size when absent. */
  value?: number;
}

export interface FlexFrame {
  width: number;
  height: number;
  layout: FlexConfig;
}

export interface LayoutChild {
  id: string;
  /** Current/intrinsic size. Used as the hug size and as the fixed fallback. */
  width: number;
  height: number;
  /** Defaults to hug on both axes. */
  sizing?: { w: Sizing; h: Sizing };
}

export interface Placement {
  id: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface Item {
  child: LayoutChild;
  base: number; // flex base size (main)
  grow: number;
  shrink: number;
  main: number; // resolved main size
  crossMode: SizingMode;
  crossHyp: number; // hypothetical cross size (0 for fill)
  cross: number; // resolved cross size
}

const nz = (n: number): number => (Number.isFinite(n) ? Math.max(0, n) : 0);

function sizeOf(s: Sizing, intrinsic: number): number {
  if (s.mode === 'fixed') return nz(s.value ?? intrinsic);
  if (s.mode === 'hug') return nz(intrinsic);
  return 0;
}

/** CSS "resolve flexible lengths" with min size 0. Sets `items[].main`. */
function resolveFlexible(items: Item[], available: number): void {
  const growing = available >= items.reduce((s, i) => s + i.base, 0);
  const factor = (it: Item): number => (growing ? it.grow : it.shrink * it.base);
  const frozen = items.map((it) => factor(it) === 0);
  const target = items.map((it) => it.base);
  for (let guard = 0; guard <= items.length && !frozen.every(Boolean); guard++) {
    const used = items.reduce((s, it, k) => s + (frozen[k] ? target[k] : it.base), 0);
    const free = available - used;
    const total = items.reduce((s, it, k) => s + (frozen[k] ? 0 : factor(it)), 0);
    items.forEach((it, k) => {
      if (!frozen[k]) target[k] = it.base + (free * factor(it)) / total;
    });
    let violation = 0;
    const min: boolean[] = items.map(() => false);
    items.forEach((_, k) => {
      if (frozen[k] || target[k] >= 0) return;
      violation += -target[k];
      min[k] = true;
      target[k] = 0;
    });
    items.forEach((_, k) => {
      if (violation === 0 || min[k]) frozen[k] = true;
    });
  }
  items.forEach((it, k) => (it.main = target[k]));
}

/** Free-space distribution for justify-content. Returns [leading offset, extra gap between items]. */
function justifyOffsets(
  justify: FlexJustify,
  free: number,
  count: number,
): [number, number] {
  switch (justify) {
    case 'start':
      return [0, 0];
    case 'center':
      return [free / 2, 0];
    case 'end':
      return [free, 0];
    case 'space-between':
      return free > 0 && count > 1 ? [0, free / (count - 1)] : [0, 0];
    case 'space-around':
      return free > 0 ? [free / count / 2, free / count] : [0, 0];
    case 'space-evenly':
      return free > 0 ? [free / (count + 1), free / (count + 1)] : [0, 0];
  }
}

export function solve(frame: FlexFrame, children: readonly LayoutChild[]): Placement[] {
  const cfg = frame.layout;
  const row = cfg.direction === 'row';
  const gap = nz(cfg.gap);
  const pad = cfg.padding;
  const innerW = nz(frame.width - nz(pad.left) - nz(pad.right));
  const innerH = nz(frame.height - nz(pad.top) - nz(pad.bottom));
  const mainAvail = row ? innerW : innerH;
  const crossAvail = row ? innerH : innerW;

  const items: Item[] = children.map((child) => {
    const sw = child.sizing?.w ?? { mode: 'hug' as const };
    const sh = child.sizing?.h ?? { mode: 'hug' as const };
    const ms = row ? sw : sh;
    const cs = row ? sh : sw;
    const base = sizeOf(ms, row ? child.width : child.height);
    const crossHyp = sizeOf(cs, row ? child.height : child.width);
    return {
      child,
      base,
      grow: ms.mode === 'fill' ? 1 : 0,
      shrink: ms.mode === 'fill' ? 0 : 1,
      main: base,
      crossMode: cs.mode,
      crossHyp,
      cross: crossHyp,
    };
  });

  // Break into lines using hypothetical (base) sizes.
  const lines: Item[][] = [];
  if (!cfg.wrap) {
    if (items.length > 0) lines.push(items);
  } else {
    let cur: Item[] = [];
    let used = 0;
    for (const it of items) {
      const need = it.base + (cur.length > 0 ? gap : 0);
      if (cur.length > 0 && used + need > mainAvail) {
        lines.push(cur);
        cur = [];
        used = 0;
      }
      used += it.base + (cur.length > 0 ? gap : 0);
      cur.push(it);
    }
    if (cur.length > 0) lines.push(cur);
  }

  // Resolve main sizes per line.
  for (const line of lines) {
    resolveFlexible(line, mainAvail - gap * (line.length - 1));
  }

  // Line cross sizes.
  let lineCross: number[];
  if (!cfg.wrap) {
    lineCross = lines.map(() => crossAvail);
  } else {
    lineCross = lines.map((line) => line.reduce((m, it) => Math.max(m, it.crossHyp), 0));
    const total = lineCross.reduce((s, c) => s + c, 0) + gap * Math.max(0, lines.length - 1);
    const free = crossAvail - total;
    if (free > 0 && lines.length > 0) lineCross = lineCross.map((c) => c + free / lines.length);
  }

  const padMain = row ? nz(pad.left) : nz(pad.top);
  const padCross = row ? nz(pad.top) : nz(pad.left);
  const out: Placement[] = [];
  let crossPos = padCross;

  lines.forEach((line, li) => {
    const lc = lineCross[li];
    const usedMain = line.reduce((s, it) => s + it.main, 0) + gap * (line.length - 1);
    const [lead, extra] = justifyOffsets(cfg.justify, mainAvail - usedMain, line.length);
    let mainPos = padMain + lead;
    for (const it of line) {
      const stretch = cfg.align === 'stretch' && it.crossMode !== 'fixed';
      const size = it.crossMode === 'fill' || stretch ? lc : it.crossHyp;
      let offset = 0;
      if (cfg.align === 'center') offset = (lc - size) / 2;
      else if (cfg.align === 'end') offset = lc - size;
      const m = it.main;
      out.push(
        row
          ? { id: it.child.id, x: mainPos, y: crossPos + offset, width: m, height: size }
          : { id: it.child.id, x: crossPos + offset, y: mainPos, width: size, height: m },
      );
      mainPos += m + gap + extra;
    }
    crossPos += lc + gap;
  });

  return out;
}
