export type ModeId = string;

export type PrimitiveType = 'color' | 'dimension' | 'number' | 'boolean';
export type CompositeType = 'typography' | 'shadow' | 'border' | 'gradient';
export type TokenType = PrimitiveType | CompositeType;

export const PRIMITIVE_TYPES: readonly PrimitiveType[] = ['color', 'dimension', 'number', 'boolean'];
export const COMPOSITE_TYPES: readonly CompositeType[] = ['typography', 'shadow', 'border', 'gradient'];

export type DimensionValue = { value: number; unit: 'px' | 'rem' };

export type ColorValue = string; // e.g. "#rrggbb" or "#rrggbbaa"
export type PrimitiveValue = ColorValue | DimensionValue | number | boolean;

export type TypographyValue = {
  fontFamily: string;
  fontSize: DimensionValue;
  fontWeight: number;
  lineHeight: number;
  letterSpacing?: DimensionValue;
};
export type ShadowValue = {
  color: ColorValue;
  offsetX: DimensionValue;
  offsetY: DimensionValue;
  blur: DimensionValue;
  spread: DimensionValue;
};
export type BorderValue = {
  color: ColorValue;
  width: DimensionValue;
  style: 'solid' | 'dashed' | 'dotted';
};
export type GradientStop = { color: ColorValue; position: number };
export type GradientValue = { stops: GradientStop[]; angle?: number };

export type Composite = TypographyValue | ShadowValue | BorderValue | GradientValue;

/** Alias reference of the form "{group.token}". */
export type AliasRef = string;
export type TokenValue = PrimitiveValue | Composite | AliasRef;

/** A resolved value contains no alias reference at the top level. */
export type ResolvedValue = Exclude<TokenValue, AliasRef> | ColorValue;

export type Token = {
  $type: TokenType;
  $value: TokenValue;
  $description?: string;
};

/** Nested groups of tokens. A node with `$value` is a token, otherwise a group. */
export type TokenGroup = { [key: string]: Token | TokenGroup };
export type TokenTree = TokenGroup;

export type Mode = { id: ModeId; name: string };

export type TokenSet = {
  tokens: TokenTree;
  modes: Mode[];
  activeMode: ModeId;
  /** Per-mode overrides keyed by dotted token path. Consulted before the default value. */
  overrides: Record<ModeId, Record<string, TokenValue>>;
};

export type Resolved = { type: TokenType; value: ResolvedValue };

export type TokenError =
  | { kind: 'missing'; path: string; target: string }
  | { kind: 'cycle'; path: string; chain: string[] };
