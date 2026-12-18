import { describe, expect, it } from 'vitest';
import { createNode } from '../document';
import { accessibleName, findMissingLabels, isFocusable, isMissingLabel, setAria } from './aria';

describe('accessibleName', () => {
  it('returns the label, trimmed', () => {
    expect(accessibleName(createNode('a', 'rect', { a11y: { label: ' Save ' } }))).toBe('Save');
  });
  it('falls back to text content', () => {
    expect(accessibleName(createNode('a', 'text', { text: { content: 'Hello' } }))).toBe('Hello');
  });
  it('returns null when there is no name', () => {
    expect(accessibleName(createNode('a', 'rect'))).toBeNull();
    expect(accessibleName(createNode('a', 'rect', { a11y: { label: '  ' } }))).toBeNull();
  });
});

describe('setAria', () => {
  it('edits immutably', () => {
    const n = createNode('a', 'rect', { a11y: { tabIndex: 1 } });
    const m = setAria(n, { role: 'button', label: 'Go' });
    expect(m.a11y).toEqual({ tabIndex: 1, role: 'button', label: 'Go' });
    expect(n.a11y).toEqual({ tabIndex: 1 });
    expect(m).not.toBe(n);
  });
  it('clears a field with an empty string and leaves omitted fields', () => {
    const n = createNode('a', 'rect', { a11y: { role: 'button', label: 'Go' } });
    expect(setAria(n, { label: '' }).a11y).toEqual({ role: 'button' });
  });
});

describe('missing label check', () => {
  it('flags focusable nodes iff accessibleName is null', () => {
    const bad = createNode('a', 'rect', { a11y: { role: 'button' } });
    const good = createNode('b', 'rect', { a11y: { role: 'button', label: 'OK' } });
    const inert = createNode('c', 'rect');
    expect(isFocusable(bad)).toBe(true);
    expect(isMissingLabel(bad)).toBe(true);
    expect(isMissingLabel(good)).toBe(false);
    expect(isMissingLabel(inert)).toBe(false);
    expect(findMissingLabels([bad, good, inert])).toEqual(['a']);
  });
  it('treats tabIndex >= 0 as focusable', () => {
    expect(isMissingLabel(createNode('a', 'rect', { a11y: { tabIndex: 0 } }))).toBe(true);
    expect(isMissingLabel(createNode('a', 'rect', { a11y: { tabIndex: -1 } }))).toBe(false);
  });
});
