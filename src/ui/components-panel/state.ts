/** Pure helpers for the Components panel (Req 13.2, 13.5, 13.6, 13.7). */
import {
  convertToComponent,
  deleteComponent,
  setInstanceProperty,
  setInstanceVariant,
  type Component,
  type ComponentId,
  type ComponentPropertyType,
  type VariantId,
} from '../../core/components';
import type { Doc, NodeId } from '../../core/document';

export type VariantOption = { id: VariantId; name: string; selected: boolean };

/** Variants of the Instance's component, or null if the node is not an Instance. */
export function variantOptions(doc: Doc, instanceId: NodeId): VariantOption[] | null {
  const inst = doc.nodes[instanceId]?.instance;
  const comp = inst ? doc.components[inst.componentId] : undefined;
  if (!inst || !comp) return null;
  return comp.variants.map((v) => ({ id: v.id, name: v.name, selected: v.id === inst.variantId }));
}

export function selectVariant(doc: Doc, instanceId: NodeId, variantId: VariantId): Doc {
  return setInstanceVariant(doc, instanceId, variantId);
}

export type SwapChoice = { id: ComponentId; name: string };

export type PropertyRow = {
  name: string;
  type: ComponentPropertyType;
  value: boolean | string;
  /** Candidate components for instance-swap rows (empty otherwise). */
  choices: SwapChoice[];
};

/** Editor rows for an Instance: current value is the set value or the property default. */
export function propertyRows(doc: Doc, instanceId: NodeId): PropertyRow[] | null {
  const inst = doc.nodes[instanceId]?.instance;
  const comp: Component | undefined = inst ? doc.components[inst.componentId] : undefined;
  if (!inst || !comp) return null;
  const others = Object.values(doc.components)
    .filter((c) => c.id !== comp.id)
    .map((c) => ({ id: c.id, name: c.name }));
  return comp.properties.map((p) => ({
    name: p.name,
    type: p.type,
    value: Object.hasOwn(inst.propValues, p.name) ? inst.propValues[p.name] : p.default,
    choices: p.type === 'instance-swap' ? others : [],
  }));
}

/** Coerces raw form input to the value type a property expects. */
export function coercePropertyValue(type: ComponentPropertyType, raw: boolean | string): boolean | string {
  if (type === 'boolean') return typeof raw === 'boolean' ? raw : raw === 'true';
  return String(raw);
}

export function editProperty(
  doc: Doc,
  instanceId: NodeId,
  name: string,
  type: ComponentPropertyType,
  raw: boolean | string,
): Doc {
  return setInstanceProperty(doc, instanceId, name, coercePropertyValue(type, raw));
}

/** Convert-to-component is available when the selection is non-empty. */
export function canConvert(doc: Doc): boolean {
  return doc.selection.length > 0;
}

export function convertSelection(doc: Doc, name: string): { doc: Doc; componentId: ComponentId | null } {
  return convertToComponent(doc, doc.selection, name.trim() || 'Component');
}

export function deleteWarning(name: string, instanceCount: number): string {
  const noun = instanceCount === 1 ? 'instance' : 'instances';
  return `"${name}" has ${instanceCount} ${noun}. Deleting it requires detaching them (they become plain nodes).`;
}

export type DeleteRequest =
  | { status: 'deleted'; doc: Doc }
  | { status: 'needs-confirmation'; doc: Doc; instanceCount: number; warning: string }
  | { status: 'not-found'; doc: Doc };

/** First step of master deletion: deletes only when no Instances exist, otherwise returns a warning. */
export function requestDelete(doc: Doc, componentId: ComponentId): DeleteRequest {
  const comp = doc.components[componentId];
  if (!comp) return { status: 'not-found', doc };
  const r = deleteComponent(doc, componentId);
  if (r.deleted) return { status: 'deleted', doc: r.doc };
  return {
    status: 'needs-confirmation',
    doc,
    instanceCount: r.instanceCount,
    warning: deleteWarning(comp.name, r.instanceCount),
  };
}

/** Second step: user chose to detach all Instances and delete the master. */
export function confirmDeleteWithDetach(doc: Doc, componentId: ComponentId): Doc {
  return deleteComponent(doc, componentId, { detach: true }).doc;
}
