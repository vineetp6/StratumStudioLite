import { useEffect, useRef, useState } from 'preact/hooks';
import type { JSX } from 'preact';
import type { NodeId, PathData } from '../core/document';
import { pathToSvgD } from '../core/path';
import type { Guide, Rect } from '../core/geometry';
import { flexConfigOf } from '../core/layout/incremental';
import type { GridConfig } from '../core/layout/grid';
import { pan, screenToWorld, zoomAt, type Point, type Viewport } from '../core/viewport';
import { buildFlexOverlay, buildGridOverlay } from '../render/spacing-overlay';
import { Renderer } from '../render/renderer';
import {
  createSelectTool,
  createShapeTool,
  type PointerTool,
} from '../tools';
import { penFinish, penInitial, penPointerDown, penPointerMove, penPointerUp, type PenState } from '../tools/pen';
import { absoluteBounds, absoluteOrigin, createShapeFromDrag, createTextAt, type ShapeType } from '../tools/shape';
import { isTypingTarget } from './hooks';
import { createPathNode, setNodeRect } from './ops';
import { SpacingOverlay } from './SpacingOverlay';
import type { AppState, AppStore } from './store';
import { TabOrderOverlay } from './TabOrderOverlay';

type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w';
const HANDLES: { id: Handle; fx: number; fy: number; cursor: string }[] = [
  { id: 'nw', fx: 0, fy: 0, cursor: 'nwse-resize' },
  { id: 'n', fx: 0.5, fy: 0, cursor: 'ns-resize' },
  { id: 'ne', fx: 1, fy: 0, cursor: 'nesw-resize' },
  { id: 'e', fx: 1, fy: 0.5, cursor: 'ew-resize' },
  { id: 'se', fx: 1, fy: 1, cursor: 'nwse-resize' },
  { id: 's', fx: 0.5, fy: 1, cursor: 'ns-resize' },
  { id: 'sw', fx: 0, fy: 1, cursor: 'nesw-resize' },
  { id: 'w', fx: 0, fy: 0.5, cursor: 'ew-resize' },
];

type Gesture =
  | { kind: 'pan'; x: number; y: number }
  | { kind: 'select'; tool: PointerTool; start: Point; moved: boolean }
  | { kind: 'shape'; type: ShapeType; tool: PointerTool; start: Point; moved: boolean }
  | { kind: 'resize'; id: NodeId; handle: Handle; orig: Rect; parent: Point }
  | { kind: 'text'; at: Point }
  | { kind: 'pen' };

const DEFAULT_SIZE: Record<ShapeType, number> = { rect: 100, ellipse: 100, frame: 200 };
const DEAD_ZONE = 3;

function docHasGridLayout(l: unknown): l is GridConfig {
  return typeof l === 'object' && l !== null && 'columns' in l && 'rows' in l;
}

/** Top-left corner and size on screen for a world-space rectangle. */
function toScreen(v: Viewport, r: Rect): Rect {
  return { x: r.x * v.scale + v.x, y: r.y * v.scale + v.y, width: r.width * v.scale, height: r.height * v.scale };
}

