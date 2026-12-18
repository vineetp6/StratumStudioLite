/**
 * Pure glue between the editor UI and the core modules: layout application,
 * instance expansion, geometry merging for tools, path creation, colors and
 * the first-launch sample content. No DOM access.
 */
import {
  addNode,
  createNode,
  newId,
  select,
  type Doc,
  type Node,
  type NodeId,
  type PathData,
} from '../core/document';
import { materialize } from '../core/components';
import type { MaterializedNode } from '../core/components/types';
import type { FlexConfig, Placement, Sizing } from '../core/layout/flex';
import { estimateTextSize, hitTestFrame } from '../tools/shape';
import type { TokenSet } from '../core/tokens';
import { nodeContrast, type BackgroundNode, type RGBA } from '../core/a11y/contrast';

// ------------------------------------------------------------------ layout

/** Writes layout placements (x, y, width, height) onto the nodes. Returns the same Doc when nothing differs. */
export function applyPlacements(doc: Doc, placements: ReadonlyMap<NodeId, Placement>): Doc {
  let nodes: Doc['nodes'] | null = null;
  for (const id in doc.nodes) {
    const n = doc.nodes[id];
    const p = placements.get(id);
    if (!p) continue;
    if (p.x === n.x && p.y === n.y && p.width === n.width && p.height === n.height) continue;
    nodes ??= { ...doc.nodes };
    nodes[id] = { ...n, x: p.x, y: p.y, width: p.width, height: p.height };
  }
  return nodes ? { ...doc, nodes } : doc;
}

export function hasInstances(doc: Doc): boolean {
  for (const id in doc.nodes) if (doc.nodes[id].type === 'instance') return true;
  return false;
}

function flatten(m: MaterializedNode, out: Record<NodeId, Node>): void {
  const { children, ...rest } = m;
  out[m.id] = { ...(rest as Node), children: children.map((c) => c.id) };
  for (const c of children) flatten(c, out);
}

/** Replaces every Instance with its materialized node tree so it can be laid out and drawn. */
export function expandInstances(doc: Doc): Doc {
  if (!hasInstances(doc)) return doc;
  const nodes = { ...doc.nodes };
  for (const id in doc.nodes) {
    if (doc.nodes[id].type !== 'instance') continue;
    const m = materialize(doc, id);
    if (!m) continue;
    const extra: Record<NodeId, Node> = {};
    flatten(m, extra);
    Object.assign(nodes, extra);
  }
  return { ...doc, nodes };
}

const GEOMETRY = ['x', 'y', 'width', 'height'] as const;

/**
 * A tool ran on `laid` (the authoring doc with layout geometry applied) and
 * produced `result`. Returns the authoring doc updated with the tool's edits.
 * Geometry the tool did not change keeps its authoring value, so layout output
 * is never baked into stored sizes.
 */
export function mergeGeometry(authoring: Doc, laid: Doc, result: Doc): Doc {
  if (result.nodes === laid.nodes) return { ...result, nodes: authoring.nodes };
  const nodes: Doc['nodes'] = {};
  for (const id in result.nodes) {
    const rn = result.nodes[id];
    const ln = laid.nodes[id];
    const an = authoring.nodes[id];
    if (!ln || !an) {
      nodes[id] = rn;
      continue;
    }
    if (rn === ln) {
      nodes[id] = an;
      continue;
    }
    let merged: Node = rn;
    for (const k of GEOMETRY) {
      if (rn[k] === ln[k] && rn[k] !== an[k]) merged = { ...merged, [k]: an[k] };
    }
    nodes[id] = merged;
  }
  return { ...result, nodes };
}

// ------------------------------------------------------------------- paths

/** Adds a Path node for finished pen anchors. Anchors are stored relative to the node origin. */
export function createPathNode(doc: Doc, path: PathData): Doc {
  if (path.anchors.length < 2) return doc;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const a of path.anchors) {
    minX = Math.min(minX, a.x);
    minY = Math.min(minY, a.y);
    maxX = Math.max(maxX, a.x);
    maxY = Math.max(maxY, a.y);
  }
  const first = path.anchors[0];
  const parent = hitTestFrame(doc, { x: first.x, y: first.y });
  let ox = 0;
  let oy = 0;
  let cur: Node | undefined = parent === null ? undefined : doc.nodes[parent];
  while (cur) {
    ox += cur.x;
    oy += cur.y;
    cur = cur.parent === null ? undefined : doc.nodes[cur.parent];
  }
  const dx = minX - ox;
  const dy = minY - oy;
  const shift = (p: { x: number; y: number } | undefined) => (p ? { x: p.x - minX, y: p.y - minY } : undefined);
  const anchors = path.anchors.map((a) => {
    const out: PathData['anchors'][number] = { x: a.x - minX, y: a.y - minY };
    const hIn = shift(a.hIn);
    const hOut = shift(a.hOut);
    if (hIn) out.hIn = hIn;
    if (hOut) out.hOut = hOut;
    return out;
  });
  const minted = newId(doc);
  const node = createNode(minted.id, 'path', {
    x: dx,
    y: dy,
    width: Math.max(1, maxX - minX),
    height: Math.max(1, maxY - minY),
    path: { anchors, closed: path.closed },
    fills: path.closed ? [{ color: '#d9d9d9' }] : [],
    strokes: [{ color: '#111827', width: 2 }],
  });
  return select(addNode(minted.doc, node, parent), [node.id]);
}

