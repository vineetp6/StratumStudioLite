import type { Node } from '../document';
import { pathToSvgD } from '../path';
import { classNameFor, type CodegenCtx } from './decls';
import { toTailwind } from './tailwind';

export interface HtmlOptions {
  /** `css` emits `class="n-id"` for use with `toCss`; `tailwind` emits utility classes. */
  classMode?: 'css' | 'tailwind';
}

const esc = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function tagFor(node: Node): string {
  const role = node.a11y.role;
  if (role === 'button') return 'button';
  if (role === 'link') return 'a';
  if (node.state?.input !== undefined && node.type === 'text') return 'input';
  if (node.type === 'path') return 'svg';
  if (node.type === 'text') return 'span';
  return 'div';
}

const NATIVE_ROLE: Record<string, string> = { button: 'button', link: 'a' };

/** HTML for `node` and its descendants. */
export function toHtml(node: Node, ctx: CodegenCtx, opts: HtmlOptions = {}): string {
  const mode = opts.classMode ?? 'css';
  const render = (n: Node, depth: number): string => {
    const pad = '  '.repeat(depth);
    const tag = tagFor(n);
    const cls = mode === 'tailwind' ? toTailwind(n, ctx) : classNameFor(n);
    const attrs = [`class="${esc(cls)}"`];
    if (tag === 'a') attrs.push('href="#"');
    if (tag === 'button') attrs.push('type="button"');
    const role = n.a11y.role;
    if (role && NATIVE_ROLE[role] !== tag) attrs.push(`role="${esc(role)}"`);
    if (n.a11y.label) attrs.push(`aria-label="${esc(n.a11y.label)}"`);
    if (n.a11y.tabIndex !== undefined) attrs.push(`tabindex="${n.a11y.tabIndex}"`);
    const st = n.state;
    if (st?.input !== undefined && tag === 'input') {
      attrs.push('type="text"', `data-state-input="${esc(st.input)}"`);
    }
    if (st?.text !== undefined) attrs.push(`data-state-text="${esc(st.text)}"`);
    if (st?.show) attrs.push(`data-state-show="${esc(st.show.var)}"`, `data-state-when="${st.show.value}"`);
    if (st?.toggle !== undefined) attrs.push(`data-state-toggle="${esc(st.toggle)}"`);
    if (tag === 'input') return `${pad}<input ${attrs.join(' ')}>`;
    const open = `<${tag} ${attrs.join(' ')}>`;
    const close = `</${tag}>`;
    if (n.type === 'path' && n.path) {
      attrs.push(`viewBox="0 0 ${n.width} ${n.height}"`);
      return `${pad}<svg ${attrs.join(' ')}><path d="${esc(pathToSvgD(n.path))}"/></svg>`;
    }
    const kids = n.children.map((id) => ctx.doc.nodes[id]).filter((c): c is Node => !!c);
    const text = n.text?.content;
    if (kids.length === 0) return `${pad}${open}${text ? esc(text) : ''}${close}`;
    const inner = kids.map((c) => render(c, depth + 1)).join('\n');
    const head = text ? `${pad}${open}${esc(text)}` : `${pad}${open}`;
    return `${head}\n${inner}\n${pad}${close}`;
  };
  return render(node, 0);
}
