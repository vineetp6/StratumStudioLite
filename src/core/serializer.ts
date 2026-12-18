/**
 * Canonical project file serializer (Req 6).
 *
 * File shape: { assets, doc, formatVersion, name } (keys sorted recursively).
 *
 * Design decisions:
 * - `Doc.selection` is transient UI state and is NOT serialized. `parse`
 *   always returns `selection: []`. Round-trip equality therefore holds for
 *   every field of Doc except `selection`.
 * - `Doc.nextId` IS serialized so ids minted after reopening never collide.
 * - Nodes are stored as an object keyed by id (sorted); ordered arrays
 *   (rootOrder, children, anchors, fills, strokes) keep their order.
 * - Optional properties holding `undefined` are omitted.
 * - Asset files (WebP/SVG) live beside the project file and are referenced by
 *   relative path only; this module never touches asset bytes.
 */
import type { Doc, Node, NodeId } from './document';
import type { Component, ComponentProperty, Instance, NodeProps, Variant } from './components/types';
import type { StateVar } from './state-vars';
import { err, ok, type Result } from './result';

export const FORMAT_VERSION = 1;

export type AssetKind = 'webp' | 'svg';
export interface AssetRef {
  /** Relative path beside the project file, using forward slashes. */
  path: string;
  kind: AssetKind;
}

export interface ProjectFile {
  formatVersion: number;
  name: string;
  doc: Doc;
  assets: AssetRef[];
  /** Preview State_Variables (Req 15); absent in older files. */
  stateVars?: StateVar[];
}

export type ParseError =
  | { kind: 'invalidJson'; pointer: ''; message: string }
  | { kind: 'schema'; pointer: string; message: string }
  | { kind: 'unsupportedVersion'; pointer: '/formatVersion'; found: number; supported: number; message: string };

export interface SerializeOptions {
  name?: string;
  assets?: readonly AssetRef[];
  stateVars?: readonly StateVar[];
}

// ------------------------------------------------------------ serialization

function canonicalize(value: unknown, path: string): unknown {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) throw new RangeError(`Cannot serialize non-finite number at ${path || '/'}`);
    return Object.is(value, -0) ? 0 : value;
  }
  if (Array.isArray(value)) {
    return value.map((v, i) => canonicalize(v === undefined ? null : v, `${path}/${i}`));
  }
  if (value !== null && typeof value === 'object') {
    const src = value as Record<string, unknown>;
    const out: Record<string, unknown> = Object.create(null);
    for (const key of Object.keys(src).sort()) {
      const v = src[key];
      if (v === undefined) continue;
      out[key] = canonicalize(v, `${path}/${escapePointer(key)}`);
    }
    return out;
  }
  return value;
}

/** Canonical JSON: sorted keys, 2-space indent, trailing newline. */
export function serialize(doc: Doc, options: SerializeOptions = {}): string {
  const { selection: _selection, ...persisted } = doc;
  void _selection;
  const file: Record<string, unknown> = {
    assets: (options.assets ?? []).map((a) => ({ ...a })),
    doc: persisted,
    formatVersion: FORMAT_VERSION,
    name: options.name ?? '',
  };
  if (options.stateVars && options.stateVars.length > 0) file.stateVars = options.stateVars.map((v) => ({ ...v }));
  return JSON.stringify(canonicalize(file, ''), null, 2) + '\n';
}

// ------------------------------------------------------------------ parsing

function escapePointer(key: string): string {
  return key.replace(/~/g, '~0').replace(/\//g, '~1');
}

class SchemaError extends Error {
  constructor(
    readonly pointer: string,
    message: string,
  ) {
    super(message);
  }
}

const fail = (pointer: string, message: string): never => {
  throw new SchemaError(pointer, message);
};

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => v !== null && typeof v === 'object' && !Array.isArray(v);

function obj(v: unknown, p: string): Obj {
  return isObj(v) ? v : fail(p, 'expected an object');
}
function arr(v: unknown, p: string): unknown[] {
  return Array.isArray(v) ? v : fail(p, 'expected an array');
}
function num(v: unknown, p: string): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fail(p, 'expected a finite number');
}
function str(v: unknown, p: string): string {
  return typeof v === 'string' ? v : fail(p, 'expected a string');
}
function bool(v: unknown, p: string): boolean {
  return typeof v === 'boolean' ? v : fail(p, 'expected a boolean');
}
function int(v: unknown, p: string): number {
  return Number.isInteger(v) ? (v as number) : fail(p, 'expected an integer');
}
function opt<T>(o: Obj, key: string, p: string, f: (v: unknown, p: string) => T): T | undefined {
  return o[key] === undefined ? undefined : f(o[key], `${p}/${key}`);
}
function req<T>(o: Obj, key: string, p: string, f: (v: unknown, p: string) => T): T {
  if (!(key in o)) return fail(`${p}/${key}`, 'missing required property');
  return f(o[key], `${p}/${key}`);
}
function list<T>(v: unknown, p: string, f: (v: unknown, p: string) => T): T[] {
  return arr(v, p).map((item, i) => f(item, `${p}/${i}`));
}
/** Any JSON value (opaque payloads such as layout, sizing, instance). */
const json = (v: unknown): unknown => v;

