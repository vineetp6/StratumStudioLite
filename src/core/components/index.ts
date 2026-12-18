/**
 * Component engine (Req 13): pure, immutable reducers over Doc.
 *
 * Instances store only overrides. `materialize` applies, in order: master
 * values, the selected variant's overrides, the instance's overrides, then
 * Component_Property values. Master edits therefore propagate to instances
 * except for fields an instance overrides.
 */
import {
  addNode,
  createNode,
  deleteNodes,
  groupNodes,
  newId,
  topLevelNodeIds,
  type Doc,
  type Node,
  type NodeId,
} from '../document';
import type {
  Component,
  ComponentId,
  ComponentProperty,
  MaterializedNode,
  NodeProps,
  PathInMaster,
  Variant,
  VariantId,
} from './types';

export * from './types';

// ----------------------------------------------------------------- helpers

/** Resolves a PathInMaster to a master-tree node id, or null if invalid. */
export function resolvePath(doc: Doc, masterId: NodeId, path: PathInMaster): NodeId | null {
  let cur = doc.nodes[masterId];
  if (!cur) return null;
  if (path === '') return cur.id;
  for (const seg of path.split('/')) {
    if (!/^\d+$/.test(seg)) return null;
    const next = cur.children[Number(seg)];
    if (next === undefined || !doc.nodes[next]) return null;
    cur = doc.nodes[next];
  }
  return cur.id;
}

function withComponent(doc: Doc, c: Component): Doc {
  return { ...doc, components: { ...doc.components, [c.id]: c } };
}

function withNode(doc: Doc, n: Node): Doc {
  return { ...doc, nodes: { ...doc.nodes, [n.id]: n } };
}

function isEmptyProps(p: NodeProps): boolean {
  return Object.keys(p).length === 0;
}

function mergeOverride(
  table: Record<PathInMaster, NodeProps>,
  path: PathInMaster,
  props: NodeProps,
): Record<PathInMaster, NodeProps> {
  const merged: NodeProps = { ...table[path], ...props };
  const next = { ...table };
  if (isEmptyProps(merged)) delete next[path];
  else next[path] = merged;
  return next;
}

/** Instance nodes that reference the component. */
export function instancesOf(doc: Doc, componentId: ComponentId): NodeId[] {
  return Object.values(doc.nodes)
    .filter((n) => n.instance?.componentId === componentId)
    .map((n) => n.id);
}

export function componentForMaster(doc: Doc, masterNodeId: NodeId): Component | null {
  return Object.values(doc.components).find((c) => c.masterNodeId === masterNodeId) ?? null;
}

// ------------------------------------------------------ convert to component

/**
 * Converts the selection (or `ids`) into a master Component (Req 13.1).
 * One node becomes the master directly; several nodes sharing a parent are
 * grouped first and the group becomes the master. Returns componentId null
 * (doc unchanged) if nothing valid, nodes do not share a parent, or the node
 * is already an instance or master.
 */
export function convertToComponent(
  doc: Doc,
  ids: readonly NodeId[] = doc.selection,
  name = 'Component',
): { doc: Doc; componentId: ComponentId | null } {
  const roots = topLevelNodeIds(doc, ids);
  if (roots.length === 0) return { doc, componentId: null };
  let cur = doc;
  let masterId: NodeId;
  if (roots.length === 1) {
    masterId = roots[0];
  } else {
    cur = groupNodes(doc, roots);
    if (cur === doc) return { doc, componentId: null };
    masterId = cur.selection[0];
  }
  const master = cur.nodes[masterId];
  if (master.instance || componentForMaster(cur, masterId)) return { doc, componentId: null };

  const minted = newId(cur);
  const variant = newId(minted.doc);
  const component: Component = {
    id: `c${minted.id}`,
    name,
    masterNodeId: masterId,
    variants: [{ id: `v${variant.id}`, name: 'Default', overrides: {} }],
    properties: [],
  };
  return {
    doc: { ...withComponent(variant.doc, component), selection: [masterId] },
    componentId: component.id,
  };
}

// ------------------------------------------------------------------ variants

/** Adds a variant (e.g. Hover, Active, Error, Disabled). Names must be unique and non-empty (Req 13.2). */
export function addVariant(
  doc: Doc,
  componentId: ComponentId,
  name: string,
  overrides: Record<PathInMaster, NodeProps> = {},
): { doc: Doc; variantId: VariantId | null } {
  const c = doc.components[componentId];
  const trimmed = name.trim();
  if (!c || trimmed === '' || c.variants.some((v) => v.name === trimmed)) return { doc, variantId: null };
  const minted = newId(doc);
  const variant: Variant = { id: `v${minted.id}`, name: trimmed, overrides };
  return {
    doc: withComponent(minted.doc, { ...c, variants: [...c.variants, variant] }),
    variantId: variant.id,
  };
}

