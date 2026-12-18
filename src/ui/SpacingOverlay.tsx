import type { SpacingOverlayData } from '../render/spacing-overlay';

export interface SpacingOverlayProps {
  data: SpacingOverlayData;
  /** Frame position and size in screen space (after viewport transform). */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Screen pixels per document unit. */
  zoom?: number;
}

/** SVG overlay drawing padding/gap bands and grid track boundaries (Req 8.5, 9.5). */
export function SpacingOverlay({ data, x, y, width, height, zoom = 1 }: SpacingOverlayProps) {
  return (
    <svg
      class="pointer-events-none absolute overflow-visible"
      style={{ left: `${x}px`, top: `${y}px` }}
      width={width}
      height={height}
      aria-hidden="true"
      data-testid="spacing-overlay"
    >
      <g transform={`scale(${zoom})`}>
        {data.rects.map((r, i) => (
          <g key={i}>
            <rect
              x={r.x}
              y={r.y}
              width={r.width}
              height={r.height}
              fill={r.kind === 'padding' ? 'rgba(34,197,94,0.25)' : 'rgba(249,115,22,0.35)'}
            />
            <text
              x={r.x + r.width / 2}
              y={r.y + r.height / 2}
              font-size={10 / zoom}
              text-anchor="middle"
              dominant-baseline="central"
              fill="#111"
            >
              {Math.round(r.value * 100) / 100}
            </text>
          </g>
        ))}
        {data.lines.map((l, i) => (
          <line
            key={i}
            x1={l.orientation === 'vertical' ? l.position : l.from}
            x2={l.orientation === 'vertical' ? l.position : l.to}
            y1={l.orientation === 'vertical' ? l.from : l.position}
            y2={l.orientation === 'vertical' ? l.to : l.position}
            stroke="#a855f7"
            stroke-width={1 / zoom}
            stroke-dasharray={`${4 / zoom} ${3 / zoom}`}
          />
        ))}
      </g>
    </svg>
  );
}