const NODE_TYPES = ['frame', 'rect', 'ellipse', 'text', 'path', 'group', 'instance'] as const;

function point(v: unknown, p: string): { x: number; y: number } {
  const o = obj(v, p);
  return { x: req(o, 'x', p, num), y: req(o, 'y', p, num) };
}

function anchor(v: unknown, p: string) {
  const o = obj(v, p);
  const out: { x: number; y: number; hIn?: { x: number; y: number }; hOut?: { x: number; y: number } } = {
    ...point(v, p),
  };
  const hIn = opt(o, 'hIn', p, point);
  const hOut = opt(o, 'hOut', p, point);
  if (hIn) out.hIn = hIn;
  if (hOut) out.hOut = hOut;
  return out;
}

function parseNode(v: unknown, p: string, key: string): Node {
  const o = obj(v, p);
  const id = req(o, 'id', p, str);
  if (id !== key) fail(`${p}/id`, `id "${id}" does not match its key "${key}"`);
  const type = req(o, 'type', p, (x, q) =>
    (NODE_TYPES as readonly unknown[]).includes(x) ? (x as Node['type']) : fail(q, `expected one of ${NODE_TYPES.join(', ')}`),
  );
  const parent = req(o, 'parent', p, (x, q) => (x === null ? null : str(x, q)));
  const node: Node = {
    id,
    type,
    x: req(o, 'x', p, num),
    y: req(o, 'y', p, num),
    width: req(o, 'width', p, num),
    height: req(o, 'height', p, num),
    rotation: req(o, 'rotation', p, num),
    parent,
    children: req(o, 'children', p, (x, q) => list(x, q, str)),
    fills: req(o, 'fills', p, (x, q) =>
      list(x, q, (f, fp) => {
        const fo = obj(f, fp);
        const fill: Node['fills'][number] = { color: req(fo, 'color', fp, str) };
        const opacity = opt(fo, 'opacity', fp, num);
        if (opacity !== undefined) fill.opacity = opacity;
        return fill;
      }),
    ),
    strokes: req(o, 'strokes', p, (x, q) =>
      list(x, q, (s, sp) => {
        const so = obj(s, sp);
        return { color: req(so, 'color', sp, str), width: req(so, 'width', sp, num) };
      }),
    ),
    bindings: req(o, 'bindings', p, (x, q) => {
      const b = obj(x, q);
      const out: Record<string, string> = {};
      for (const k of Object.keys(b)) out[k] = str(b[k], `${q}/${escapePointer(k)}`);
      return out;
    }),
    a11y: req(o, 'a11y', p, (x, q) => {
      const a = obj(x, q);
      const out: Node['a11y'] = {};
      const role = opt(a, 'role', q, str);
      const label = opt(a, 'label', q, str);
      const tabIndex = opt(a, 'tabIndex', q, int);
      if (role !== undefined) out.role = role;
      if (label !== undefined) out.label = label;
      if (tabIndex !== undefined) out.tabIndex = tabIndex;
      return out;
    }),
  };
  const text = opt(o, 'text', p, (x, q) => {
    const t = obj(x, q);
    const out: NonNullable<Node['text']> = { content: req(t, 'content', q, str) };
    const fontSize = opt(t, 'fontSize', q, num);
    const fontFamily = opt(t, 'fontFamily', q, str);
    if (fontSize !== undefined) out.fontSize = fontSize;
    if (fontFamily !== undefined) out.fontFamily = fontFamily;
    return out;
  });
  if (text) node.text = text;
  const path = opt(o, 'path', p, (x, q) => {
    const d = obj(x, q);
    return { anchors: req(d, 'anchors', q, (a, aq) => list(a, aq, anchor)), closed: req(d, 'closed', q, bool) };
  });
  if (path) node.path = path;
  for (const k of ['layout', 'sizing'] as const) {
    if (o[k] !== undefined) node[k] = opt(o, k, p, json);
  }
  const visible = opt(o, 'visible', p, bool);
  if (visible !== undefined) node.visible = visible;
  const state = opt(o, 'state', p, parseStateBinding);
  if (state) node.state = state;
  const instance = opt(o, 'instance', p, parseInstance);
  if (instance) node.instance = instance;
  return node;
}

