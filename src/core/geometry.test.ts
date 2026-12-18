import { describe, expect, it } from 'vitest';
import { alignmentGuides, rectFromDrag, snapValue } from './geometry';

describe('rectFromDrag', () => {
  it('normalizes a drag in any direction', () => {
    const expected = { x: 10, y: 20, width: 30, height: 40 };
    expect(rectFromDrag({ x: 10, y: 20 }, { x: 40, y: 60 })).toEqual(expected);
    expect(rectFromDrag({ x: 40, y: 60 }, { x: 10, y: 20 })).toEqual(expected);
    expect(rectFromDrag({ x: 40, y: 20 }, { x: 10, y: 60 })).toEqual(expected);
  });

  it('returns zero size for identical points', () => {
    expect(rectFromDrag({ x: 5, y: 5 }, { x: 5, y: 5 })).toEqual({ x: 5, y: 5, width: 0, height: 0 });
  });
});

describe('snapValue', () => {
  it('snaps to the nearest candidate within threshold', () => {
    expect(snapValue(10, [0, 12, 14], 5)).toBe(12);
  });

  it('snaps when distance equals the threshold', () => {
    expect(snapValue(10, [15], 5)).toBe(15);
  });

  it('returns the value when no candidate is in range or list is empty', () => {
    expect(snapValue(10, [20], 5)).toBe(10);
    expect(snapValue(10, [], 5)).toBe(10);
  });
});

describe('alignmentGuides', () => {
  const moving = { x: 0, y: 0, width: 100, height: 50 };

  it('emits a guide for aligned left edges', () => {
    const guides = alignmentGuides(moving, [{ x: 3, y: 200, width: 40, height: 40 }], 5);
    expect(guides).toContainEqual({
      axis: 'x',
      position: 3,
      movingEdge: 'start',
      otherEdge: 'start',
      delta: 3,
    });
  });

  it('emits a center guide on the y axis', () => {
    const guides = alignmentGuides(moving, [{ x: 500, y: 10, width: 10, height: 30 }], 0);
    expect(guides).toEqual([
      { axis: 'y', position: 25, movingEdge: 'center', otherEdge: 'center', delta: 0 },
    ]);
  });

  it('emits nothing when all differences exceed the threshold', () => {
    expect(alignmentGuides(moving, [{ x: 500, y: 500, width: 10, height: 10 }], 5)).toEqual([]);
  });
});
