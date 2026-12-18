import type { Doc } from '../core/document';
import { tabOrderMarkers } from '../core/a11y/tab-order';

export interface TabOrderOverlayProps {
  doc: Doc;
  /** Canvas-to-screen scale. Defaults to 1. */
  zoom?: number;
}

/** SVG overlay of numbered focus-order markers. Recomputed on every render, so it tracks doc changes live. */
export function TabOrderOverlay({ doc, zoom = 1 }: TabOrderOverlayProps) {
  const r = 9;
  return (
    <svg
      class="pointer-events-none absolute inset-0 h-full w-full overflow-visible"
      aria-hidden="true"
      data-testid="tab-order-overlay"
    >
      {tabOrderMarkers(doc).map((m) => (
        <g key={m.id} transform={`translate(${m.x * zoom} ${m.y * zoom})`}>
          <circle r={r} fill="#2563eb" stroke="#fff" stroke-width="1.5" />
          <text text-anchor="middle" dominant-baseline="central" font-size="10" fill="#fff">
            {m.position}
          </text>
        </g>
      ))}
    </svg>
  );
}
