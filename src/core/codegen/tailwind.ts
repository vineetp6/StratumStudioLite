import type { Node } from '../document';
import { declsFor, type CodegenCtx } from './decls';

/** Tailwind utility classes equivalent to the node's CSS. Arbitrary values are used where needed. */
export function toTailwind(node: Node, ctx: CodegenCtx): string {
  return declsFor(node, ctx)
    .map((d) => d.tw ?? `[${d.prop}:${d.value.replace(/\s+/g, '_')}]`)
    .join(' ');
}
