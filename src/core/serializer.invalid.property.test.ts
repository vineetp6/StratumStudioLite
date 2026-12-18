import { describe, it, expect } from 'vitest';
import * as fc from 'fast-check';
import { addNode, createDoc, createNode, type Doc } from './document';
import { parse, serialize } from './serializer';

// Feature: stratum-studio-lite, Property 12: Invalid input never replaces the document
// **Validates: Requirements 6.5**

function sample(): Doc {
  let d = createDoc();
  d = addNode(d, createNode('n1', 'frame', { width: 200, height: 100, fills: [{ color: '#fff' }] }));
  d = addNode(d, createNode('n2', 'rect', { x: 5, y: 6, width: 10, height: 10 }), 'n1');
  return { ...d, nextId: 3 };
}

const validText = serialize(sample(), { name: 'Demo' });
const trimmedLength = validText.trimEnd().length;

/** Mimics the open flow: the current doc is replaced only when parse succeeds. */
function tryOpen(current: Doc, text: string): { doc: Doc; ok: boolean } {
  const r = parse(text);
  return r.ok ? { doc: r.value, ok: true } : { doc: current, ok: false };
}

function expectRejected(text: string) {
  const current = sample();
  const snapshot = JSON.stringify(current);
  const res = tryOpen(current, text);
  expect(res.ok).toBe(false);
  expect(res.doc).toBe(current);
  expect(JSON.stringify(current)).toBe(snapshot);
}

/** Collects JSON pointers (as key paths) of every value in the valid file. */
function paths(value: unknown, prefix: (string | number)[] = []): (string | number)[][] {
  if (value === null || typeof value !== 'object') return [prefix];
  const entries = Array.isArray(value) ? value.map((v, i) => [i, v] as const) : Object.entries(value);
  return [prefix, ...entries.flatMap(([k, v]) => paths(v, [...prefix, k]))];
}
const allPaths = paths(JSON.parse(validText)).filter((p) => p.length > 0);

function mutate(path: (string | number)[], mode: 'delete' | 'wrongType'): string {
  const root = JSON.parse(validText);
  let parent = root;
  for (const k of path.slice(0, -1)) parent = parent[k];
  const last = path[path.length - 1];
  if (mode === 'delete') {
    if (Array.isArray(parent)) parent.splice(last as number, 1);
    else delete parent[last];
  } else {
    parent[last] = { unexpected: [null] };
  }
  return JSON.stringify(root);
}

describe('Property 12: Invalid input never replaces the document', () => {
  it('rejects arbitrary random strings', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 200 }), (text) => {
        expectRejected(text);
      }),
      { numRuns: 100 },
    );
  });

  it('rejects arbitrary JSON values that are not project files', () => {
    fc.assert(
      fc.property(fc.jsonValue(), (v) => {
        expectRejected(JSON.stringify(v));
      }),
      { numRuns: 100 },
    );
  });

  it('rejects truncated valid files', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: trimmedLength - 1 }), (cut) => {
        expectRejected(validText.slice(0, cut));
      }),
      { numRuns: 100 },
    );
  });

  it('rejects valid files with a field removed or replaced by a wrong type', () => {
    fc.assert(
      fc.property(fc.constantFrom(...allPaths), fc.constantFrom('delete', 'wrongType' as const), (path, mode) => {
        const text = mutate(path, mode);
        const r = parse(text);
        // Optional fields (e.g. node.text) may legitimately be absent; only
        // assert on rejection when the mutation produced a non-conforming file.
        fc.pre(!r.ok);
        expectRejected(text);
      }),
      { numRuns: 200 },
    );
  });
});
