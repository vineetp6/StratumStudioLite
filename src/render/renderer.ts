import type { Doc, Node } from '../core/document';
import { pan, visibleNodes, zoomAt, type Viewport } from '../core/viewport';
import { LruCache } from './tile-cache';

/** Canvas surface that can be drawn to and used as a drawImage source. */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Surface = { width: number; height: number; getContext(type: '2d'): any };

export interface RendererDeps {
  /** Main on-screen canvas. */
  canvas: Surface;
  requestFrame?: (cb: () => void) => number;
  cancelFrame?: (id: number) => void;
  createSurface?: (w: number, h: number) => Surface;
  /** Tile cache memory budget in bytes. Default 128 MiB (Req 19.3). */
  tileBudgetBytes?: number;
}

export const TILE_SIZE = 512;
export const DEFAULT_TILE_BUDGET = 128 * 1024 * 1024;

export class Renderer {
  private doc: Doc;
  private viewport: Viewport;
  private version = 0;
  private pending: number | null = null;
  private dragging: { x: number; y: number } | null = null;
  private readonly raf: (cb: () => void) => number;
  private readonly caf: (id: number) => void;
  private readonly makeSurface: (w: number, h: number) => Surface;
  private readonly tiles: LruCache<Surface>;
  /** Number of frames drawn, and tiles rasterized (useful for tests/metrics). */
  frameCount = 0;
  tileRenders = 0;

  constructor(
    private readonly deps: RendererDeps,
    doc: Doc,
    viewport: Viewport,
  ) {
    this.doc = doc;
    this.viewport = viewport;
    this.raf = deps.requestFrame ?? ((cb) => requestAnimationFrame(cb));
    this.caf = deps.cancelFrame ?? ((id) => cancelAnimationFrame(id));
    this.makeSurface =
      deps.createSurface ??
      ((w, h) => {
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        return c;
      });
    this.tiles = new LruCache<Surface>(deps.tileBudgetBytes ?? DEFAULT_TILE_BUDGET);
  }

  getViewport(): Viewport {
    return this.viewport;
  }

  get tileCache(): LruCache<Surface> {
    return this.tiles;
  }

  setDoc(doc: Doc): void {
    if (doc.nodes !== this.doc.nodes || doc.rootOrder !== this.doc.rootOrder) this.version++;
    this.doc = doc;
    this.invalidate();
  }

  setViewport(v: Viewport): void {
    this.viewport = v;
    this.invalidate();
  }

  /** Schedules one draw on the next frame; repeated calls coalesce (Req 1.5). */
  invalidate(): void {
    if (this.pending !== null) return;
    this.pending = this.raf(() => {
      this.pending = null;
      this.draw();
    });
  }

  dispose(): void {
    if (this.pending !== null) this.caf(this.pending);
    this.pending = null;
    this.tiles.clear();
  }

  // ------------------------------------------------------------------ input

  panBy(dx: number, dy: number): void {
    this.setViewport(pan(this.viewport, dx, dy));
  }

  /** Zooms keeping the world point under the pointer fixed (Req 1.2). */
  zoomAtPoint(factor: number, px: number, py: number): void {
    this.setViewport(zoomAt(this.viewport, factor, px, py));
  }

  pointerDown(x: number, y: number): void {
    this.dragging = { x, y };
  }

  pointerMove(x: number, y: number): void {
    if (!this.dragging) return;
    const dx = x - this.dragging.x;
    const dy = y - this.dragging.y;
    this.dragging = { x, y };
    this.panBy(dx, dy);
  }

  pointerUp(): void {
    this.dragging = null;
  }

  wheel(deltaY: number, px: number, py: number): void {
    this.zoomAtPoint(Math.exp(-deltaY * 0.001), px, py);
  }

  /** Wires DOM pointer and wheel events on the canvas element. Returns a detach function. */
  attachInput(el: HTMLElement): () => void {
    const pos = (e: MouseEvent) => {
      const r = el.getBoundingClientRect();
      return { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const down = (e: PointerEvent) => {
      const p = pos(e);
      this.pointerDown(p.x, p.y);
    };
    const move = (e: PointerEvent) => {
      const p = pos(e);
      this.pointerMove(p.x, p.y);
    };
    const up = () => this.pointerUp();
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = pos(e);
      this.wheel(e.deltaY, p.x, p.y);
    };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', wheel, { passive: false });
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', up);
      el.removeEventListener('wheel', wheel);
    };
  }

  // ---------------------------------------------------------------- drawing

  /** Draws immediately. Normally invoked through invalidate(). */
  draw(): void {
    this.frameCount++;
    const v = this.viewport;
    const ctx = this.deps.canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, v.width, v.height);

