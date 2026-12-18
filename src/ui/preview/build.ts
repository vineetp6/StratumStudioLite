/** Pure builders for the Preview pane (Req 11.5, 14.1 to 14.4). */
import type { Doc } from '../../core/document';
import { classNameFor, toCss, toHtml, toThemeCss } from '../../core/codegen';
import { stateRuntimeScript, type StateVar } from '../../core/state-vars';
import type { ModeId, TokenSet } from '../../core/tokens/types';

export const MIN_PREVIEW_WIDTH = 320;
export const MAX_PREVIEW_WIDTH = 1920;
export const PREVIEW_PRESETS: readonly number[] = [320, 375, 768, 1440, 1920];

/**
 * Clamp a requested viewport width. The minimum is 320 px. There is no clamp below 1920 px, so
 * every width in 320..1920 is returned unchanged. Wider values are allowed up to 1920 or more
 * ("at least 1920"), so only non-finite input and values under the minimum are altered.
 */
export function clampPreviewWidth(width: number): number {
  if (!Number.isFinite(width)) return Number.isNaN(width) || width < 0 ? MIN_PREVIEW_WIDTH : Number.MAX_SAFE_INTEGER;
  return Math.max(MIN_PREVIEW_WIDTH, width);
}

const escAttr = (s: string): string =>
  s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * Build a full HTML document for the frame. Layout uses real browser CSS (flex/grid) from codegen.
 * The top-level frame is made fluid so it reflows with the iframe viewport width.
 * `tokens` supplies the custom properties; `data-theme` on `<html>` selects the active mode.
 */
export function buildPreviewDocument(
  doc: Doc,
  frameId: string,
  activeMode: ModeId,
  tokens?: TokenSet,
  stateVars: readonly StateVar[] = [],
): string {
  const frame = doc.nodes[frameId];
  const theme = tokens ? toThemeCss(tokens) : '';
  const head = `<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">`;
  const theAttr = `data-theme="${escAttr(activeMode)}"`;
  if (!frame) {
    return `<!DOCTYPE html>\n<html lang="en" ${theAttr}>\n<head>\n${head}\n<title>Preview</title>\n</head>\n<body></body>\n</html>\n`;
  }
  const ctx = { doc };
  const css = toCss(frame, ctx);
  const html = toHtml(frame, ctx);
  const root = `.stratum-preview > .${classNameFor(frame)}`;
  const base = [
    'html, body { margin: 0; padding: 0; }',
    '[hidden] { display: none !important; }',
    'body { min-height: 100vh; }',
    '.stratum-preview { position: relative; width: 100%; }',
    `${root} { position: relative; left: auto; top: auto; width: 100%; height: auto; min-height: ${frame.height}px; }`,
  ].join('\n');
  return [
    '<!DOCTYPE html>',
    `<html lang="en" ${theAttr}>`,
    '<head>',
    head,
    '<title>Preview</title>',
    `<style>\n${theme}\n${base}\n${css}</style>`,
    '</head>',
    '<body>',
    `<main class="stratum-preview">\n${html}\n</main>`,
    ...(stateVars.length > 0
      ? [
          '<button type="button" data-state-reset>Reset</button>',
          `<script>${stateRuntimeScript(stateVars)}</script>`,
        ]
      : []),
    '</body>',
    '</html>',
    '',
  ].join('\n');
}