// -------------------------------------------------------------- node edits

/** Replaces one node via the callback. Returns the doc unchanged when the node is missing. */
export function updateNode(doc: Doc, id: NodeId, f: (n: Node) => Node): Doc {
  const n = doc.nodes[id];
  if (!n) return doc;
  const next = f(n);
  return next === n ? doc : { ...doc, nodes: { ...doc.nodes, [id]: next } };
}

export interface RectPatch {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
}

/**
 * Sets position and size. When an axis changes size and the node has Auto-Layout sizing,
 * that axis becomes fixed at the new value so the layout honors the edit.
 */
export function setNodeRect(doc: Doc, id: NodeId, patch: RectPatch): Doc {
  return updateNode(doc, id, (n) => {
    const width = patch.width === undefined ? n.width : Math.max(1, patch.width);
    const height = patch.height === undefined ? n.height : Math.max(1, patch.height);
    let sizing = n.sizing as { w: Sizing; h: Sizing } | undefined;
    if (sizing) {
      sizing = {
        w: width !== n.width ? { mode: 'fixed', value: width } : sizing.w,
        h: height !== n.height ? { mode: 'fixed', value: height } : sizing.h,
      };
    }
    const next = { ...n, x: patch.x ?? n.x, y: patch.y ?? n.y, width, height };
    return sizing ? { ...next, sizing } : next;
  });
}
export interface TextContrast {
  ratio: number;
  aa: boolean;
  aaa: boolean;
  large: boolean;
}

function fillOf(n: Node): RGBA | null {
  const f = n.fills[0];
  const c = f && parseHexColor(f.color);
  return c ? { r: c.r, g: c.g, b: c.b, a: c.a * (f.opacity ?? 1) } : null;
}

/** WCAG contrast of a text node's first fill against its effective background (ancestor fills over white). */
export function textContrast(doc: Doc, id: NodeId): TextContrast | null {
  const n = doc.nodes[id];
  if (!n || n.type !== 'text') return null;
  const fg = fillOf(n);
  if (!fg) return null;
  const bg = (nid: NodeId | null): BackgroundNode | null => {
    const p = nid === null ? undefined : doc.nodes[nid];
    return p ? { fill: fillOf(p), parent: bg(p.parent) } : null;
  };
  const large = (n.text?.fontSize ?? 16) >= 24;
  return { ...nodeContrast({ parent: bg(n.parent) }, fg, large), large };
}

/** Sets a flex-child sizing mode on one axis; fixed keeps the current size. */
export function setSizingMode(doc: Doc, id: NodeId, axis: 'w' | 'h', mode: Sizing['mode'], current?: number): Doc {
  return updateNode(doc, id, (n) => {
    const cur = (n.sizing as { w: Sizing; h: Sizing } | undefined) ?? { w: { mode: 'hug' }, h: { mode: 'hug' } };
    const value = current ?? (axis === 'w' ? n.width : n.height);
    return { ...n, sizing: { ...cur, [axis]: mode === 'fixed' ? { mode, value } : { mode } } };
  });
}
// ------------------------------------------------------------------ colors

/** Parses #rgb, #rrggbb and #rrggbbaa. Returns null for anything else. */
export function parseHexColor(s: string): { r: number; g: number; b: number; a: number } | null {
  const m = /^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(s.trim());
  if (!m) return null;
  let h = m[1];
  if (h.length === 3) h = [...h].map((c) => c + c).join('');
  const n = (i: number) => parseInt(h.slice(i, i + 2), 16);
  return { r: n(0), g: n(2), b: n(4), a: h.length === 8 ? n(6) / 255 : 1 };
}

