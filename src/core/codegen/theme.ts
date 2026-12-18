/** Emits `:root` and `[data-theme]` custom property blocks from a TokenSet (Req 17.3, 17.7). */
import { resolve } from '../tokens/resolve';
import type { ModeId, ResolvedValue, TokenSet, TokenTree } from '../tokens/types';
import { tokenVarName } from './decls';

type Entry = [name: string, value: string];

const dim = (d: { value: number; unit: string }): string => `${d.value}${d.unit}`;

function entriesFor(path: string, value: ResolvedValue): Entry[] {
  const name = tokenVarName(path);
  if (typeof value === 'string') return [[name, value]];
  if (typeof value === 'number') return [[name, String(value)]];
  if (typeof value === 'boolean') return [[name, value ? '1' : '0']];
  const v = value as unknown as Record<string, unknown>;
  if ('unit' in v && 'value' in v) return [[name, dim(v as { value: number; unit: string })]];
  if ('fontFamily' in v) {
    const t = v as unknown as {
      fontFamily: string;
      fontSize: { value: number; unit: string };
      fontWeight: number;
      lineHeight: number;
      letterSpacing?: { value: number; unit: string };
    };
    const out: Entry[] = [
      [`${name}-font-family`, t.fontFamily],
      [`${name}-font-size`, dim(t.fontSize)],
      [`${name}-font-weight`, String(t.fontWeight)],
      [`${name}-line-height`, String(t.lineHeight)],
    ];
    if (t.letterSpacing) out.push([`${name}-letter-spacing`, dim(t.letterSpacing)]);
    return out;
  }
  if ('offsetX' in v) {
    const s = v as unknown as Record<'offsetX' | 'offsetY' | 'blur' | 'spread', { value: number; unit: string }> & {
      color: string;
    };
    return [[name, `${dim(s.offsetX)} ${dim(s.offsetY)} ${dim(s.blur)} ${dim(s.spread)} ${s.color}`]];
  }
  if ('style' in v && 'width' in v) {
    const b = v as unknown as { width: { value: number; unit: string }; style: string; color: string };
    return [[name, `${dim(b.width)} ${b.style} ${b.color}`]];
  }
  if ('stops' in v) {
    const g = v as unknown as { stops: Array<{ color: string; position: number }>; angle?: number };
    const stops = g.stops.map((s) => `${s.color} ${s.position * 100}%`).join(', ');
    const angle = g.angle !== undefined ? `${g.angle}deg, ` : '';
    return [[name, `linear-gradient(${angle}${stops})`]];
  }
  return [];
}

function collectPaths(tree: TokenTree, prefix: string, out: string[]): void {
  for (const [k, v] of Object.entries(tree)) {
    const p = prefix ? `${prefix}.${k}` : k;
    if (typeof v === 'object' && v !== null && '$value' in v) out.push(p);
    else collectPaths(v as TokenTree, p, out);
  }
}

function block(selector: string, entries: Entry[]): string {
  const body = entries.map(([n, v]) => `  ${n}: ${v};`).join('\n');
  return `${selector} {\n${body}\n}`;
}

/**
 * `:root` holds every token's default value. Each mode gets a `[data-theme="<id>"]` block with the
 * custom properties whose value differs from the default. Tokens that fail to resolve are skipped.
 */
export function toThemeCss(set: TokenSet): string {
  const paths: string[] = [];
  collectPaths(set.tokens, '', paths);
  paths.sort();
  const noMode: ModeId = '\u0000default';
  const defaults = new Map<string, string>();
  const rootEntries: Entry[] = [];
  for (const p of paths) {
    const r = resolve(set, p, noMode);
    if (!r.ok) continue;
    for (const e of entriesFor(p, r.value.value)) {
      rootEntries.push(e);
      defaults.set(e[0], e[1]);
    }
  }
  const blocks = [block(':root', rootEntries)];
  for (const mode of set.modes) {
    const entries: Entry[] = [];
    for (const p of paths) {
      const r = resolve(set, p, mode.id);
      if (!r.ok) continue;
      for (const e of entriesFor(p, r.value.value)) {
        if (defaults.get(e[0]) !== e[1]) entries.push(e);
      }
    }
    if (entries.length > 0) {
      blocks.push(block(`[data-theme="${mode.id.replace(/["\\]/g, '')}"]`, entries));
    }
  }
  return blocks.join('\n\n') + '\n';
}