export function CanvasView({ store, state }: { store: AppStore; state: AppState }) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const rendererRef = useRef<Renderer | null>(null);
  const gesture = useRef<Gesture | null>(null);
  const space = useRef(false);
  const penRef = useRef<PenState>(penInitial());
  const textActive = useRef(false);

  const [preview, setPreview] = useState<Rect | null>(null);
  const [guides, setGuides] = useState<Guide[]>([]);
  const [pen, setPenState] = useState<PenState>(penInitial());
  const [textEdit, setTextEdit] = useState<{ sx: number; sy: number; at: Point } | null>(null);
  const [spaceDown, setSpaceDown] = useState(false);
  const textInput = useRef<HTMLInputElement>(null);

  const { viewport: v, derived, tool } = state;
  const toolDoc = derived.toolDoc;

  const setPen = (s: PenState) => {
    penRef.current = s;
    setPenState(s);
  };

  // ------------------------------------------------------------ rendering

  useEffect(() => {
    const canvas = canvasRef.current as HTMLCanvasElement;
    const r = new Renderer({ canvas }, store.getState().derived.renderDoc, store.getState().viewport);
    rendererRef.current = r;
    return () => {
      r.dispose();
      rendererRef.current = null;
    };
  }, [store]);

  const dpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1;
  useEffect(() => {
    const canvas = canvasRef.current;
    const r = rendererRef.current;
    if (!canvas || !r) return;
    const w = Math.max(1, Math.round(v.width * dpr));
    const h = Math.max(1, Math.round(v.height * dpr));
    if (canvas.width !== w) canvas.width = w;
    if (canvas.height !== h) canvas.height = h;
    // The renderer works in device pixels, so crisp output on HiDPI screens.
    r.setViewport({ x: v.x * dpr, y: v.y * dpr, scale: v.scale * dpr, width: w, height: h });
  }, [v, dpr]);

  useEffect(() => {
    rendererRef.current?.setDoc(derived.renderDoc);
  }, [derived.renderDoc]);

  // Size the viewport to the container.
  useEffect(() => {
    const el = containerRef.current as HTMLDivElement;
    const apply = () => store.resizeViewport(Math.max(1, Math.floor(el.clientWidth)), Math.max(1, Math.floor(el.clientHeight)));
    apply();
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => ro.disconnect();
  }, [store]);

  // Wheel zoom at the pointer (non-passive so the page does not scroll).
  useEffect(() => {
    const el = containerRef.current as HTMLDivElement;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const b = el.getBoundingClientRect();
      store.setViewport(zoomAt(store.getState().viewport, Math.exp(-e.deltaY * 0.001), e.clientX - b.left, e.clientY - b.top));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [store]);

  // ------------------------------------------------------------- keyboard

  const finishPen = (returnToSelect: boolean) => {
    const { path } = penFinish(penRef.current);
    setPen(penInitial());
    if (path) store.commitToolResult('Draw path', createPathNode(store.getState().derived.toolDoc, path));
    if (returnToSelect) store.setTool('select');
  };

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (isTypingTarget(e.target)) return;
      if (e.code === 'Space') {
        space.current = true;
        setSpaceDown(true);
        e.preventDefault();
      } else if (store.getState().tool === 'pen' && (e.key === 'Enter' || e.key === 'Escape')) {
        e.preventDefault();
        finishPen(true);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (e.code === 'Space') {
        space.current = false;
        setSpaceDown(false);
      }
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [store]);

  // Leaving the pen tool commits what was drawn.
  useEffect(() => {
    if (tool !== 'pen' && penRef.current.anchors.length > 0) finishPen(false);
  }, [tool]);

  useEffect(() => {
    if (textEdit) textInput.current?.focus();
  }, [textEdit]);

  // -------------------------------------------------------------- pointer

  const screenPoint = (e: { clientX: number; clientY: number }): Point => {
    const b = (containerRef.current as HTMLDivElement).getBoundingClientRect();
    return { x: e.clientX - b.left, y: e.clientY - b.top };
  };
  const worldPoint = (sp: Point): Point => screenToWorld(store.getState().viewport, sp);

  const onPointerDown = (e: PointerEvent) => {
    const el = containerRef.current as HTMLDivElement;
    const st = store.getState();
    const sp = screenPoint(e);
    if (e.button === 1 || (e.button === 0 && space.current)) {
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      gesture.current = { kind: 'pan', x: sp.x, y: sp.y };
      return;
    }
    if (e.button !== 0 || textEdit) return;
    const p = worldPoint(sp);
    el.setPointerCapture(e.pointerId);
    const snap = { threshold: 6 / st.viewport.scale };
    switch (st.tool) {
      case 'select': {
        const t = createSelectTool(snap);
        store.beginGesture();
        store.commitToolResult('Select', t.down(st.derived.toolDoc, p, e.shiftKey).doc);
        gesture.current = { kind: 'select', tool: t, start: sp, moved: false };
        break;
      }
      case 'rect':
      case 'ellipse':
      case 'frame': {
        const t = createShapeTool(st.tool, snap);
        t.down(st.derived.toolDoc, p);
        gesture.current = { kind: 'shape', type: st.tool, tool: t, start: sp, moved: false };
        break;
      }
      case 'text':
        gesture.current = { kind: 'text', at: p };
        break;
      case 'pen': {
        gesture.current = { kind: 'pen' };
        const next = penPointerDown(penRef.current, p, 6 / st.viewport.scale);
        setPen(next);
        if (next.phase === 'closed') {
          gesture.current = null;
          finishPen(true);
        }
        break;
      }
    }
  };

  const onPointerMove = (e: PointerEvent) => {
    const g = gesture.current;
    if (!g) return;
    const st = store.getState();
    const sp = screenPoint(e);
    if (g.kind === 'pan') {
      store.setViewport(pan(st.viewport, sp.x - g.x, sp.y - g.y));
      g.x = sp.x;
      g.y = sp.y;
      return;
    }
    const p = worldPoint(sp);
    if (g.kind === 'select' || g.kind === 'shape') {
      if (!g.moved && Math.hypot(sp.x - g.start.x, sp.y - g.start.y) < DEAD_ZONE) return;
      g.moved = true;
      const r = g.tool.move(st.derived.toolDoc, p);
      setPreview(r.preview);
      setGuides(r.guides);
      if (g.kind === 'select' && r.doc !== st.derived.toolDoc) store.commitToolResult('Move', r.doc);
    } else if (g.kind === 'resize') {
      const { orig, handle } = g;
      let x = orig.x;
      let y = orig.y;
      let w = orig.width;
      let h = orig.height;
      if (handle.includes('e')) w = Math.max(1, p.x - orig.x);
      if (handle.includes('s')) h = Math.max(1, p.y - orig.y);
      if (handle.includes('w')) {
        x = Math.min(p.x, orig.x + orig.width - 1);
        w = orig.x + orig.width - x;
      }
      if (handle.includes('n')) {
        y = Math.min(p.y, orig.y + orig.height - 1);
        h = orig.y + orig.height - y;
      }
      store.commit('Resize', setNodeRect(store.doc, g.id, { x: x - g.parent.x, y: y - g.parent.y, width: w, height: h }));
    } else if (g.kind === 'pen') {
      setPen(penPointerMove(penRef.current, p));
    }
  };

  const endPointer = (e: PointerEvent, cancelled: boolean) => {
    const g = gesture.current;
    gesture.current = null;
    if (!g) return;
    const el = containerRef.current as HTMLDivElement;
    if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
    const st = store.getState();
    const p = worldPoint(screenPoint(e));
    switch (g.kind) {
      case 'select':
        if (g.moved && !cancelled) store.commitToolResult('Move', g.tool.up(st.derived.toolDoc, p).doc);
        setPreview(null);
        setGuides([]);
        store.endGesture();
        break;
      case 'shape': {
        if (!cancelled) {
          const d = st.derived.toolDoc;
          const size = DEFAULT_SIZE[g.type];
          const next = g.moved
            ? g.tool.up(d, p).doc
            : createShapeFromDrag(d, g.type, worldPoint(g.start), { x: worldPoint(g.start).x + size, y: worldPoint(g.start).y + size });
          store.commitToolResult(`Create ${g.type}`, next);
        }
        setPreview(null);
        store.setTool('select');
        break;
      }
      case 'resize':
        store.endGesture();
        break;
      case 'text':
        if (!cancelled) {
          textActive.current = true;
          const vp = st.viewport;
          setTextEdit({ sx: g.at.x * vp.scale + vp.x, sy: g.at.y * vp.scale + vp.y, at: g.at });
        }
        break;
      case 'pen':
        setPen(penPointerUp(penRef.current));
        break;
    }
  };

  const onHandleDown = (e: PointerEvent, handle: Handle) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    const id = store.doc.selection[0];
    const d = store.getState().derived.toolDoc;
    const n = d.nodes[id];
    if (!n) return;
    const o = absoluteOrigin(d, id);
    (containerRef.current as HTMLDivElement).setPointerCapture(e.pointerId);
    store.beginGesture();
    gesture.current = { kind: 'resize', id, handle, orig: absoluteBounds(d, id), parent: { x: o.x - n.x, y: o.y - n.y } };
  };

  const finishText = (commit: boolean) => {
    if (!textActive.current || !textEdit) return;
    textActive.current = false;
    const value = (textInput.current?.value ?? '').trim();
    setTextEdit(null);
    if (commit && value) {
      store.commitToolResult('Add text', createTextAt(store.getState().derived.toolDoc, textEdit.at, value));
    }
    store.setTool('select');
  };

  const onDblClick = () => {
    if (tool !== 'pen') return;
    const s = penRef.current;
    // The second click of a double-click placed a duplicate anchor.
    penRef.current = { ...s, anchors: s.anchors.slice(0, -1) };
    finishPen(true);
  };

  // --------------------------------------------------------------- overlay

  const selected = toolDoc.selection.filter((id) => id in toolDoc.nodes);
  const selBounds = selected.map((id) => ({ id, r: toScreen(v, absoluteBounds(toolDoc, id)) }));
  const single = selected.length === 1 ? toolDoc.nodes[selected[0]] : undefined;

  let spacing: JSX.Element | null = null;
  if (single && single.type === 'frame' && !toolDoc.scratchpad) {
    const frame = { width: single.width, height: single.height };
    const kids = single.children.map((id) => toolDoc.nodes[id]).filter(Boolean);
    const flex = flexConfigOf(single);
    const o = toScreen(v, absoluteBounds(toolDoc, single.id));
    if (flex) {
      const data = buildFlexOverlay(
        { ...frame, layout: flex },
        kids.map((k) => ({ id: k.id, width: k.width, height: k.height, sizing: k.sizing as never })),
      );
      spacing = <SpacingOverlay data={data} x={o.x} y={o.y} width={o.width} height={o.height} zoom={v.scale} />;
    } else if (docHasGridLayout(single.layout)) {
      spacing = (
        <SpacingOverlay
          data={buildGridOverlay({ ...frame, layout: single.layout })}
          x={o.x}
          y={o.y}
          width={o.width}
          height={o.height}
          zoom={v.scale}
        />
      );
    }
  }

  const previewScreen = preview ? toScreen(v, preview) : null;
  const gridSize = 16 * v.scale;
  const cursor = spaceDown ? 'grab' : tool === 'select' ? 'default' : tool === 'text' ? 'text' : 'crosshair';
  const penPath: PathData = { anchors: pen.anchors, closed: pen.closed };

  return (
    <div
      ref={containerRef}
      class="relative h-full w-full touch-none select-none overflow-hidden bg-stone-100"
      style={{
        cursor,
        backgroundImage: gridSize >= 6 ? 'radial-gradient(circle, #c7cbd1 1px, transparent 1.2px)' : 'none',
        backgroundSize: `${gridSize}px ${gridSize}px`,
        backgroundPosition: `${v.x}px ${v.y}px`,
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => endPointer(e, false)}
      onPointerCancel={(e) => endPointer(e, true)}
      onDblClick={onDblClick}
      onContextMenu={(e) => e.preventDefault()}
      data-testid="canvas-view"
    >
      <canvas ref={canvasRef} class="absolute left-0 top-0" style={{ width: `${v.width}px`, height: `${v.height}px` }} />

      {state.showTabOrder && (
        <div class="pointer-events-none absolute" style={{ left: `${v.x}px`, top: `${v.y}px` }}>
          <TabOrderOverlay doc={toolDoc} zoom={v.scale} />
        </div>
      )}
      {spacing}

      <svg class="pointer-events-none absolute inset-0 h-full w-full overflow-visible" aria-hidden="true">
        {guides.map((g, i) =>
          g.axis === 'x' ? (
            <line key={i} x1={g.position * v.scale + v.x} x2={g.position * v.scale + v.x} y1={0} y2={v.height} stroke="#ec4899" stroke-width="1" />
          ) : (
            <line key={i} x1={0} x2={v.width} y1={g.position * v.scale + v.y} y2={g.position * v.scale + v.y} stroke="#ec4899" stroke-width="1" />
          ),
        )}
        {selBounds.map(({ id, r }) => (
          <rect key={id} x={r.x} y={r.y} width={r.width} height={r.height} fill="none" stroke="#2563eb" stroke-width="1.5" />
        ))}
        {previewScreen && (
          <rect
            x={previewScreen.x}
            y={previewScreen.y}
            width={previewScreen.width}
            height={previewScreen.height}
            fill="rgba(37,99,235,0.08)"
            stroke="#2563eb"
            stroke-dasharray="4 3"
          />
        )}
        {pen.anchors.length > 0 && (
          <g>
            <g transform={`translate(${v.x} ${v.y}) scale(${v.scale})`}>
              <path d={pathToSvgD(penPath)} fill="none" stroke="#2563eb" stroke-width="2" vector-effect="non-scaling-stroke" />
            </g>
            {pen.anchors.map((a, i) => (
              <circle key={i} cx={a.x * v.scale + v.x} cy={a.y * v.scale + v.y} r={4} fill={i === 0 ? '#2563eb' : '#fff'} stroke="#2563eb" stroke-width="1.5" />
            ))}
          </g>
        )}
      </svg>

      {single && tool === 'select' && selBounds.length === 1 && (
        <svg class="absolute inset-0 h-full w-full overflow-visible" style={{ pointerEvents: 'none' }}>
          {HANDLES.map((h) => {
            const r = selBounds[0].r;
            return (
              <rect
                key={h.id}
                x={r.x + r.width * h.fx - 4}
                y={r.y + r.height * h.fy - 4}
                width={8}
                height={8}
                fill="#fff"
                stroke="#2563eb"
                stroke-width="1.5"
                style={{ pointerEvents: 'all', cursor: h.cursor }}
                onPointerDown={(e) => onHandleDown(e as PointerEvent, h.id)}
                data-handle={h.id}
              />
            );
          })}
        </svg>
      )}

      {textEdit && (
        <input
          ref={textInput}
          type="text"
          aria-label="Text content"
          placeholder="Type text, press Enter"
          class="absolute w-48 rounded border border-blue-500 bg-white px-1 py-0.5 text-sm shadow"
          style={{ left: `${textEdit.sx}px`, top: `${textEdit.sy}px` }}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter') finishText(true);
            else if (e.key === 'Escape') finishText(false);
          }}
          onBlur={() => finishText(true)}
        />
      )}
    </div>
  );
}
