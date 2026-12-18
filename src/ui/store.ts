/**
 * Editor app store: document, history, viewport, tool, tokens and state
 * variables. Framework-free (plain subscribe/getState) so it can be unit
 * tested in Node. The pure derivation of what the canvas shows lives here too:
 *
 *   authoring doc --bindings--> layout --> toolDoc   (hit testing, overlays)
 *                          \--> instances expanded --> layout --> renderDoc
 *
 * Selection is kept outside the undo history, so clicking never creates an
 * undo step.
 */
import {
  createDoc,
  deleteNodes,
  duplicateNodes,
  groupNodes,
  reorderNodes,
  select,
  toggleScratchpad,
  ungroupNodes,
  type Doc,
  type NodeId,
  type ReorderOp,
  type SelectMode,
} from '../core/document';
import { History } from '../core/history';
import { computeLayout, IncrementalLayout } from '../core/layout';
import { parseProject, serialize } from '../core/serializer';
import { err, ok, type Result } from '../core/result';
import type { StateVar } from '../core/state-vars';
import { applyBindings, setActiveMode as setTokenMode, type ModeId, type TokenSet } from '../core/tokens';
import type { Viewport } from '../core/viewport';
import { MAX_SCALE, MIN_SCALE } from '../core/viewport';
import { absoluteBounds } from '../tools/shape';
import { moveNodes } from '../tools/select';
import { applyPlacements, expandInstances, hasInstances, mergeGeometry, sampleDoc, starterTokens } from './ops';

export type ToolId = 'select' | 'rect' | 'ellipse' | 'frame' | 'text' | 'pen';

export interface Notice {
  id: number;
  kind: 'info' | 'error';
  message: string;
}

export interface Derived {
  /** Authoring doc with layout geometry applied. Tools hit-test and measure against this. */
  toolDoc: Doc;
  /** What the canvas draws: bindings resolved, instances expanded, layout applied. */
  renderDoc: Doc;
}

export interface AppState {
  doc: Doc;
  derived: Derived;
  tool: ToolId;
  viewport: Viewport;
  tokens: TokenSet;
  stateVars: StateVar[];
  fileName: string;
  canUndo: boolean;
  canRedo: boolean;
  /** Bumped on every content change (document, tokens, state variables). */
  revision: number;
  showTabOrder: boolean;
  notices: Notice[];
}

export const COALESCE_MS = 600;
export const NOTICE_MS = 5000;

const sameContent = (a: Doc, b: Doc): boolean =>
  a.nodes === b.nodes &&
  a.rootOrder === b.rootOrder &&
  a.components === b.components &&
  a.scratchpad === b.scratchpad &&
  a.nextId === b.nextId;

export function clampScale(s: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, s));
}

/** Viewport that centers the roots of `doc` inside width x height with a margin. */
export function fitViewport(doc: Doc, v: Viewport, margin = 48): Viewport {
  if (doc.rootOrder.length === 0) return { ...v, x: margin, y: margin, scale: 1 };
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const id of doc.rootOrder) {
    const b = absoluteBounds(doc, id);
    minX = Math.min(minX, b.x);
    minY = Math.min(minY, b.y);
    maxX = Math.max(maxX, b.x + b.width);
    maxY = Math.max(maxY, b.y + b.height);
  }
  const bw = Math.max(1, maxX - minX);
  const bh = Math.max(1, maxY - minY);
  const scale = clampScale(Math.min((v.width - margin * 2) / bw, (v.height - margin * 2) / bh, 2));
  return {
    ...v,
    scale,
    x: (v.width - bw * scale) / 2 - minX * scale,
    y: (v.height - bh * scale) / 2 - minY * scale,
  };
}

export interface StoreInit {
  doc?: Doc;
  tokens?: TokenSet;
  stateVars?: StateVar[];
  fileName?: string;
}

export class AppStore {
  private history: History;
  private selection: NodeId[] = [];
  private docCache: Doc;
  private cacheBase: Doc;
  private listeners = new Set<() => void>();
  private layout = new IncrementalLayout();
  private derivedKey: unknown[] = [];
  private derivedBase: { toolDoc: Doc; renderDoc: Doc } | null = null;
  private coalesce: { key: string; timer: ReturnType<typeof setTimeout> } | null = null;
  private noticeId = 0;
  private state: AppState;

  constructor(init: StoreInit = {}) {
    const doc = init.doc ?? sampleDoc();
    this.history = new History(doc);
    this.docCache = doc;
    this.cacheBase = doc;
    this.selection = doc.selection;
    this.state = {
      doc,
      derived: { toolDoc: doc, renderDoc: doc },
      tool: 'select',
      viewport: { x: 48, y: 48, scale: 1, width: 800, height: 600 },
      tokens: init.tokens ?? starterTokens(),
      stateVars: init.stateVars ?? [],
      fileName: init.fileName ?? 'Untitled',
      canUndo: false,
      canRedo: false,
      revision: 0,
      showTabOrder: false,
      notices: [],
    };
    this.publish();
  }

