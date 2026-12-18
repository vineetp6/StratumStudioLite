import type { Doc, Node } from '../../core/document';
import { toCss, toHtml, toSvg, toTailwind, toThemeCss } from '../../core/codegen';
import type { TokenSet } from '../../core/tokens';

export type InspectorTab = 'html' | 'css' | 'tailwind' | 'svg';

export interface TabOutput {
  tab: InspectorTab;
  label: string;
  code: string;
  fileName: string;
  mime: string;
}

const join = (...parts: string[]): string => parts.filter((p) => p.length > 0).join('\n\n');

/** Code for the selected node, one entry per tab. SVG appears only for path nodes with path data. */
export function buildOutputs(node: Node, doc: Doc, tokens?: TokenSet): TabOutput[] {
  const ctx = { doc };
  const theme = tokens ? toThemeCss(tokens) : '';
  const out: TabOutput[] = [
    {
      tab: 'html',
      label: 'HTML',
      code: toHtml(node, ctx, { classMode: 'css' }),
      fileName: `${safeName(node)}.html`,
      mime: 'text/html',
    },
    {
      tab: 'css',
      label: 'CSS',
      code: join(theme, toCss(node, ctx)),
      fileName: `${safeName(node)}.css`,
      mime: 'text/css',
    },
    {
      tab: 'tailwind',
      label: 'Tailwind',
      code: toHtml(node, ctx, { classMode: 'tailwind' }),
      fileName: `${safeName(node)}.tailwind.html`,
      mime: 'text/html',
    },
  ];
  if (node.type === 'path' && node.path) {
    out.push({
      tab: 'svg',
      label: 'SVG',
      code: toSvg(node.path),
      fileName: `${safeName(node)}.svg`,
      mime: 'image/svg+xml',
    });
  }
  return out;
}

/** Plain Tailwind class list for the node alone (used for quick copy). */
export function tailwindClasses(node: Node, doc: Doc): string {
  return toTailwind(node, { doc });
}

export function safeName(node: Node): string {
  const s = node.id.replace(/[^A-Za-z0-9_-]/g, '-');
  return s.length > 0 ? s : 'node';
}

/** Falls back to the active tab when the stored one is not available for this node. */
export function pickTab(outputs: TabOutput[], wanted: InspectorTab): TabOutput | undefined {
  return outputs.find((o) => o.tab === wanted) ?? outputs[0];
}
