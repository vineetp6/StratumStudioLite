import type { PathData } from '../document';
import { pathToSvgD } from '../path';

export interface SvgOptions {
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
}

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/** Standalone SVG document string for a path. The viewBox covers anchors and handles. */
export function toSvg(path: PathData, opts: SvgOptions = {}): string {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const a of path.anchors) {
    for (const p of [a, a.hIn, a.hOut]) {
      if (p) {
        xs.push(p.x);
        ys.push(p.y);
      }
    }
  }
  const minX = xs.length ? Math.min(...xs) : 0;
  const minY = ys.length ? Math.min(...ys) : 0;
  const w = xs.length ? Math.max(...xs) - minX : 0;
  const h = ys.length ? Math.max(...ys) - minY : 0;
  const attrs = [
    `d="${esc(pathToSvgD(path))}"`,
    `fill="${esc(opts.fill ?? 'none')}"`,
    `stroke="${esc(opts.stroke ?? (opts.fill ? 'none' : 'currentColor'))}"`,
  ];
  if (opts.strokeWidth !== undefined) attrs.push(`stroke-width="${opts.strokeWidth}"`);
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${minX} ${minY} ${w} ${h}">` +
    `<path ${attrs.join(' ')}/></svg>`
  );
}