    const bucket = Math.pow(2, Math.round(Math.log2(v.scale)));
    const worldTile = TILE_SIZE / bucket;
    const x0 = Math.floor(-v.x / v.scale / worldTile);
    const x1 = Math.floor((v.width - v.x) / v.scale / worldTile);
    const y0 = Math.floor(-v.y / v.scale / worldTile);
    const y1 = Math.floor((v.height - v.y) / v.scale / worldTile);

    for (let ty = y0; ty <= y1; ty++) {
      for (let tx = x0; tx <= x1; tx++) {
        const tile = this.getTile(tx, ty, bucket, worldTile);
        if (!tile) continue;
        const sx = tx * worldTile * v.scale + v.x;
        const sy = ty * worldTile * v.scale + v.y;
        const size = worldTile * v.scale;
        ctx.drawImage(tile, sx, sy, size, size);
      }
    }
  }

  private getTile(tx: number, ty: number, bucket: number, worldTile: number): Surface | null {
    const key = `${tx},${ty},${bucket},${this.version}`;
    const hit = this.tiles.get(key);
    if (hit) return hit;

    const wx = tx * worldTile;
    const wy = ty * worldTile;
    const tileView: Viewport = {
      x: -wx * bucket,
      y: -wy * bucket,
      scale: bucket,
      width: TILE_SIZE,
      height: TILE_SIZE,
    };
    const roots = this.doc.rootOrder.map((id) => this.doc.nodes[id]).filter(Boolean) as Node[];
    const visible = visibleNodes(roots, tileView);
    const surface = this.makeSurface(TILE_SIZE, TILE_SIZE);
    const ctx = surface.getContext('2d');
    ctx.clearRect(0, 0, TILE_SIZE, TILE_SIZE);
    ctx.setTransform(bucket, 0, 0, bucket, tileView.x, tileView.y);
    for (const n of visible) this.drawNode(ctx, n);
    this.tileRenders++;
    this.tiles.set(key, surface, TILE_SIZE * TILE_SIZE * 4);
    return surface;
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private drawNode(ctx: any, n: Node): void {
    if (n.visible === false) return;
    ctx.save();
    ctx.translate(n.x, n.y);
    if (n.rotation) {
      ctx.translate(n.width / 2, n.height / 2);
      ctx.rotate((n.rotation * Math.PI) / 180);
      ctx.translate(-n.width / 2, -n.height / 2);
    }
    this.drawShape(ctx, n);
    for (const id of n.children) {
      const c = this.doc.nodes[id];
      if (c) this.drawNode(ctx, c);
    }
    ctx.restore();
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private drawShape(ctx: any, n: Node): void {
    const outline = () => {
      ctx.beginPath();
      if (n.type === 'ellipse') {
        ctx.ellipse(n.width / 2, n.height / 2, n.width / 2, n.height / 2, 0, 0, Math.PI * 2);
      } else if (n.type === 'path' && n.path) {
        const a = n.path.anchors;
        if (a.length) {
          ctx.moveTo(a[0].x, a[0].y);
          const seg = (p: (typeof a)[number], q: (typeof a)[number]) => {
            if (p.hOut || q.hIn) {
              // Handles are absolute points (same convention as pathToSvgD and the Pen_Tool).
              const o = p.hOut ?? p;
              const i = q.hIn ?? q;
              ctx.bezierCurveTo(o.x, o.y, i.x, i.y, q.x, q.y);
            } else ctx.lineTo(q.x, q.y);
          };
          for (let i = 1; i < a.length; i++) seg(a[i - 1], a[i]);
          if (n.path.closed) {
            if (a.length > 1) seg(a[a.length - 1], a[0]);
            ctx.closePath();
          }
        }
      } else {
        ctx.rect(0, 0, n.width, n.height);
      }
    };

    if (n.type === 'text') {
      const t = n.text;
      if (!t) return;
      ctx.font = `${t.fontSize ?? 16}px ${t.fontFamily ?? 'sans-serif'}`;
      ctx.textBaseline = 'top';
      for (const f of n.fills) {
        ctx.globalAlpha = f.opacity ?? 1;
        ctx.fillStyle = f.color;
        ctx.fillText(t.content, 0, 0);
      }
      ctx.globalAlpha = 1;
      return;
    }
    if (n.type === 'group' || n.type === 'instance') return;

    for (const f of n.fills) {
      outline();
      ctx.globalAlpha = f.opacity ?? 1;
      ctx.fillStyle = f.color;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (const s of n.strokes) {
      outline();
      ctx.strokeStyle = s.color;
      ctx.lineWidth = s.width;
      ctx.stroke();
    }
  }
}
