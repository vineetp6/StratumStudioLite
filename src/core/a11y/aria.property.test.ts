import * as fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createNode } from '../document';
import { accessibleName, findMissingLabels, isFocusable, isMissingLabel } from './aria';

const role = fc.option(
  fc.constantFrom('button', 'link', 'checkbox', 'textbox', 'tab', 'img', 'heading', 'region', 'none'),
  { nil: undefined },
);
const label = fc.option(fc.oneof(fc.constant(''), fc.constant('  '), fc.string({ maxLength: 8 })), {
  nil: undefined,
});
const tabIndex = fc.option(fc.integer({ min: -2, max: 3 }), { nil: undefined });
const textContent = fc.option(fc.oneof(fc.constant(' '), fc.string({ maxLength: 8 })), { nil: undefined });

const nodeArb = fc
  .record({ role, label, tabIndex, text: textContent })
  .map(({ role, label, tabIndex, text }) => {
    const a11y: { role?: string; label?: string; tabIndex?: number } = {};
    if (role !== undefined) a11y.role = role;
    if (label !== undefined) a11y.label = label;
    if (tabIndex !== undefined) a11y.tabIndex = tabIndex;
    return createNode('n', text === undefined ? 'rect' : 'text', {
      a11y,
      ...(text === undefined ? {} : { text: { content: text } }),
    });
  });

describe('Feature: stratum-studio-lite, Property 29: Missing accessible name is flagged', () => {
  it('flags focusable nodes iff accessibleName is null; never flags non-focusable (Validates: Requirements 16.6)', () => {
    fc.assert(
      fc.property(nodeArb, (node) => {
        if (isFocusable(node)) {
          expect(isMissingLabel(node)).toBe(accessibleName(node) === null);
        } else {
          expect(isMissingLabel(node)).toBe(false);
        }
        expect(findMissingLabels([node]).length === 1).toBe(isMissingLabel(node));
      }),
      { numRuns: 200 },
    );
  });
});