/** Merges `props` into a variant's overrides at `path`. Empty `props` entries are removed. */
export function setVariantOverride(
  doc: Doc,
  componentId: ComponentId,
  variantId: VariantId,
  path: PathInMaster,
  props: NodeProps,
): Doc {
  const c = doc.components[componentId];
  if (!c || resolvePath(doc, c.masterNodeId, path) === null) return doc;
  if (!c.variants.some((v) => v.id === variantId)) return doc;
  const variants = c.variants.map((v) =>
    v.id === variantId ? { ...v, overrides: mergeOverride(v.overrides, path, props) } : v,
  );
  return withComponent(doc, { ...c, variants });
}

// ---------------------------------------------------------------- properties

function defaultMatchesType(p: ComponentProperty): boolean {
  return p.type === 'boolean' ? typeof p.default === 'boolean' : typeof p.default === 'string';
}

/** Defines a Component_Property (boolean, text or instance-swap) (Req 13.6). */
export function addProperty(doc: Doc, componentId: ComponentId, prop: ComponentProperty): Doc {
  const c = doc.components[componentId];
  if (!c || prop.name === '' || c.properties.some((p) => p.name === prop.name)) return doc;
  if (!defaultMatchesType(prop) || resolvePath(doc, c.masterNodeId, prop.targetPath) === null) return doc;
  return withComponent(doc, { ...c, properties: [...c.properties, { ...prop }] });
}

// ----------------------------------------------------------------- instances

/** Places an Instance linked to the master (Req 13.3). */
export function createInstance(
  doc: Doc,
  componentId: ComponentId,
  x = 0,
  y = 0,
  parentId: NodeId | null = null,
): { doc: Doc; instanceId: NodeId | null } {
  const c = doc.components[componentId];
  const master = c && doc.nodes[c.masterNodeId];
  if (!c || !master) return { doc, instanceId: null };
  if (parentId !== null && !(parentId in doc.nodes)) return { doc, instanceId: null };
  const minted = newId(doc);
  const node = createNode(minted.id, 'instance', {
    x,
    y,
    width: master.width,
    height: master.height,
    instance: { componentId, variantId: c.variants[0].id, overrides: {}, propValues: {} },
  });
  return { doc: addNode(minted.doc, node, parentId), instanceId: node.id };
}

function updateInstance(
  doc: Doc,
  instanceId: NodeId,
  f: (inst: NonNullable<Node['instance']>, c: Component) => NonNullable<Node['instance']> | null,
): Doc {
  const n = doc.nodes[instanceId];
  const c = n?.instance && doc.components[n.instance.componentId];
  if (!n || !n.instance || !c) return doc;
  const next = f(n.instance, c);
  return next === null ? doc : withNode(doc, { ...n, instance: next });
}

/** Selects the variant an Instance renders (Req 13.5). */
export function setInstanceVariant(doc: Doc, instanceId: NodeId, variantId: VariantId): Doc {
  return updateInstance(doc, instanceId, (inst, c) =>
    c.variants.some((v) => v.id === variantId) ? { ...inst, variantId } : null,
  );
}

/** Merges property overrides for the master node at `path` into the Instance. */
export function setInstanceOverride(doc: Doc, instanceId: NodeId, path: PathInMaster, props: NodeProps): Doc {
  return updateInstance(doc, instanceId, (inst, c) =>
    resolvePath(doc, c.masterNodeId, path) === null
      ? null
      : { ...inst, overrides: mergeOverride(inst.overrides, path, props) },
  );
}

/** Removes all overrides at `path`, so the Instance follows the master again. */
export function clearInstanceOverride(doc: Doc, instanceId: NodeId, path: PathInMaster): Doc {
  return updateInstance(doc, instanceId, (inst) => {
    if (!(path in inst.overrides)) return null;
    const overrides = { ...inst.overrides };
    delete overrides[path];
    return { ...inst, overrides };
  });
}

/** Sets a Component_Property value on an Instance. Ill-typed values are rejected. */
export function setInstanceProperty(
  doc: Doc,
  instanceId: NodeId,
  name: string,
  value: boolean | string,
): Doc {
  return updateInstance(doc, instanceId, (inst, c) => {
    const def = c.properties.find((p) => p.name === name);
    if (!def) return null;
    if (def.type === 'boolean' ? typeof value !== 'boolean' : typeof value !== 'string') return null;
    if (def.type === 'instance-swap' && value !== '' && !Object.hasOwn(doc.components, String(value))) return null;
    return { ...inst, propValues: { ...inst.propValues, [name]: value } };
  });
}