function parseStateBinding(v: unknown, p: string): NonNullable<Node['state']> {
  const o = obj(v, p);
  const out: NonNullable<Node['state']> = {};
  const input = opt(o, 'input', p, str);
  const text = opt(o, 'text', p, str);
  const toggle = opt(o, 'toggle', p, str);
  const show = opt(o, 'show', p, (x, q) => {
    const s = obj(x, q);
    return { var: req(s, 'var', q, str), value: req(s, 'value', q, bool) };
  });
  if (input !== undefined) out.input = input;
  if (text !== undefined) out.text = text;
  if (toggle !== undefined) out.toggle = toggle;
  if (show) out.show = show;
  return out;
}

function parseStateVar(v: unknown, p: string): StateVar {
  const o = obj(v, p);
  const name = req(o, 'name', p, str);
  const type = req(o, 'type', p, (x, q) =>
    x === 'string' || x === 'number' || x === 'boolean' ? x : fail(q, 'expected "string", "number" or "boolean"'),
  );
  const def = req(o, 'default', p, (x, q) => {
    if (type === 'string') return str(x, q);
    if (type === 'number') return num(x, q);
    return bool(x, q);
  });
  return { name, type, default: def };
}

function parseNodeProps(v: unknown, p: string): NodeProps {
  const o = obj(v, p);
  const out: NodeProps = {};
  for (const k of ['x', 'y', 'width', 'height', 'rotation'] as const) {
    const n = opt(o, k, p, num);
    if (n !== undefined) out[k] = n;
  }
  const visible = opt(o, 'visible', p, bool);
  if (visible !== undefined) out.visible = visible;
  // Remaining structured fields reuse the node parser's shapes via a probe node.
  const probe: Obj = {
    id: 'probe', type: 'rect', x: 0, y: 0, width: 0, height: 0, rotation: 0, parent: null, children: [],
    fills: [], strokes: [], bindings: {}, a11y: {},
  };
  for (const k of ['fills', 'strokes', 'text', 'path', 'bindings', 'a11y'] as const) {
    if (o[k] === undefined) continue;
    const parsed = parseNode({ ...probe, [k]: o[k] }, p, 'probe');
    (out as Record<string, unknown>)[k] = parsed[k];
  }
  return out;
}

function parseOverrides(v: unknown, p: string): Record<string, NodeProps> {
  const o = obj(v, p);
  const out: Record<string, NodeProps> = {};
  for (const k of Object.keys(o)) out[k] = parseNodeProps(o[k], `${p}/${escapePointer(k)}`);
  return out;
}

function parseInstance(v: unknown, p: string): Instance {
  const o = obj(v, p);
  return {
    componentId: req(o, 'componentId', p, str),
    variantId: req(o, 'variantId', p, str),
    overrides: req(o, 'overrides', p, parseOverrides),
    propValues: req(o, 'propValues', p, (x, q) => {
      const b = obj(x, q);
      const out: Record<string, boolean | string> = {};
      for (const k of Object.keys(b)) {
        const val = b[k];
        out[k] = typeof val === 'boolean' ? val : str(val, `${q}/${escapePointer(k)}`);
      }
      return out;
    }),
  };
}

function parseComponent(v: unknown, p: string, key: string, nodes: Record<NodeId, Node>): Component {
  const o = obj(v, p);
  const id = req(o, 'id', p, str);
  if (id !== key) fail(`${p}/id`, `id "${id}" does not match its key "${key}"`);
  const masterNodeId = req(o, 'masterNodeId', p, (x, q) => {
    const s = str(x, q);
    return s in nodes ? s : fail(q, `unknown node "${s}"`);
  });
  const variants = req(o, 'variants', p, (x, q) =>
    list(x, q, (vv, vp): Variant => {
      const vo = obj(vv, vp);
      return {
        id: req(vo, 'id', vp, str),
        name: req(vo, 'name', vp, str),
        overrides: req(vo, 'overrides', vp, parseOverrides),
      };
    }),
  );
  if (variants.length === 0) fail(`${p}/variants`, 'a component needs at least one variant');
  const properties = req(o, 'properties', p, (x, q) =>
    list(x, q, (pv, pp): ComponentProperty => {
      const po = obj(pv, pp);
      const type = req(po, 'type', pp, (t, tq) =>
        t === 'boolean' || t === 'text' || t === 'instance-swap' ? t : fail(tq, 'expected "boolean", "text" or "instance-swap"'),
      );
      const def = req(po, 'default', pp, (d, dq) => (typeof d === 'boolean' || typeof d === 'string' ? d : fail(dq, 'expected a boolean or string')));
      return { name: req(po, 'name', pp, str), type, default: def, targetPath: req(po, 'targetPath', pp, str) };
    }),
  );
  return { id, name: req(o, 'name', p, str), masterNodeId, variants, properties };
}

