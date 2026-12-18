import { describe, expect, it } from 'vitest';
import * as fc from 'fast-check';
import { andThen, err, map, mapErr, ok, unwrapOr, type Result } from './result';

describe('Result', () => {
  it('ok and err carry their payloads', () => {
    expect(ok(1)).toEqual({ ok: true, value: 1 });
    expect(err('x')).toEqual({ ok: false, error: 'x' });
  });

  it('andThen short-circuits on error', () => {
    const r: Result<number, string> = err('bad');
    expect(andThen(r, (n: number) => ok(n + 1))).toEqual(err('bad'));
    expect(mapErr(r, (e) => e.length)).toEqual(err(3));
  });

  it('map and unwrapOr behave consistently for any integer', () => {
    fc.assert(
      fc.property(fc.integer(), (n) => {
        expect(unwrapOr(map(ok(n), (x) => x * 2), 0)).toBe(n * 2);
        expect(unwrapOr(err('e') as Result<number, string>, n)).toBe(n);
      }),
      { numRuns: 100 },
    );
  });
});
