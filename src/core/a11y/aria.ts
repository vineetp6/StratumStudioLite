/** ARIA_Inspector core: accessible names, role/label editing, missing-label check (Req 16.5, 16.6). */
import type { Node } from '../document';

const INTERACTIVE_ROLES: ReadonlySet<string> = new Set([
  'button',
  'link',
  'checkbox',
  'radio',
  'switch',
  'slider',
  'textbox',
  'searchbox',
  'combobox',
  'listbox',
  'menuitem',
  'option',
  'tab',
  'spinbutton',
]);

/** The node's accessible name: its non-blank label, else its non-blank text content, else null. */
export function accessibleName(node: Node): string | null {
  const label = node.a11y.label?.trim();
  if (label) return label;
  const text = node.text?.content?.trim();
  if (text) return text;
  return null;
}

/** A node is focusable when it has a tab index >= 0 or an interactive ARIA role. */
export function isFocusable(node: Node): boolean {
  const { tabIndex, role } = node.a11y;
  if (tabIndex !== undefined && tabIndex >= 0) return true;
  return role !== undefined && INTERACTIVE_ROLES.has(role);
}

/** Returns a copy of the node with role and/or label updated. An empty string clears the field. */
export function setAria(node: Node, patch: { role?: string; label?: string }): Node {
  const a11y = { ...node.a11y };
  for (const key of ['role', 'label'] as const) {
    if (!(key in patch)) continue;
    const v = patch[key];
    if (v === undefined || v === '') delete a11y[key];
    else a11y[key] = v;
  }
  return { ...node, a11y };
}

/** True iff the node is focusable and has no accessible name (Req 16.6). */
export function isMissingLabel(node: Node): boolean {
  return isFocusable(node) && accessibleName(node) === null;
}

/** Ids of all nodes flagged as missing a label. */
export function findMissingLabels(nodes: readonly Node[]): string[] {
  return nodes.filter(isMissingLabel).map((n) => n.id);
}
