import { describe, expect, it } from 'vitest';
import { addNode, createDoc, createNode } from './document';
import { toHtml } from './codegen';
import { parseProject, serialize } from './serializer';
import { resetState, setVar, stateRuntimeScript, type StateVar } from './state-vars';
import { buildPreviewDocument } from '../ui/preview/build';

const defs: StateVar[] = [
  { name: 'name', type: 'string', default: 'Ada' },
  { name: 'age', type: 'number', default: 30 },
  { name: 'open', type: 'boolean', default: false },
];

describe('state vars', () => {
  it('starts at defaults and resets to them', () => {
    expect(resetState(defs)).toEqual({ name: 'Ada', age: 30, open: false });
    const s = setVar(resetState(defs), defs[0], 'Bob').state;
    expect(s.name).toBe('Bob');
    expect(resetState(defs).name).toBe('Ada');
  });

  it('accepts valid numbers', () => {
    const r = setVar(resetState(defs), defs[1], '42.5');
    expect(r).toEqual({ state: { name: 'Ada', age: 42.5, open: false }, valid: true });
  });

  it('keeps the previous number and reports invalid for non-numeric input', () => {
    const start = setVar(resetState(defs), defs[1], '7').state;
    for (const bad of ['abc', '', '  ', '1e999', 'NaN']) {
      const r = setVar(start, defs[1], bad);
      expect(r.valid).toBe(false);
      expect(r.state.age).toBe(7);
    }
  });

  it('sets booleans', () => {
    expect(setVar(resetState(defs), defs[2], true).state.open).toBe(true);
  });
});

describe('preview integration', () => {
  function sample() {
    let d = createDoc();
    d = addNode(d, createNode('f', 'frame', { width: 400, height: 300 }));
    d = addNode(d, createNode('i', 'text', { text: { content: '' }, state: { input: 'name' } }), 'f');
    d = addNode(d, createNode('t', 'text', { text: { content: 'x' }, state: { text: 'name' } }), 'f');
    d = addNode(d, createNode('v', 'rect', { state: { show: { var: 'open', value: true } } }), 'f');
    return d;
  }

  it('renders a real input and bound markup', () => {
    const html = toHtml(sample().nodes.f, { doc: sample() });
    expect(html).toMatch(/<input [^>]*data-state-input="name"/);
    expect(html).toContain('data-state-text="name"');
    expect(html).toContain('data-state-show="open" data-state-when="true"');
  });

  it('adds script and reset control only when variables exist', () => {
    const d = sample();
    const withVars = buildPreviewDocument(d, 'f', 'light', undefined, defs);
    expect(withVars).toContain('data-state-reset');
    expect(withVars).toContain('aria-invalid');
    expect(withVars).toContain(stateRuntimeScript(defs));
    expect(buildPreviewDocument(d, 'f', 'light')).not.toContain('<script>');
  });
});

describe('project file stateVars', () => {
  it('round-trips stateVars and bindings, and is optional on parse', () => {
    const d = addNode(createDoc(), createNode('t', 'text', { text: { content: '' }, state: { input: 'name' } }));
    const text = serialize(d, { stateVars: defs });
    const r = parseProject(text);
    expect(r.ok && r.value.stateVars).toEqual(defs);
    expect(r.ok && r.value.doc.nodes.t.state).toEqual({ input: 'name' });
    const plain = parseProject(serialize(createDoc()));
    expect(plain.ok && plain.value.stateVars).toBeUndefined();
  });

  it('rejects a default that does not match the type', () => {
    const bad = JSON.parse(serialize(createDoc(), { stateVars: defs }));
    bad.stateVars[1].default = 'x';
    expect(parseProject(JSON.stringify(bad)).ok).toBe(false);
  });
});
