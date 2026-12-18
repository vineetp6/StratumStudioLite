/**
 * Grid solver (Req 9.1-9.4). Pure and deterministic.
 *
 * Track resolution follows the CSS Grid subset the Preview emits:
 *  - `Npx`            fixed size
 *  - `Nfr`            flexible share of the space left after non-flexible tracks
 *  - `minmax(a, b)`   `a` is px; `b` is px (track grows from a up to b) or `Nfr`
 *                     (track is flexible with a floor of `a`)
 * Minmax tracks with a px max grow equally toward their max first (CSS
 * "maximize tracks"); `fr` tracks then share what remains, so the tracks plus
 * gaps fill the available size whenever a flexible track exists and space allows.
 * The `fr` fraction is leftover / sum(fr), without CSS's "sum < 1" clamp.
 * Placement coordinates are relative to the frame's top-left corner.
 */

import { err, ok, type Result } from '../result';
import type { Placement, Sides } from './flex';

export type MinmaxMax = number | `fr:${number}`;

export type Track =
  | { kind: 'px'; v: number }
  | { kind: 'fr'; v: number }
  | { kind: 'minmax'; min: number; max: MinmaxMax };

export interface Gap {
  row: number;
  column: number;
}

export interface GridConfig {
  columns: Track[];
  rows: Track[];
  gap: Gap;
  padding: Sides;
}

export interface GridFrame {
  width: number;
  height: number;
  layout: GridConfig;
}

export interface GridChild {
  id: string;
  /** 0-based cell position. When both are absent the child is auto-placed. */
  column?: number;
  row?: number;
  /** Spans default to 1. */
  columnSpan?: number;
  rowSpan?: number;
}

const nz = (n: number): number => (Number.isFinite(n) ? Math.max(0, n) : 0);

// ---------------------------------------------------------------- parsing

const NUM = '(?:\\d+(?:\\.\\d+)?|\\.\\d+)';
const PX_RE = new RegExp(`^(${NUM})px$`);
const FR_RE = new RegExp(`^(${NUM})fr$`);
const MINMAX_RE = /^minmax\(\s*([^,()\s]+)\s*,\s*([^,()\s]+)\s*\)$/;

