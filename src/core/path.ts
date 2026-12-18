import type { Anchor, PathData } from './document';

export type { Anchor, PathData };

type Pt = { x: number; y: number };

const same = (a: Pt, b: Pt): boolean => a.x === b.x && a.y === b.y;

const num = (n: number): string => String(Object.is(n, -0) ? 0 : n);
const pt = (p: Pt): string => `${num(p.x)} ${num(p.y)}`;

/**
 * Serializes a path to an SVG `d` string using absolute M, L, C and Z commands.
 * Handles are absolute points. A segment with no handles on either end is a line;
 * otherwise a cubic, where a missing handle defaults to its anchor position.
 */
export function pathToSvgD(p: PathData): string {
  const a = p.anchors;
  if (a.length === 0) return '';
  const parts: string[] = [`M ${pt(a[0])}`];
  const segment = (from: Anchor, to: Anchor): string => {
    if (!from.hOut && !to.hIn) return `L ${pt(to)}`;
    return `C ${pt(from.hOut ?? from)} ${pt(to.hIn ?? to)} ${pt(to)}`;
  };
  for (let i = 1; i < a.length; i++) parts.push(segment(a[i - 1], a[i]));
  if (p.closed) {
    const last = a[a.length - 1];
    const first = a[0];
    if (last.hOut || first.hIn) parts.push(segment(last, first));
    parts.push('Z');
  }
  return parts.join(' ');
}

/**
 * Parses a `d` string produced by {@link pathToSvgD} (absolute M, L, C, Z).
 * Handles coinciding with their anchor are omitted. Throws on unsupported input.
 */
export function svgDToPath(d: string): PathData {
  const tokens = d.match(/[A-Za-z]|[-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?/g) ?? [];
  const anchors: Anchor[] = [];
  let closed = false;
  let lastWasCurve = false;
  let i = 0;
  const read = (): number => {
    const t = tokens[i++];
    const n = Number(t);
    if (t === undefined || Number.isNaN(n)) throw new Error(`Invalid path data near token ${i}`);
    return n;
  };
  const readPt = (): Pt => ({ x: read(), y: read() });
  const isCmd = (): boolean => i < tokens.length && /^[A-Za-z]$/.test(tokens[i]);

  while (i < tokens.length) {
    const cmd = tokens[i++];
    if (cmd === 'M') {
      if (anchors.length > 0) throw new Error('Multiple subpaths are not supported');
      anchors.push(readPt());
      while (!isCmd() && i < tokens.length) anchors.push(readPt());
    } else if (cmd === 'L') {
      do {
        anchors.push(readPt());
        lastWasCurve = false;
      } while (!isCmd() && i < tokens.length);
    } else if (cmd === 'C') {
      do {
        const c1 = readPt();
        const c2 = readPt();
        const end: Anchor = readPt();
        const prev = anchors[anchors.length - 1];
        if (!prev) throw new Error('C before M');
        if (!same(c1, prev)) prev.hOut = c1;
        if (!same(c2, end)) end.hIn = c2;
        anchors.push(end);
        lastWasCurve = true;
      } while (!isCmd() && i < tokens.length);
    } else if (cmd === 'Z' || cmd === 'z') {
      closed = true;
      const first = anchors[0];
      const last = anchors[anchors.length - 1];
      if (anchors.length > 1 && lastWasCurve && same(first, last)) {
        // Curved closing segment: fold the duplicate end point into the first anchor.
        if (last.hIn) first.hIn = last.hIn;
        anchors.pop();
      }
    } else {
      throw new Error(`Unsupported path command: ${cmd}`);
    }
  }
  return { anchors, closed };
}

export interface PathOverlay {
  anchors: { x: number; y: number; first: boolean }[];
  handles: { anchor: Pt; handle: Pt; kind: 'in' | 'out' }[];
}

/** Data for the SVG overlay: anchor markers plus handle lines (Req 3.3). */
export function pathOverlayData(p: PathData): PathOverlay {
  const out: PathOverlay = { anchors: [], handles: [] };
  p.anchors.forEach((a, idx) => {
    out.anchors.push({ x: a.x, y: a.y, first: idx === 0 });
    if (a.hIn) out.handles.push({ anchor: { x: a.x, y: a.y }, handle: { ...a.hIn }, kind: 'in' });
    if (a.hOut) out.handles.push({ anchor: { x: a.x, y: a.y }, handle: { ...a.hOut }, kind: 'out' });
  });
  return out;
}