// --------------------------------------------------------------- materialize

/**
 * Resolves an Instance into a concrete node tree: master + variant +
 * overrides + property values (Req 13.4, 13.5, 13.6). The root takes the
 * instance node's id, parent, x, y and rotation. Descendant ids are
 * `<instanceId>/<path>`. Returns null if the instance or master is missing.
 */
export function materialize(doc: Doc, instanceId: NodeId): MaterializedNode | null {
  const inst = doc.nodes[instanceId];
  const data = inst?.instance;
  const comp = data && doc.components[data.componentId];
  if (!inst || !data || !comp || !doc.nodes[comp.masterNodeId]) return null;
  const variant = comp.variants.find((v) => v.id === data.variantId) ?? comp.variants[0];

  const build = (masterNodeId: NodeId, path: PathInMaster, parent: NodeId | null): MaterializedNode => {
    const src = doc.nodes[masterNodeId];
    const id = path === '' ? instanceId : `${instanceId}/${path}`;
    let out: Node = {
      ...src,
      id,
      parent,
      children: [],
      ...variant?.overrides[path],
      ...data.overrides[path],
    };
    delete out.instance;
    let swapped = false;
    for (const prop of comp.properties) {
      if (prop.targetPath !== path) continue;
      const value = prop.name in data.propValues ? data.propValues[prop.name] : prop.default;
      if (prop.type === 'boolean') {
        out = { ...out, visible: value as boolean };
      } else if (prop.type === 'text') {
        out = { ...out, text: { ...out.text, content: value as string } };
      } else if (typeof value === 'string' && Object.hasOwn(doc.components, value)) {
        const target = doc.components[value];
        out = {
          ...out,
          type: 'instance',
          instance: { componentId: target.id, variantId: target.variants[0].id, overrides: {}, propValues: {} },
        };
        swapped = true;
      }
    }
    if (path === '') out = { ...out, x: inst.x, y: inst.y, rotation: inst.rotation, parent: inst.parent };
    const children = swapped
      ? []
      : src.children.map((cid, i) => build(cid, path === '' ? `${i}` : `${path}/${i}`, id));
    return { ...out, children };
  };
  return build(comp.masterNodeId, '', inst.parent);
}

// -------------------------------------------------------------------- detach

/**
 * Converts an Instance into ordinary nodes carrying its current materialized
 * look. The root keeps the instance's id and position in the tree; descendants
 * get fresh ids.
 */
export function detachInstance(doc: Doc, instanceId: NodeId): Doc {
  const tree = materialize(doc, instanceId);
  if (!tree) return doc;
  let cur = doc;
  const nodes: Record<NodeId, Node> = {};
  const flatten = (m: MaterializedNode, id: NodeId): void => {
    const childIds = m.children.map(() => {
      const minted = newId(cur);
      cur = minted.doc;
      return minted.id;
    });
    m.children.forEach((c, i) => flatten(c, childIds[i]));
    const { children: _c, ...rest } = m;
    void _c;
    nodes[id] = { ...rest, id, children: childIds };
    for (const cid of childIds) nodes[cid] = { ...nodes[cid], parent: id };
  };
  flatten(tree, instanceId);
  // The instance node's own parent link is preserved by materialize (root parent).
  return { ...cur, nodes: { ...cur.nodes, ...nodes } };
}

// -------------------------------------------------------------------- delete

/**
 * Deletes a master Component and its master nodes (Req 13.7). If Instances
 * exist and `detach` is false, nothing is deleted and `instanceCount` lets the
 * caller warn the user; call again with `detach: true` to detach them first.
 */
export function deleteComponent(
  doc: Doc,
  componentId: ComponentId,
  options: { detach?: boolean } = {},
): { doc: Doc; instanceCount: number; deleted: boolean } {
  const c = doc.components[componentId];
  if (!c) return { doc, instanceCount: 0, deleted: false };
  const instances = instancesOf(doc, componentId);
  if (instances.length > 0 && !options.detach) return { doc, instanceCount: instances.length, deleted: false };

  let cur = doc;
  for (const id of instances) cur = detachInstance(cur, id);
  cur = deleteNodes(cur, [c.masterNodeId]);
  const components = { ...cur.components };
  delete components[componentId];
  return { doc: { ...cur, components }, instanceCount: instances.length, deleted: true };
}
