/** Contrast_Checker: pure WCAG 2.x contrast math (Requirements 16.1, 16.2). */

/** Channels r, g, b are 0..255. */
export interface RGB {
  r: number;
  g: number;
  b: number;
}

/** Channels r, g, b are 0..255; a is 0..1 (defaults to 1 when omitted). */
export interface RGBA extends RGB {
  a?: number;
}

/** Minimal structural node type: only what background lookup needs. */
export interface BackgroundNode {
  fill?: RGBA | null;
  parent?: BackgroundNode | null;
}

export const WHITE: RGB = { r: 255, g: 255, b: 255 };

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

function channelToLinear(c8: number): number {
  const c = clamp(c8, 0, 255) / 255;
  return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}

export function relativeLuminance(rgb: RGB): number {
  return (
    0.2126 * channelToLinear(rgb.r) +
    0.7152 * channelToLinear(rgb.g) +
    0.0722 * channelToLinear(rgb.b)
  );
}

/** Composite `fg` over `bg` (standard "over" operator); result is opaque if bg is. */
export function composite(fg: RGBA, bg: RGBA): RGBA {
  const fa = clamp(fg.a ?? 1, 0, 1);
  const ba = clamp(bg.a ?? 1, 0, 1);
  const outA = fa + ba * (1 - fa);
  if (outA === 0) return { r: 0, g: 0, b: 0, a: 0 };
  const mix = (f: number, b: number): number => (f * fa + b * ba * (1 - fa)) / outA;
  return { r: mix(fg.r, bg.r), g: mix(fg.g, bg.g), b: mix(fg.b, bg.b), a: outA };
}

/** Contrast ratio in [1, 21]. `fg` is alpha-composited over `bg` first. */
export function contrastRatio(fg: RGBA, bg: RGBA): number {
  const bgFlat = (bg.a ?? 1) >= 1 ? bg : composite(bg, WHITE);
  const fgFlat = composite(fg, { ...bgFlat, a: 1 });
  const l1 = relativeLuminance(fgFlat);
  const l2 = relativeLuminance(bgFlat);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

export function wcagResult(
  ratio: number,
  largeText: boolean,
): { aa: boolean; aaa: boolean } {
  return {
    aa: ratio >= (largeText ? 3 : 4.5),
    aaa: ratio >= (largeText ? 4.5 : 7),
  };
}

/**
 * Effective background of a node: walks from the node's parent up through
 * ancestors, compositing fills until an opaque one is found. Falls back to
 * `base` (white by default) beneath everything.
 */
export function effectiveBackground(node: BackgroundNode, base: RGB = WHITE): RGB {
  const layers: RGBA[] = [];
  let cur: BackgroundNode | null | undefined = node.parent;
  while (cur) {
    const f = cur.fill;
    if (f && (f.a ?? 1) > 0) {
      layers.push(f);
      if ((f.a ?? 1) >= 1) break;
    }
    cur = cur.parent;
  }
  let acc: RGBA = { ...base, a: 1 };
  for (let i = layers.length - 1; i >= 0; i--) acc = composite(layers[i], acc);
  return { r: acc.r, g: acc.g, b: acc.b };
}

/** Convenience: contrast of `textColor` against the node's effective background. */
export function nodeContrast(
  node: BackgroundNode,
  textColor: RGBA,
  largeText: boolean,
  base: RGB = WHITE,
): { ratio: number; aa: boolean; aaa: boolean } {
  const ratio = contrastRatio(textColor, effectiveBackground(node, base));
  return { ratio, ...wcagResult(ratio, largeText) };
}
