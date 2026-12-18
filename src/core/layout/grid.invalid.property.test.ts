import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { applyTrackList, parseTrackList, type Track } from './grid';

// Feature: stratum-studio-lite, Property 17: Invalid track lists are rejected
// **Validates: Requirements 9.4**

const num = fc.integer({ min: 0, max: 1000 });
const posNum = fc.integer({ min: 1, max: 1000 });

const validToken = fc.oneof(
  num.map((n) => `${n}px`),
  posNum.map((n) => `${n}fr`),
  fc.tuple(num, num).map(([a, b]) => `minmax(${Math.min(a, b)}px, ${Math.max(a, b)}px)`),
  fc.tuple(num, posNum).map(([a, b]) => `minmax(${a}px, ${b}fr)`),
);

const badToken = fc.oneof(
  num.map((n) => `${n}`), // missing unit
  num.map((n) => `${n}em`), // unsupported unit
  posNum.map((n) => `-${n}px`), // negative
  posNum.map((n) => `-${n}fr`),
  fc.constantFrom('0fr', '0.0fr'), // non-positive fr
  fc.stringMatching(/^[a-z]{1,8}$/).map((s) => `x${s}`),
  fc.constantFrom('px', 'fr', '1.px', 'minmax', 'minmax()', '(', ')', '10px)', 'minmax(10px'),
  num.map((n) => `minmax(${n}px)`), // missing max
  fc.tuple(posNum, num).map(([a, b]) => `minmax(${a}fr, ${b}px)`), // min not px
  fc.tuple(num, posNum).map(([a, b]) => `minmax(${a + b}px, ${a}px)`), // max < min
  num.map((n) => `minmax(${n}px, 0fr)`),
  num.map((n) => `minmax(${n}px, ${n})`),
);

const malformed = fc.oneof(
  fc.constantFrom('', ' ', ' \t\n ', ','),
  fc
    .tuple(fc.array(validToken, { maxLength: 4 }), badToken, fc.array(validToken, { maxLength: 4 }))
    .map(([a, b, c]) => [...a, b, ...c].join(' ')),
);

const previousTracks = fc.array(
  fc.oneof<fc.Arbitrary<Track>>(
    num.map((v) => ({ kind: 'px' as const, v })),
    posNum.map((v) => ({ kind: 'fr' as const, v })),
  ),
  { maxLength: 5 },
);

describe('Property 17: Invalid track lists are rejected', () => {
  it('parseTrackList errors and applyTrackList keeps the previous tracks', () => {
    fc.assert(
      fc.property(malformed, previousTracks, (src, prev) => {
        const parsed = parseTrackList(src);
        expect(parsed.ok).toBe(false);
        const snapshot = JSON.stringify(prev);
        const applied = applyTrackList(prev, src);
        expect(applied.tracks).toEqual(prev);
        expect(JSON.stringify(prev)).toBe(snapshot);
        expect(typeof applied.error).toBe('string');
        expect(applied.error?.length).toBeGreaterThan(0);
      }),
      { numRuns: 200 },
    );
  });
});
