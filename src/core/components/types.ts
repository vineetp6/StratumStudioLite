/** Component engine data types (Req 13). Type-only; no runtime imports. */
import type { Node } from '../document';

export type ComponentId = string;
export type VariantId = string;

/** Node properties an override may change. */
export type NodeProps = Partial<
  Pick<
    Node,
    'x' | 'y' | 'width' | 'height' | 'rotation' | 'fills' | 'strokes' | 'text' | 'path' | 'bindings' | 'a11y' | 'visible'
  >
>;

/**
 * Path from the master root to a descendant: child indices joined by "/".
 * The master root itself is the empty string.
 */
export type PathInMaster = string;

export const VARIANT_PRESETS = ['Default', 'Hover', 'Active', 'Error', 'Disabled'] as const;

export interface Variant {
  id: VariantId;
  name: string;
  /** Property changes applied on top of the master when this variant is chosen. */
  overrides: Record<PathInMaster, NodeProps>;
}

export type ComponentPropertyType = 'boolean' | 'text' | 'instance-swap';

/**
 * A Component_Property drives one node of the master, found by `targetPath`:
 * boolean -> `visible`, text -> `text.content`, instance-swap -> the target
 * becomes an instance of the component whose id is the value.
 */
export interface ComponentProperty {
  name: string;
  type: ComponentPropertyType;
  default: boolean | string;
  targetPath: PathInMaster;
}

export interface Component {
  id: ComponentId;
  name: string;
  masterNodeId: string;
  variants: Variant[];
  properties: ComponentProperty[];
}

export interface Instance {
  componentId: ComponentId;
  variantId: VariantId;
  overrides: Record<PathInMaster, NodeProps>;
  propValues: Record<string, boolean | string>;
}

/** A materialized node tree: like Node, but children are inlined. */
export type MaterializedNode = Omit<Node, 'children'> & { children: MaterializedNode[] };
