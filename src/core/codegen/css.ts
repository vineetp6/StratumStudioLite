import type { Node } from '../document';
import { classNameFor, declsFor, type CodegenCtx } from './decls';

/** CSS rules for `node` and all its descendants, in document order. */
export function toCss(node: Node, ctx: CodegenCtx): string {
  const rules: string[] = [];
  const visit = (n: Node) => {
    const body = declsFor(n, ctx)
      .map((d) => `  ${d.prop}: ${d.value};`)
      .join('\n');
    rules.push(`.${classNameFor(n)} {\n${body}\n}`);
    for (const id of n.children) {
      const c = ctx.doc.nodes[id];
      if (c) visit(c);
    }
  };
  visit(node);
  return rules.join('\n\n') + '\n';
}