/** `#rrggbb` form usable by `<input type="color">`. */
export function toColorInputValue(s: string): string {
  const c = parseHexColor(s);
  if (!c) return '#000000';
  const hex = (v: number) => v.toString(16).padStart(2, '0');
  return `#${hex(c.r)}${hex(c.g)}${hex(c.b)}`;
}

export function nodeLabel(node: Node): string {
  const label = node.a11y.label?.trim() || node.text?.content?.trim();
  if (label) return label.length > 24 ? `${label.slice(0, 23)}\u2026` : label;
  return `${node.type} ${node.id}`;
}

// ------------------------------------------------------------ first launch

export function starterTokens(): TokenSet {
  const dim = (value: number) => ({ $type: 'dimension' as const, $value: { value, unit: 'px' as const } });
  return {
    tokens: {
      color: {
        primary: { $type: 'color', $value: '#2563eb' },
        surface: { $type: 'color', $value: '#ffffff' },
        text: { $type: 'color', $value: '#111827' },
        muted: { $type: 'color', $value: '#6b7280' },
        border: { $type: 'color', $value: '#d1d5db' },
      },
      spacing: { sm: dim(8), md: dim(16), lg: dim(24) },
    },
    modes: [
      { id: 'light', name: 'Light' },
      { id: 'dark', name: 'Dark' },
    ],
    activeMode: 'light',
    overrides: {
      light: {},
      dark: {
        'color.primary': '#60a5fa',
        'color.surface': '#1f2937',
        'color.text': '#f9fafb',
        'color.muted': '#9ca3af',
        'color.border': '#4b5563',
      },
    },
  };
}

const pad = (n: number) => ({ top: n, right: n, bottom: n, left: n });

/** A "Login" frame with auto-layout: title, two input-like fields and a button. */
export function sampleDoc(): Doc {
  let doc: Doc = {
    version: 1,
    nodes: {},
    rootOrder: [],
    selection: [],
    nextId: 1,
    scratchpad: false,
    components: {},
  };
  const add = (type: Node['type'], props: Partial<Node>, parent: NodeId | null): NodeId => {
    const m = newId(doc);
    doc = addNode(m.doc, createNode(m.id, type, props), parent);
    return m.id;
  };
  const col = (gap: number, p: number, align: FlexConfig['align']): FlexConfig => ({
    direction: 'column',
    wrap: false,
    gap,
    padding: pad(p),
    justify: 'start',
    align,
  });
  const row = (p: number): FlexConfig => ({
    direction: 'row',
    wrap: false,
    gap: 8,
    padding: pad(p),
    justify: 'center',
    align: 'center',
  });
  const text = (content: string, size: number, color: string, binding?: string): Partial<Node> => ({
    ...estimateTextSize(content, size),
    text: { content, fontSize: size },
    fills: [{ color }],
    bindings: binding ? { 'fills.0.color': binding } : {},
  });

  const login = add(
    'frame',
    {
      x: 80,
      y: 60,
      width: 360,
      height: 400,
      fills: [{ color: '#ffffff' }],
      strokes: [{ color: '#d1d5db', width: 1 }],
      layout: col(16, 24, 'stretch'),
      sizing: { w: { mode: 'fixed', value: 360 }, h: { mode: 'hug' } },
      bindings: { 'fills.0.color': 'color.surface', 'layout.gap': 'spacing.md' },
    },
    null,
  );
  add('text', { ...text('Welcome back', 24, '#111827', 'color.text'), a11y: { role: 'heading' } }, login);

  const field = (label: string): void => {
    const f = add(
      'frame',
      {
        width: 100,
        height: 40,
        fills: [{ color: '#ffffff' }],
        strokes: [{ color: '#d1d5db', width: 1 }],
        layout: { ...row(12), justify: 'start' },
        sizing: { w: { mode: 'fill' }, h: { mode: 'fixed', value: 40 } },
        bindings: { 'fills.0.color': 'color.surface', 'strokes.0.color': 'color.border' },
        a11y: { role: 'textbox', label },
      },
      login,
    );
    add('text', text(label, 14, '#6b7280', 'color.muted'), f);
  };
  field('Email');
  field('Password');

  const button = add(
    'frame',
    {
      width: 100,
      height: 44,
      fills: [{ color: '#2563eb' }],
      layout: row(8),
      sizing: { w: { mode: 'fill' }, h: { mode: 'fixed', value: 44 } },
      bindings: { 'fills.0.color': 'color.primary' },
      a11y: { role: 'button', label: 'Sign in' },
    },
    login,
  );
  add('text', text('Sign in', 16, '#ffffff'), button);
  return doc;
}
