import { describe, expect, it } from 'vitest';
import { addNode, createDoc, createNode } from '../core/document';
import type { Viewport } from '../core/viewport';
import { Renderer, type Surface } from './renderer';
import { LruCache } from './tile-cache';

function fakeCtx() {
  const calls: string[] = [];
  return new Proxy(
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    { calls } as any,
    {
      get(t, p: string) {
        if (p === 'calls') return calls;
        if (p in t) return t[p];
        return () => {
          calls.push(p);
        };
      },
      set(t, p: string, v) {
        t[p] = v;
        return true;
      },
    },
  );
}
function fakeSurface(): Surface {
  const ctx = fakeCtx();
  return { width: 0, height: 0, getContext: () => ctx };
}

function setup(budget?: number) {
  const queue: (() => void)[] = [];
  const main = fakeSurface();
  const viewport: Viewport = { x: 0, y: 0, scale: 1, width: 600, height: 400 };
  let doc = createDoc();
  const rect = createNode('n1', 'rect', {
    x: 10,
    y: 10,
    width: 50,
    height: 50,
    fills: [{ color: '#f00' }],
  });
  doc = addNode(doc, rect);
  const r = new Renderer(
    {
      canvas: main,
      requestFrame: (cb) => queue.push(cb),
      cancelFrame: () => {},
      createSurface: fakeSurface,
      tileBudgetBytes: budget,
    },
    doc,
    viewport,
  );
  const flush = () => queue.splice(0).forEach((cb) => cb());
  return { r, queue, flush, main };
}

describe('Renderer', () => {
  it('coalesces many invalidate calls into one rAF draw', () => {
    const { r, queue, flush } = setup();
    r.invalidate();
    r.invalidate();
    r.invalidate();
    expect(queue.length).toBe(1);
    flush();
    expect(r.frameCount).toBe(1);
    r.invalidate();
    expect(queue.length).toBe(1);
  });

  it('reuses cached tiles on redraw and re-rasterizes after doc change', () => {
    const { r, flush } = setup();
    r.invalidate();
    flush();
    const first = r.tileRenders;
    expect(first).toBeGreaterThan(0);
    r.invalidate();
    flush();
    expect(r.tileRenders).toBe(first);
    r.panBy(5, 5);
    flush();
    expect(r.tileRenders).toBeGreaterThanOrEqual(first);
    r.setDoc({ ...createDoc(), nodes: {}, rootOrder: [] });
    flush();
    expect(r.tileRenders).toBeGreaterThan(first);
  });

  it('pans on drag and zooms anchored at the pointer', () => {
    const { r } = setup();
    r.pointerDown(100, 100);
    r.pointerMove(130, 90);
    r.pointerUp();
    r.pointerMove(500, 500);
    expect(r.getViewport()).toMatchObject({ x: 30, y: -10 });
    const before = r.getViewport();
    const wx = (200 - before.x) / before.scale;
    r.wheel(-500, 200, 150);
    const after = r.getViewport();
    expect(after.scale).toBeGreaterThan(before.scale);
    expect((200 - after.x) / after.scale).toBeCloseTo(wx);
  });

  it('keeps tile cache within budget', () => {
    const { r, flush } = setup(512 * 512 * 4 * 2);
    r.setViewport({ x: 0, y: 0, scale: 1, width: 1500, height: 1500 });
    flush();
    expect(r.tileCache.size).toBeLessThanOrEqual(2);
  });
});

describe('LruCache', () => {
  it('evicts least recently used entries over budget', () => {
    const evicted: string[] = [];
    const c = new LruCache<number>(30, (k) => evicted.push(k));
    c.set('a', 1, 10);
    c.set('b', 2, 10);
    c.set('c', 3, 10);
    c.get('a');
    c.set('d', 4, 10);
    expect(evicted).toEqual(['b']);
    expect(c.has('a')).toBe(true);
    expect(c.bytes).toBe(30);
  });
});
