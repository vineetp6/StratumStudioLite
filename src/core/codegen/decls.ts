/**
 * Shared declaration builder for the CSS and Tailwind generators (Req 17.2, 17.3, 17.4).
 * Web targets only. Layout comes from the node's flex or grid config, otherwise the node is
 * absolutely positioned. Bound properties are emitted as `var(--token-path)`.
 */
import type { Doc, Node } from '../document';
import type { FlexConfig, Sizing } from '../layout/flex';
import type { GridConfig, Track } from '../layout/grid';

export interface CodegenCtx {
  doc: Doc;
}

/** One CSS declaration, with an optional Tailwind utility equivalent. */
export interface Decl {
  prop: string;
  value: string;
  tw?: string;
}

/** `a.b.c` becomes `--a-b-c`. */
export function tokenVarName(path: string): string {
  return `--${path.replace(/\./g, '-')}`;
}

export function tokenVar(path: string): string {
  return `var(${tokenVarName(path)})`;
}

export function isFlex(l: unknown): l is FlexConfig {
  return typeof l === 'object' && l !== null && 'direction' in l;
}

export function isGrid(l: unknown): l is GridConfig {
  return typeof l === 'object' && l !== null && 'columns' in l && 'rows' in l;
}

export function trackToCss(t: Track): string {
  if (t.kind === 'px') return `${t.v}px`;
  if (t.kind === 'fr') return `${t.v}fr`;
  const max = typeof t.max === 'number' ? `${t.max}px` : `${t.max.slice(3)}fr`;
  return `minmax(${t.min}px, ${max})`;
}

const px = (n: number): string => `${Object.is(n, -0) ? 0 : n}px`;

/** Class name used for a node in CSS and HTML output. */
export function classNameFor(node: Node): string {
  return `n-${node.id.replace(/[^a-zA-Z0-9_-]/g, '_')}`;
}