  // ------------------------------------------------------------ plumbing

  getState = (): AppState => this.state;

  subscribe = (fn: () => void): (() => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };

  /** Authoring doc including the current selection. */
  get doc(): Doc {
    return this.state.doc;
  }

  private currentDoc(): Doc {
    const base = this.history.doc;
    if (this.cacheBase !== base || this.docCache.selection !== this.selection) {
      this.cacheBase = base;
      this.docCache = { ...base, selection: this.selection };
    }
    return this.docCache;
  }

  private computeDerived(doc: Doc, tokens: TokenSet): Derived {
    const key = [doc.nodes, doc.rootOrder, doc.scratchpad, doc.components, tokens];
    if (!this.derivedBase || key.some((k, i) => k !== this.derivedKey[i])) {
      const bound = applyBindings(doc, tokens);
      const placements = this.layout.update(bound);
      const toolDoc = applyPlacements(doc, placements);
      let renderDoc: Doc;
      if (hasInstances(doc)) {
        const expanded = expandInstances(bound);
        renderDoc = applyPlacements(expanded, computeLayout(expanded));
      } else {
        renderDoc = applyPlacements(bound, placements);
      }
      this.derivedBase = { toolDoc, renderDoc };
      this.derivedKey = key;
    }
    const { toolDoc, renderDoc } = this.derivedBase;
    const sel = doc.selection;
    return {
      toolDoc: toolDoc.selection === sel ? toolDoc : { ...toolDoc, selection: sel },
      renderDoc: renderDoc.selection === sel ? renderDoc : { ...renderDoc, selection: sel },
    };
  }

  private publish(patch: Partial<AppState> = {}): void {
    const doc = this.currentDoc();
    const next = { ...this.state, ...patch };
    const derived =
      this.derivedBase !== null && doc === this.state.doc && next.tokens === this.state.tokens ? this.state.derived : this.computeDerived(doc, next.tokens);
    this.state = {
      ...next,
      doc,
      derived,
      canUndo: this.history.canUndo || this.coalesce !== null,
      canRedo: this.history.canRedo,
    };
    for (const fn of [...this.listeners]) fn();
  }

  private touch(): Partial<AppState> {
    return { revision: this.state.revision + 1 };
  }

  private validSelection(ids: readonly NodeId[], doc: Doc): NodeId[] {
    return ids.filter((id) => id in doc.nodes);
  }

  // ------------------------------------------------------- simple setters

  setTool(tool: ToolId): void {
    if (tool !== this.state.tool) this.publish({ tool });
  }

  setViewport(viewport: Viewport): void {
    this.publish({ viewport });
  }

  /** Updates the viewport's pixel size (container resize) without moving the origin. */
  resizeViewport(width: number, height: number): void {
    const v = this.state.viewport;
    if (v.width === width && v.height === height) return;
    this.publish({ viewport: { ...v, width, height } });
  }

  setShowTabOrder(on: boolean): void {
    this.publish({ showTabOrder: on });
  }

  zoomTo(scale: number, px?: number, py?: number): void {
    const v = this.state.viewport;
    const s = clampScale(scale);
    const cx = px ?? v.width / 2;
    const cy = py ?? v.height / 2;
    const r = s / v.scale;
    this.publish({ viewport: { ...v, scale: s, x: cx - (cx - v.x) * r, y: cy - (cy - v.y) * r } });
  }

  resetZoom(): void {
    this.zoomTo(1);
  }

  fit(): void {
    this.publish({ viewport: fitViewport(this.state.derived.toolDoc, this.state.viewport) });
  }

  notify(kind: Notice['kind'], message: string): void {
    const id = ++this.noticeId;
    this.publish({ notices: [...this.state.notices.slice(-3), { id, kind, message }] });
    if (kind === 'info') {
      const t = setTimeout(() => this.dismissNotice(id), NOTICE_MS);
      (t as { unref?: () => void }).unref?.();
    }
  }

  dismissNotice(id: number): void {
    if (this.state.notices.some((n) => n.id === id)) {
      this.publish({ notices: this.state.notices.filter((n) => n.id !== id) });
    }
  }

  // ----------------------------------------------------------- selection

  setSelection(ids: readonly NodeId[], mode: SelectMode = 'replace'): void {
    this.selection = select(this.currentDoc(), ids, mode).selection;
    this.publish();
  }