function validateRelativePath(v: unknown, p: string): string {
  const s = str(v, p);
  if (s === '') return fail(p, 'asset path must not be empty');
  if (s.includes('\\')) return fail(p, 'asset path must use forward slashes');
  if (s.startsWith('/') || /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(s)) {
    return fail(p, 'asset path must be relative to the project file');
  }
  if (s.split('/').some((seg) => seg === '..' || seg === '' || seg === '.')) {
    return fail(p, 'asset path must not contain empty, "." or ".." segments');
  }
  return s;
}

function parseAsset(v: unknown, p: string): AssetRef {
  const o = obj(v, p);
  const path = req(o, 'path', p, validateRelativePath);
  const kind = req(o, 'kind', p, (x, q) => (x === 'webp' || x === 'svg' ? x : fail(q, 'expected "webp" or "svg"')));
  const lower = path.toLowerCase();
  if (!lower.endsWith(`.${kind}`)) fail(`${p}/path`, `asset path must end with .${kind}`);
  return { path, kind };
}

function parseDoc(v: unknown, p: string): Doc {
  const o = obj(v, p);
  const rawNodes = req(o, 'nodes', p, obj);
  const nodes: Record<NodeId, Node> = {};
  for (const key of Object.keys(rawNodes)) {
    nodes[key] = parseNode(rawNodes[key], `${p}/nodes/${escapePointer(key)}`, key);
  }
  const rootOrder = req(o, 'rootOrder', p, (x, q) => list(x, q, str));
  rootOrder.forEach((id, i) => {
    if (!(id in nodes)) fail(`${p}/rootOrder/${i}`, `unknown node "${id}"`);
    else if (nodes[id].parent !== null) fail(`${p}/rootOrder/${i}`, `node "${id}" is not a root node`);
  });
  for (const key of Object.keys(nodes)) {
    const n = nodes[key];
    const np = `${p}/nodes/${escapePointer(key)}`;
    n.children.forEach((c, i) => {
      if (!(c in nodes)) fail(`${np}/children/${i}`, `unknown node "${c}"`);
      else if (nodes[c].parent !== key) fail(`${np}/children/${i}`, `node "${c}" does not name "${key}" as parent`);
    });
    if (n.parent !== null && !(n.parent in nodes)) fail(`${np}/parent`, `unknown node "${n.parent}"`);
    if (n.parent === null && !rootOrder.includes(key)) fail(`${np}/parent`, `root node "${key}" is missing from rootOrder`);
  }
  const components: Record<string, Component> = {};
  if (o.components !== undefined) {
    const rawComps = obj(o.components, `${p}/components`);
    for (const key of Object.keys(rawComps)) {
      components[key] = parseComponent(rawComps[key], `${p}/components/${escapePointer(key)}`, key, nodes);
    }
  }
  return {
    components,
    version: req(o, 'version', p, int),
    nodes,
    rootOrder,
    selection: [],
    nextId: req(o, 'nextId', p, int),
    scratchpad: opt(o, 'scratchpad', p, bool) ?? false,
  };
}

/** Parses a project file, returning the full ProjectFile (name, assets, doc). */
export function parseProject(text: string): Result<ProjectFile, ParseError> {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch (e) {
    return err({ kind: 'invalidJson', pointer: '', message: `Invalid JSON: ${(e as Error).message}` });
  }
  try {
    const root = obj(raw, '');
    const formatVersion = req(root, 'formatVersion', '', int);
    if (formatVersion > FORMAT_VERSION) {
      return err({
        kind: 'unsupportedVersion',
        pointer: '/formatVersion',
        found: formatVersion,
        supported: FORMAT_VERSION,
        message: `This file uses format version ${formatVersion}, but this Studio supports up to version ${FORMAT_VERSION}.`,
      });
    }
    if (formatVersion < 1) fail('/formatVersion', 'format version must be at least 1');
    const name = req(root, 'name', '', str);
    const assets = req(root, 'assets', '', (x, q) => list(x, q, parseAsset));
    const doc = req(root, 'doc', '', parseDoc);
    const stateVars = opt(root, 'stateVars', '', (x, q) => list(x, q, parseStateVar));
    return ok(stateVars ? { formatVersion, name, doc, assets, stateVars } : { formatVersion, name, doc, assets });
  } catch (e) {
    if (e instanceof SchemaError) {
      return err({ kind: 'schema', pointer: e.pointer, message: `${e.pointer || '/'}: ${e.message}` });
    }
    throw e;
  }
}

/** Parses a project file and returns just the document. */
export function parse(text: string): Result<Doc, ParseError> {
  const r = parseProject(text);
  return r.ok ? ok(r.value.doc) : r;
}