/** Split on whitespace/commas that are outside parentheses. Null on unbalanced parens. */
function tokenize(src: string): string[] | null {
  const tokens: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of src) {
    if (ch === '(') depth++;
    if (ch === ')') {
      depth--;
      if (depth < 0) return null;
    }
    if (depth === 0 && (/\s/.test(ch) || ch === ',')) {
      if (cur) tokens.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (depth !== 0) return null;
  if (cur) tokens.push(cur);
  return tokens;
}

function parseTrack(token: string): Track | string {
  let m = PX_RE.exec(token);
  if (m) {
    const v = Number(m[1]);
    return Number.isFinite(v) ? { kind: 'px', v } : `Invalid track "${token}"`;
  }
  m = FR_RE.exec(token);
  if (m) {
    const v = Number(m[1]);
    return Number.isFinite(v) && v > 0 ? { kind: 'fr', v } : `Invalid fr value in "${token}"`;
  }
  m = MINMAX_RE.exec(token);
  if (m) {
    const min = PX_RE.exec(m[1]);
    if (!min) return `minmax() minimum must be in px: "${token}"`;
    const minV = Number(min[1]);
    const maxPx = PX_RE.exec(m[2]);
    if (maxPx) {
      const maxV = Number(maxPx[1]);
      if (maxV < minV) return `minmax() maximum is smaller than minimum: "${token}"`;
      return { kind: 'minmax', min: minV, max: maxV };
    }
    const maxFr = FR_RE.exec(m[2]);
    if (maxFr && Number(maxFr[1]) > 0) {
      return { kind: 'minmax', min: minV, max: `fr:${Number(maxFr[1])}` };
    }
    return `minmax() maximum must be px or a positive fr: "${token}"`;
  }
  return `Invalid track "${token}"`;
}

/** Parse a track list such as `100px 1fr minmax(50px, 2fr)`. Rejects empty or malformed input. */
export function parseTrackList(src: string): Result<Track[], string> {
  if (typeof src !== 'string') return err('Track list must be a string');
  const tokens = tokenize(src);
  if (tokens === null) return err('Unbalanced parentheses in track list');
  if (tokens.length === 0) return err('Track list is empty');
  const tracks: Track[] = [];
  for (const t of tokens) {
    const r = parseTrack(t);
    if (typeof r === 'string') return err(r);
    tracks.push(r);
  }
  return ok(tracks);
}

/**
 * Req 9.4: validate a new definition and keep the previous valid one on failure.
 * `error` is the validation message to display, absent when the input was valid.
 */
export function applyTrackList(
  previous: readonly Track[],
  src: string,
): { tracks: Track[]; error?: string } {
  const r = parseTrackList(src);
  return r.ok ? { tracks: r.value } : { tracks: [...previous], error: r.error };
}

// ------------------------------------------------------------- resolution

/**
 * Resolve track sizes for an available size (already net of padding).
 * Gaps (`gap` between each pair of tracks) are subtracted from the space.
 */
export function resolveTracks(tracks: readonly Track[], available: number, gap = 0): number[] {
  const n = tracks.length;
  if (n === 0) return [];
  const g = nz(gap);
  const space = nz(available) - g * (n - 1);

  const sizes = tracks.map((t) => (t.kind === 'px' ? nz(t.v) : t.kind === 'minmax' ? nz(t.min) : 0));
  const frOf = (t: Track): number =>
    t.kind === 'fr' ? t.v : t.kind === 'minmax' && typeof t.max === 'string' ? Number(t.max.slice(3)) : 0;
  const hasFr = tracks.some((t) => frOf(t) > 0);

  // Maximize minmax(px, px) tracks: grow equally toward max, freezing at max.
  let free = space - sizes.reduce((s, x) => s + x, 0);
  const growable = new Set<number>();
  tracks.forEach((t, i) => {
    if (t.kind === 'minmax' && typeof t.max === 'number') growable.add(i);
  });
  while (free > 1e-9 && growable.size > 0) {
    const share = free / growable.size;
    let used = 0;
    for (const i of [...growable]) {
      const max = (tracks[i] as { max: number }).max;
      const add = Math.min(share, max - sizes[i]);
      sizes[i] += add;
      used += add;
      if (sizes[i] >= max - 1e-9) growable.delete(i);
    }
    free -= used;
    if (used <= 1e-9) break;
  }

  if (hasFr) {
    // Flex fraction with min-floor freezing.
    const flex = new Set<number>();
    tracks.forEach((t, i) => {
      if (frOf(t) > 0) flex.add(i);
    });
    const floor = (i: number): number => {
      const t = tracks[i];
      return t.kind === 'minmax' ? nz(t.min) : 0;
    };
    const base = sizes.slice();
    flex.forEach((i) => (base[i] = 0));
    for (let guard = 0; guard <= n; guard++) {
      const fixed = base.reduce((s, x, i) => s + (flex.has(i) ? 0 : x), 0);
      const left = Math.max(0, space - fixed);
      const sumFr = [...flex].reduce((s, i) => s + frOf(tracks[i]), 0);
      const fraction = sumFr > 0 ? left / sumFr : 0;
      const violating = [...flex].filter((i) => frOf(tracks[i]) * fraction < floor(i));
      if (violating.length === 0) {
        flex.forEach((i) => (base[i] = frOf(tracks[i]) * fraction));
        break;
      }
      for (const i of violating) {
        base[i] = floor(i);
        flex.delete(i);
      }
      if (flex.size === 0) break;
    }
    return base;
  }
  return sizes;
}

// -------------------------------------------------------------- placement

interface Cell {
  col: number;
  row: number;
  cs: number;
  rs: number;
}

const span = (n: number | undefined): number =>
  Number.isInteger(n) && (n as number) >= 1 ? (n as number) : 1;

/**
 * Place children into cells. Children with an explicit `column`/`row` go there
 * (a missing coordinate defaults to 0); the rest auto-flow row-major into the
 * next unoccupied cell. Spans are clamped to the grid. Children that do not fit
 * (explicit position outside the grid, or no free cell left) are omitted.
 * Each placement fills its cell area.
 */
export function solve(frame: GridFrame, children: readonly GridChild[]): Placement[] {
  const cfg = frame.layout;
  const pad = cfg.padding;
  const cg = nz(cfg.gap.column);
  const rg = nz(cfg.gap.row);
  const innerW = nz(frame.width - nz(pad.left) - nz(pad.right));
  const innerH = nz(frame.height - nz(pad.top) - nz(pad.bottom));
  const colSizes = resolveTracks(cfg.columns, innerW, cg);
  const rowSizes = resolveTracks(cfg.rows, innerH, rg);
  const nc = colSizes.length;
  const nr = rowSizes.length;
  if (nc === 0 || nr === 0) return [];

  const colStart: number[] = [];
  let x = nz(pad.left);
  colSizes.forEach((w) => {
    colStart.push(x);
    x += w + cg;
  });
  const rowStart: number[] = [];
  let y = nz(pad.top);
  rowSizes.forEach((h) => {
    rowStart.push(y);
    y += h + rg;
  });

  const occupied = Array.from({ length: nr }, () => new Array<boolean>(nc).fill(false));
  const cells = new Map<string, Cell>();
  const mark = (c: Cell): void => {
    for (let r = c.row; r < c.row + c.rs; r++)
      for (let k = c.col; k < c.col + c.cs; k++) occupied[r][k] = true;
  };
  const fits = (c: Cell): boolean => {
    if (c.col < 0 || c.row < 0 || c.col + c.cs > nc || c.row + c.rs > nr) return false;
    for (let r = c.row; r < c.row + c.rs; r++)
      for (let k = c.col; k < c.col + c.cs; k++) if (occupied[r][k]) return false;
    return true;
  };

  // Explicit placements first so auto-flow avoids them.
  for (const ch of children) {
    if (ch.column === undefined && ch.row === undefined) continue;
    const col = ch.column ?? 0;
    const row = ch.row ?? 0;
    if (!Number.isInteger(col) || !Number.isInteger(row) || col < 0 || row < 0) continue;
    if (col >= nc || row >= nr) continue;
    const cell: Cell = {
      col,
      row,
      cs: Math.min(span(ch.columnSpan), nc - col),
      rs: Math.min(span(ch.rowSpan), nr - row),
    };
    cells.set(ch.id, cell);
    mark(cell);
  }

  let cursor = 0;
  for (const ch of children) {
    if (ch.column !== undefined || ch.row !== undefined) continue;
    const cs = Math.min(span(ch.columnSpan), nc);
    const rs = Math.min(span(ch.rowSpan), nr);
    for (; cursor < nr * nc; cursor++) {
      const cell: Cell = { col: cursor % nc, row: Math.floor(cursor / nc), cs, rs };
      if (fits(cell)) {
        cells.set(ch.id, cell);
        mark(cell);
        cursor++;
        break;
      }
    }
  }

  const out: Placement[] = [];
  for (const ch of children) {
    const c = cells.get(ch.id);
    if (!c) continue;
    let w = cg * (c.cs - 1);
    for (let k = c.col; k < c.col + c.cs; k++) w += colSizes[k];
    let h = rg * (c.rs - 1);
    for (let r = c.row; r < c.row + c.rs; r++) h += rowSizes[r];
    out.push({ id: ch.id, x: colStart[c.col], y: rowStart[c.row], width: w, height: h });
  }
  return out;
}
