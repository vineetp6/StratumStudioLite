import type { Anchor, PathData } from '../core/path';

export type PenPhase = 'idle' | 'placing' | 'dragging' | 'closed' | 'finished';

export interface PenState {
  phase: PenPhase;
  anchors: Anchor[];
  closed: boolean;
}

type Pt = { x: number; y: number };

/** Distance in world units within which a press counts as hitting the first anchor. */
export const DEFAULT_CLOSE_RADIUS = 6;

export function penInitial(): PenState {
  return { phase: 'idle', anchors: [], closed: false };
}

/**
 * Pointer down. Pressing on the first anchor (with at least two anchors) closes the path;
 * otherwise a corner anchor is added and a following drag turns it into a curve anchor.
 */
export function penPointerDown(s: PenState, p: Pt, closeRadius = DEFAULT_CLOSE_RADIUS): PenState {
  if (s.phase === 'closed' || s.phase === 'finished') return s;
  const first = s.anchors[0];
  if (first && s.anchors.length >= 2 && Math.hypot(p.x - first.x, p.y - first.y) <= closeRadius) {
    return { phase: 'closed', anchors: s.anchors, closed: true };
  }
  return { phase: 'dragging', anchors: [...s.anchors, { x: p.x, y: p.y }], closed: false };
}

/** Pointer move while pressed: sets symmetric handles on the anchor being placed. */
export function penPointerMove(s: PenState, p: Pt): PenState {
  if (s.phase !== 'dragging') return s;
  const a = s.anchors[s.anchors.length - 1];
  if (p.x === a.x && p.y === a.y) {
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { hIn: _i, hOut: _o, ...corner } = a;
    return { ...s, anchors: [...s.anchors.slice(0, -1), corner] };
  }
  const curved: Anchor = {
    x: a.x,
    y: a.y,
    hOut: { x: p.x, y: p.y },
    hIn: { x: 2 * a.x - p.x, y: 2 * a.y - p.y },
  };
  return { ...s, anchors: [...s.anchors.slice(0, -1), curved] };
}

export function penPointerUp(s: PenState): PenState {
  return s.phase === 'dragging' ? { ...s, phase: 'placing' } : s;
}

/** Finishes drawing. Fewer than two anchors discards the path (Req 3.6). */
export function penFinish(s: PenState): { state: PenState; path: PathData | null } {
  const state: PenState = { ...s, phase: 'finished' };
  if (s.anchors.length < 2) return { state: { ...state, anchors: [], closed: false }, path: null };
  return { state, path: { anchors: s.anchors, closed: s.closed } };
}
