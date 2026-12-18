import { useState } from 'preact/hooks';
import type { FlexAlign, FlexConfig, FlexDirection, FlexJustify, Sides } from '../core/layout/flex';
import { applyTrackList, type GridConfig, type Track } from '../core/layout/grid';

const JUSTIFY: FlexJustify[] = ['start', 'center', 'end', 'space-between', 'space-around', 'space-evenly'];
const ALIGN: FlexAlign[] = ['start', 'center', 'end', 'stretch'];
const SIDES: (keyof Sides)[] = ['top', 'right', 'bottom', 'left'];

const num = (v: string): number => {
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : 0;
};

function NumberField(props: { label: string; value: number; onChange: (v: number) => void }) {
  return (
    <label class="flex items-center justify-between gap-2">
      <span>{props.label}</span>
      <input
        type="number"
        min={0}
        class="w-20 rounded border px-1"
        value={props.value}
        onInput={(e) => props.onChange(num((e.currentTarget as HTMLInputElement).value))}
      />
    </label>
  );
}

function PaddingFields(props: { padding: Sides; onChange: (p: Sides) => void }) {
  return (
    <>
      {SIDES.map((s) => (
        <NumberField
          key={s}
          label={`Padding ${s}`}
          value={props.padding[s]}
          onChange={(v) => props.onChange({ ...props.padding, [s]: v })}
        />
      ))}
    </>
  );
}

function SelectField<T extends string>(props: {
  label: string;
  value: T;
  options: readonly T[];
  onChange: (v: T) => void;
}) {
  return (
    <label class="flex items-center justify-between gap-2">
      <span>{props.label}</span>
      <select
        class="rounded border px-1"
        value={props.value}
        onChange={(e) => props.onChange((e.currentTarget as HTMLSelectElement).value as T)}
      >
        {props.options.map((o) => (
          <option key={o} value={o}>
            {o}
          </option>
        ))}
      </select>
    </label>
  );
}

export function formatTrack(t: Track): string {
  if (t.kind === 'px') return `${t.v}px`;
  if (t.kind === 'fr') return `${t.v}fr`;
  const max = typeof t.max === 'number' ? `${t.max}px` : `${t.max.slice(3)}fr`;
  return `minmax(${t.min}px, ${max})`;
}

export function formatTrackList(tracks: readonly Track[]): string {
  return tracks.map(formatTrack).join(' ');
}

/** Track list text input. Invalid input shows a message and keeps the previous tracks (Req 9.4). */
export function TrackListInput(props: {
  label: string;
  tracks: readonly Track[];
  onChange: (t: Track[]) => void;
}) {
  const [text, setText] = useState(formatTrackList(props.tracks));
  const [error, setError] = useState<string | undefined>();
  const commit = (src: string) => {
    setText(src);
    const r = applyTrackList(props.tracks, src);
    setError(r.error);
    if (!r.error) props.onChange(r.tracks);
  };
  return (
    <label class="flex flex-col gap-1">
      <span>{props.label}</span>
      <input
        type="text"
        class="rounded border px-1"
        value={text}
        aria-invalid={error ? 'true' : 'false'}
        onInput={(e) => commit((e.currentTarget as HTMLInputElement).value)}
      />
      {error && (
        <span role="alert" class="text-xs text-red-600">
          {error}
        </span>
      )}
    </label>
  );
}

export function FlexInspector(props: { layout: FlexConfig; onChange: (l: FlexConfig) => void }) {
  const l = props.layout;
  const set = (patch: Partial<FlexConfig>) => props.onChange({ ...l, ...patch });
  return (
    <div class="flex flex-col gap-2 text-sm" aria-label="Auto-layout">
      <SelectField<FlexDirection>
        label="Direction"
        value={l.direction}
        options={['row', 'column']}
        onChange={(direction) => set({ direction })}
      />
      <label class="flex items-center justify-between gap-2">
        <span>Wrap</span>
        <input
          type="checkbox"
          checked={l.wrap}
          onChange={(e) => set({ wrap: (e.currentTarget as HTMLInputElement).checked })}
        />
      </label>
      <NumberField label="Gap" value={l.gap} onChange={(gap) => set({ gap })} />
      <PaddingFields padding={l.padding} onChange={(padding) => set({ padding })} />
      <SelectField label="Justify" value={l.justify} options={JUSTIFY} onChange={(justify) => set({ justify })} />
      <SelectField label="Align" value={l.align} options={ALIGN} onChange={(align) => set({ align })} />
    </div>
  );
}

export function GridInspector(props: { layout: GridConfig; onChange: (l: GridConfig) => void }) {
  const l = props.layout;
  const set = (patch: Partial<GridConfig>) => props.onChange({ ...l, ...patch });
  return (
    <div class="flex flex-col gap-2 text-sm" aria-label="Grid layout">
      <TrackListInput label="Columns" tracks={l.columns} onChange={(columns) => set({ columns })} />
      <TrackListInput label="Rows" tracks={l.rows} onChange={(rows) => set({ rows })} />
      <NumberField
        label="Column gap"
        value={l.gap.column}
        onChange={(column) => set({ gap: { ...l.gap, column } })}
      />
      <NumberField label="Row gap" value={l.gap.row} onChange={(row) => set({ gap: { ...l.gap, row } })} />
      <PaddingFields padding={l.padding} onChange={(padding) => set({ padding })} />
    </div>
  );
}
