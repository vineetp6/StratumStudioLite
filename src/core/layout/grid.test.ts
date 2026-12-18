import { describe, expect, it } from 'vitest';
import { applyTrackList, parseTrackList, resolveTracks, solve, type GridConfig } from './grid';

const cfg = (o: Partial<GridConfig> = {}): GridConfig => ({
  columns: [],
  rows: [],
  gap: { row: 0, column: 0 },
  padding: { top: 0, right: 0, bottom: 0, left: 0 },
  ...o,
});

const tracks = (s: string) => {
  const r = parseTrackList(s);
  if (!r.ok) throw new Error(r.error);
  return r.value;
};

describe('parseTrackList', () => {
  it('parses px, fr and minmax', () => {
    expect(tracks('100px 1fr minmax(50px, 2fr) minmax(10px, 20px)')).toEqual([
      { kind: 'px', v: 100 },
      { kind: 'fr', v: 1 },
      { kind: 'minmax', min: 50, max: 'fr:2' },
      { kind: 'minmax', min: 10, max: 20 },
    ]);
  });

  it.each(['', '   ', 'abc', '10', '-5px', '0fr', 'minmax(10px)', 'minmax(1fr, 2px)', 'minmax(20px, 10px)', 'minmax(1px, 2px', '1px)'])(
    'rejects %j',
    (s) => {
      expect(parseTrackList(s).ok).toBe(false);
    },
  );
});

describe('applyTrackList', () => {
  it('keeps the previous definition and reports an error when invalid', () => {
    const prev = tracks('100px 1fr');
    const res = applyTrackList(prev, 'nope');
    expect(res.tracks).toEqual(prev);
    expect(res.error).toBeTruthy();
  });
  it('accepts a valid definition', () => {
    const res = applyTrackList(tracks('1fr'), '2px');
    expect(res.tracks).toEqual([{ kind: 'px', v: 2 }]);
    expect(res.error).toBeUndefined();
  });
});

describe('resolveTracks', () => {
  it('shares leftover space between fr tracks, minus gaps', () => {
    const [a, b, c] = resolveTracks(tracks('100px 1fr 2fr'), 400, 10);
    expect(a).toBe(100);
    expect(b).toBeCloseTo(280 / 3, 6);
    expect(c).toBeCloseTo(560 / 3, 6);
    expect(a + b + c + 20).toBeCloseTo(400, 6);
  });
  it('recomputes when the available size changes (Req 9.3)', () => {
    const t = tracks('50px 1fr');
    expect(resolveTracks(t, 200)).toEqual([50, 150]);
    expect(resolveTracks(t, 300)).toEqual([50, 250]);
  });
  it('freezes fr tracks at their minmax floor', () => {
    expect(resolveTracks(tracks('minmax(100px, 1fr) 1fr'), 150)).toEqual([100, 50]);
  });
  it('grows minmax px tracks up to their max', () => {
    expect(resolveTracks(tracks('minmax(10px, 30px) minmax(10px, 100px)'), 100)).toEqual([30, 70]);
    expect(resolveTracks(tracks('minmax(10px, 30px)'), 100)).toEqual([30]);
  });
  it('never returns negative sizes when space is short', () => {
    expect(resolveTracks(tracks('80px 1fr'), 50)).toEqual([80, 0]);
  });
});

describe('solve', () => {
  it('auto-places children row-major inside cells with gap and padding', () => {
    const layout = cfg({
      columns: tracks('50px 1fr'),
      rows: tracks('20px 20px'),
      gap: { row: 5, column: 10 },
      padding: { top: 1, right: 2, bottom: 3, left: 4 },
    });
    const out = solve({ width: 164, height: 49, layout }, [{ id: 'a' }, { id: 'b' }, { id: 'c' }]);
    expect(out).toEqual([
      { id: 'a', x: 4, y: 1, width: 50, height: 20 },
      { id: 'b', x: 64, y: 1, width: 98, height: 20 },
      { id: 'c', x: 4, y: 26, width: 50, height: 20 },
    ]);
  });

  it('honours explicit cells and spans, and auto-flow skips occupied cells', () => {
    const layout = cfg({ columns: tracks('10px 10px'), rows: tracks('10px 10px'), gap: { row: 2, column: 2 } });
    const out = solve({ width: 22, height: 22, layout }, [
      { id: 'a' },
      { id: 'wide', column: 0, row: 0, columnSpan: 2 },
      { id: 'out', column: 5, row: 0 },
    ]);
    expect(out).toEqual([
      { id: 'a', x: 0, y: 12, width: 10, height: 10 },
      { id: 'wide', x: 0, y: 0, width: 22, height: 10 },
    ]);
  });
});