function withOpacity(color: string, opacity: number | undefined): string {
  if (opacity === undefined || opacity >= 1 || !/^#[0-9a-f]{6}$/i.test(color)) return color;
  const a = Math.round(Math.max(0, opacity) * 255)
    .toString(16)
    .padStart(2, '0');
  return `${color}${a}`;
}

const JUSTIFY: Record<FlexConfig['justify'], [string, string]> = {
  start: ['flex-start', 'justify-start'],
  center: ['center', 'justify-center'],
  end: ['flex-end', 'justify-end'],
  'space-between': ['space-between', 'justify-between'],
  'space-around': ['space-around', 'justify-around'],
  'space-evenly': ['space-evenly', 'justify-evenly'],
};
const ALIGN: Record<FlexConfig['align'], [string, string]> = {
  start: ['flex-start', 'items-start'],
  center: ['center', 'items-center'],
  end: ['flex-end', 'items-end'],
  stretch: ['stretch', 'items-stretch'],
};

const arb = (s: string): string => s.replace(/\s+/g, '_');

/** Declarations for the node's own box (not its descendants). */
export function declsFor(node: Node, ctx: CodegenCtx): Decl[] {
  const out: Decl[] = [];
  const parent = node.parent ? ctx.doc.nodes[node.parent] : undefined;
  const parentFlex = parent && isFlex(parent.layout) ? parent.layout : null;
  const parentGrid = parent && isGrid(parent.layout) ? parent.layout : null;
  const inFlow = parentFlex !== null || parentGrid !== null;
  const bound = (prop: string, literal: string): string => {
    const b = node.bindings[prop];
    return b ? tokenVar(b) : literal;
  };
  const push = (prop: string, value: string, tw?: string) => out.push({ prop, value, tw });

  push('box-sizing', 'border-box', 'box-border');

  // Position and size.
  const sizing = node.sizing as { w: Sizing; h: Sizing } | undefined;
  const leaf = node.children.length === 0;
  if (!inFlow) {
    push('position', 'absolute', 'absolute');
    const left = bound('x', px(node.x));
    const top = bound('y', px(node.y));
    push('left', left, `left-[${left}]`);
    push('top', top, `top-[${top}]`);
    const w = bound('width', px(node.width));
    const h = bound('height', px(node.height));
    push('width', w, `w-[${w}]`);
    push('height', h, `h-[${h}]`);
  } else {
    if (node.children.length > 0 && !isFlex(node.layout) && !isGrid(node.layout)) {
      push('position', 'relative', 'relative');
    }
    if (parentFlex) {
      const row = parentFlex.direction === 'row';
      const axes: Array<['w' | 'h', 'width' | 'height', number, boolean]> = [
        ['w', 'width', node.width, row],
        ['h', 'height', node.height, !row],
      ];
      for (const [k, cssProp, intrinsic, isMain] of axes) {
        const s: Sizing = sizing?.[k] ?? { mode: 'hug' };
        const bindKey = cssProp;
        if (s.mode === 'fixed') {
          const v = bound(bindKey, px(s.value ?? intrinsic));
          if (isMain) {
            push('flex', `0 1 ${v}`, `flex-[0_1_${v}]`);
          } else {
            push(cssProp, v, `${k}-[${v}]`);
          }
        } else if (s.mode === 'fill') {
          if (isMain) push('flex', '1 1 0', 'flex-[1_1_0]');
          else push('align-self', 'stretch', 'self-stretch');
        } else if (leaf && !node.text) {
          const v = bound(bindKey, px(intrinsic));
          if (isMain) push('flex', `0 1 ${v}`, `flex-[0_1_${v}]`);
          else push(cssProp, v, `${k}-[${v}]`);
        }
      }
    } else if (parentGrid && node.bindings.width) {
      const w = tokenVar(node.bindings.width);
      push('width', w, `w-[${w}]`);
    }
    if (parentGrid && node.bindings.height) {
      const h = tokenVar(node.bindings.height);
      push('height', h, `h-[${h}]`);
    }
  }
  if (node.rotation) {
    const r = node.bindings.rotation
      ? `rotate(calc(${tokenVar(node.bindings.rotation)} * 1deg))`
      : `rotate(${node.rotation}deg)`;
    push('transform', r, `[transform:${arb(r)}]`);
  }

  // Layout of the node's own children.
  const l = node.layout;
  if (isFlex(l)) {
    push('display', 'flex', 'flex');
    if (l.direction === 'column') push('flex-direction', 'column', 'flex-col');
    if (l.wrap) push('flex-wrap', 'wrap', 'flex-wrap');
    const gap = bound('layout.gap', px(l.gap));
    push('gap', gap, `gap-[${gap}]`);
    push('justify-content', JUSTIFY[l.justify][0], JUSTIFY[l.justify][1]);
    push('align-items', ALIGN[l.align][0], ALIGN[l.align][1]);
    pushPadding(out, l.padding);
  } else if (isGrid(l)) {
    const cols = l.columns.map(trackToCss).join(' ');
    const rows = l.rows.map(trackToCss).join(' ');
    push('display', 'grid', 'grid');
    if (cols) push('grid-template-columns', cols, `grid-cols-[${arb(cols)}]`);
    if (rows) push('grid-template-rows', rows, `grid-rows-[${arb(rows)}]`);
    push('column-gap', px(l.gap.column), `gap-x-[${px(l.gap.column)}]`);
    push('row-gap', px(l.gap.row), `gap-y-[${px(l.gap.row)}]`);
    pushPadding(out, l.padding);
  }

  // Appearance.
  if (node.type === 'ellipse') push('border-radius', '50%', 'rounded-full');
  const fill = node.fills[0];
  if (fill || node.bindings['fills.0.color']) {
    const c = node.bindings['fills.0.color']
      ? tokenVar(node.bindings['fills.0.color'])
      : withOpacity(fill.color, fill.opacity);
    const prop = node.type === 'text' ? 'color' : node.type === 'path' ? 'fill' : 'background-color';
    push(prop, c, `[${prop}:${arb(c)}]`);
  }
  const stroke = node.strokes[0];
  if (stroke || node.bindings['strokes.0.color'] || node.bindings['strokes.0.width']) {
    const color = node.bindings['strokes.0.color']
      ? tokenVar(node.bindings['strokes.0.color'])
      : (stroke?.color ?? 'currentColor');
    const width = node.bindings['strokes.0.width']
      ? tokenVar(node.bindings['strokes.0.width'])
      : px(stroke?.width ?? 1);
    if (node.type === 'path') {
      push('stroke', color, `[stroke:${arb(color)}]`);
      push('stroke-width', width, `[stroke-width:${arb(width)}]`);
    } else {
      push('border-width', width, `border-[${width}]`);
      push('border-style', 'solid', 'border-solid');
      push('border-color', color, `[border-color:${arb(color)}]`);
    }
  }
  if (node.text) {
    const size = node.bindings['text.fontSize']
      ? tokenVar(node.bindings['text.fontSize'])
      : node.text.fontSize !== undefined
        ? px(node.text.fontSize)
        : null;
    if (size) push('font-size', size, `text-[length:${size}]`);
    if (node.text.fontFamily) {
      const f = node.text.fontFamily;
      push('font-family', f, `[font-family:${arb(f)}]`);
    }
  }
  return out;
}

function pushPadding(out: Decl[], p: { top: number; right: number; bottom: number; left: number }): void {
  const sides: Array<[string, string, number]> = [
    ['padding-top', 'pt', p.top],
    ['padding-right', 'pr', p.right],
    ['padding-bottom', 'pb', p.bottom],
    ['padding-left', 'pl', p.left],
  ];
  for (const [prop, pre, v] of sides) {
    if (v) out.push({ prop, value: px(v), tw: `${pre}-[${px(v)}]` });
  }
}
