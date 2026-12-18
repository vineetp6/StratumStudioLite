import { useState } from 'preact/hooks';
import type { Doc, NodeId } from '../../core/document';
import {
  canConvert,
  confirmDeleteWithDetach,
  convertSelection,
  editProperty,
  propertyRows,
  requestDelete,
  selectVariant,
  variantOptions,
} from './state';

export type ComponentsPanelProps = {
  doc: Doc;
  onChange: (next: Doc) => void;
};

export function ComponentsPanel({ doc, onChange }: ComponentsPanelProps) {
  const [name, setName] = useState('Component');
  const [pending, setPending] = useState<{ id: string; warning: string } | null>(null);

  const selectedId: NodeId | undefined = doc.selection.length === 1 ? doc.selection[0] : undefined;
  const variants = selectedId ? variantOptions(doc, selectedId) : null;
  const rows = selectedId ? propertyRows(doc, selectedId) : null;

  const onDelete = (id: string) => {
    const r = requestDelete(doc, id);
    if (r.status === 'deleted') onChange(r.doc);
    else if (r.status === 'needs-confirmation') setPending({ id, warning: r.warning });
  };

  return (
    <section class="flex flex-col gap-3 p-2 text-sm" aria-label="Components">
      <div class="flex gap-2">
        <input class="flex-1 rounded border px-1" value={name} onInput={(e) => setName((e.currentTarget as HTMLInputElement).value)} />
        <button
          type="button"
          disabled={!canConvert(doc)}
          onClick={() => onChange(convertSelection(doc, name).doc)}
        >
          Convert to component
        </button>
      </div>

      {variants && selectedId && (
        <label class="flex items-center justify-between gap-2">
          <span>Variant</span>
          <select
            value={variants.find((v) => v.selected)?.id}
            onChange={(e) => onChange(selectVariant(doc, selectedId, (e.currentTarget as HTMLSelectElement).value))}
          >
            {variants.map((v) => (
              <option key={v.id} value={v.id}>
                {v.name}
              </option>
            ))}
          </select>
        </label>
      )}

      {rows && selectedId && rows.length > 0 && (
        <div class="flex flex-col gap-1">
          {rows.map((r) => (
            <label key={r.name} class="flex items-center justify-between gap-2">
              <span>{r.name}</span>
              {r.type === 'boolean' ? (
                <input
                  type="checkbox"
                  checked={r.value === true}
                  onChange={(e) => onChange(editProperty(doc, selectedId, r.name, r.type, (e.currentTarget as HTMLInputElement).checked))}
                />
              ) : r.type === 'text' ? (
                <input
                  class="rounded border px-1"
                  value={String(r.value)}
                  onInput={(e) => onChange(editProperty(doc, selectedId, r.name, r.type, (e.currentTarget as HTMLInputElement).value))}
                />
              ) : (
                <select
                  value={String(r.value)}
                  onChange={(e) => onChange(editProperty(doc, selectedId, r.name, r.type, (e.currentTarget as HTMLSelectElement).value))}
                >
                  <option value="">(none)</option>
                  {r.choices.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              )}
            </label>
          ))}
        </div>
      )}

      <ul class="flex flex-col gap-1">
        {Object.values(doc.components).map((c) => (
          <li key={c.id} class="flex items-center justify-between">
            <span>{c.name}</span>
            <button type="button" onClick={() => onDelete(c.id)}>
              Delete
            </button>
          </li>
        ))}
      </ul>

      {pending && (
        <div role="alertdialog" aria-label="Delete component" class="rounded border p-2">
          <p>{pending.warning}</p>
          <div class="mt-2 flex gap-2">
            <button
              type="button"
              onClick={() => {
                onChange(confirmDeleteWithDetach(doc, pending.id));
                setPending(null);
              }}
            >
              Detach instances and delete
            </button>
            <button type="button" onClick={() => setPending(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
