import { describe, it } from 'vitest';
import * as fc from 'fast-check';
import { addNode, createDoc, createNode } from '../document';
import { toCss, tokenVarName } from './index';

const segment = fc.stringMatching(/^[a-z][a-z0-9]{0,6}$/);
const tokenPath = fc.array(segment, { minLength: 1, maxLength: 4 }).map((s) => s.join('.'));

// binding key -> [css property, how the literal would be emitted]
const PROPS: Array<[string, string]> = [
  ['x', 'left'],
  ['y', 'top'],
  ['width', 'width'],
  ['height', 'height'],
  ['fills.0.color', 'background-color'],
];

describe('Property 30: Token-bound properties emit custom properties', () => {
  /**
   * Feature: stratum-studio-lite, Property 30: Token-bound properties emit custom properties
   * **Validates: Requirements 17.3**
   */
  it('emits var(--token-path) and not the resolved literal for bound properties', () => {
    fc.assert(
      fc.property(
        fc.record({
          x: fc.integer({ min: 1, max: 5000 }),
          y: fc.integer({ min: 1, max: 5000 }),
          width: fc.integer({ min: 1, max: 5000 }),
          height: fc.integer({ min: 1, max: 5000 }),
          color: fc.integer({ min: 0, max: 0xffffff }).map((n) => '#' + n.toString(16).padStart(6, '0')),
        }),
        fc.array(fc.tuple(fc.boolean(), tokenPath), { minLength: PROPS.length, maxLength: PROPS.length }),
        (v, picks) => {
          const bindings: Record<string, string> = {};
          PROPS.forEach(([key], i) => {
            if (picks[i][0]) bindings[key] = picks[i][1];
          });
          fc.pre(Object.keys(bindings).length > 0);
          const node = createNode('n', 'rect', {
            x: v.x,
            y: v.y,
            width: v.width,
            height: v.height,
            fills: [{ color: v.color }],
            bindings,
          });
          const doc = addNode(createDoc(), node);
          const css = toCss(doc.nodes.n, { doc });
          const literals: Record<string, string> = {
            x: `${v.x}px`,
            y: `${v.y}px`,
            width: `${v.width}px`,
            height: `${v.height}px`,
            'fills.0.color': v.color,
          };
          for (const [key, cssProp] of PROPS) {
            const path = bindings[key];
            if (!path) continue;
            const line = css.split('\n').find((l) => l.trim().startsWith(`${cssProp}:`));
            if (line === undefined) return false;
            if (line.trim() !== `${cssProp}: var(${tokenVarName(path)});`) return false;
            if (line.includes(literals[key])) return false;
          }
          return true;
        },
      ),
      { numRuns: 100 },
    );
  });
});