  // -------------------------------------------------------------- history

  /** Records `next` as one undo step. Selection-only changes are not recorded. */
  commit(label: string, next: Doc): void {
    const cur = this.history.doc;
    if (sameContent(cur, next)) {
      this.selection = this.validSelection(next.selection, cur);
      this.publish();
      return;
    }
    this.history.commit(label, next);
    this.selection = this.validSelection(next.selection, next);
    this.publish(this.touch());
  }

  /** Like commit, but edits with the same key within COALESCE_MS share one undo step. */
  edit(key: string, next: Doc): void {
    if (this.coalesce && this.coalesce.key !== key) this.flushCoalesce();
    if (!this.coalesce) this.history.beginGesture();
    else clearTimeout(this.coalesce.timer);
    const timer = setTimeout(() => {
      this.flushCoalesce();
      this.publish();
    }, COALESCE_MS);
    this.coalesce = { key, timer };
    this.commit(key, next);
  }

  private flushCoalesce(): void {
    if (!this.coalesce) return;
    clearTimeout(this.coalesce.timer);
    this.coalesce = null;
    this.history.endGesture();
  }

  beginGesture(): void {
    this.flushCoalesce();
    this.history.beginGesture();
  }

  endGesture(): void {
    this.history.endGesture();
    this.publish();
  }

  /** Runs a tool result (computed on toolDoc) back into the authoring doc. */
  commitToolResult(label: string, result: Doc): void {
    this.commit(label, mergeGeometry(this.currentDoc(), this.state.derived.toolDoc, result));
  }

  undo(): void {
    this.flushCoalesce();
    const d = this.history.undo();
    if (!d) return this.publish();
    this.selection = this.validSelection(this.selection, d);
    this.publish(this.touch());
  }

  redo(): void {
    this.flushCoalesce();
    const d = this.history.redo();
    if (!d) return this.publish();
    this.selection = this.validSelection(this.selection, d);
    this.publish(this.touch());
  }

  // -------------------------------------------------------------- actions

  deleteSelection(): void {
    const d = this.currentDoc();
    if (d.selection.length > 0) this.commit('Delete', deleteNodes(d, d.selection));
  }

  duplicateSelection(): void {
    const d = this.currentDoc();
    if (d.selection.length === 0) return;
    const dup = duplicateNodes(d, d.selection);
    this.commit('Duplicate', moveNodes(dup, dup.selection, 16, 16));
  }

  groupSelection(): void {
    const d = this.currentDoc();
    if (d.selection.length === 0) return;
    const g = groupNodes(d, d.selection);
    if (g === d) this.notify('info', 'Select nodes with the same parent to group them.');
    else this.commit('Group', g);
  }

  ungroupSelection(): void {
    const d = this.currentDoc();
    this.commit('Ungroup', ungroupNodes(d, d.selection));
  }

  reorder(ids: readonly NodeId[], op: ReorderOp): void {
    this.commit('Reorder', reorderNodes(this.currentDoc(), ids, op));
  }

  toggleScratchpad(): void {
    this.commit('Toggle scratchpad', toggleScratchpad(this.currentDoc()));
  }

  // --------------------------------------------- tokens and state variables

  setTokens(tokens: TokenSet): void {
    this.publish({ tokens, ...this.touch() });
  }

  setActiveMode(mode: ModeId): void {
    const r = setTokenMode(this.state.tokens, mode);
    if (r.ok) this.setTokens(r.value);
  }

  setStateVars(stateVars: StateVar[]): void {
    this.publish({ stateVars, ...this.touch() });
  }

  // ------------------------------------------------------------- projects

  private replaceDocument(doc: Doc, fileName: string, stateVars: StateVar[]): void {
    this.flushCoalesce();
    this.history = new History(doc);
    this.selection = [];
    this.derivedBase = null;
    this.layout = new IncrementalLayout();
    this.publish({ fileName, stateVars, ...this.touch() });
    this.fit();
  }

  newDocument(): void {
    this.replaceDocument(createDoc(), 'Untitled', []);
    this.setTool('select');
  }

  /** Parses and opens project text. On failure the current document is untouched. */
  openProject(text: string, fileName: string): Result<true, string> {
    const r = parseProject(text);
    if (!r.ok) {
      const message = r.error.message;
      this.notify('error', `Could not open ${fileName}: ${message}`);
      return err(message);
    }
    this.replaceDocument(r.value.doc, r.value.name || fileName.replace(/\.(stratum\.)?json$/i, ''), r.value.stateVars ?? []);
    return ok(true);
  }

  serializeProject(): string {
    return serialize(this.currentDoc(), { name: this.state.fileName, stateVars: this.state.stateVars });
  }
}
