# Design Document

## Overview

Stratum Studio Lite is a TypeScript web application (Preact or React, Vite, Tailwind CSS) rendered on an HTML5 Canvas 2D and SVG hybrid. A thin Tauri v2 shell hosts it in the preinstalled Windows WebView2 runtime. The design keeps heavy logic in pure TypeScript modules with no DOM dependency (document model, layout solver, tokens, serializer, contrast math, code generation). This makes the logic testable with property-based tests and keeps the UI layer thin.

Key decisions:

- **UI framework:** Preact with the `preact/compat` alias, because it has the smallest bundle. Components stay compatible with React so the choice can be reversed.
- **Document model:** Immutable document state updated through reducers. Undo/redo stores patches (or snapshots with structural sharing), so each undo step is cheap in RAM.
- **Rendering:** A retained scene graph drawn by Canvas 2D with viewport culling and offscreen tile caching. SVG is used for selection handles, Pen_Tool handles, Spacing_Overlay, and Tab_Order_Overlay. No WASM, Skia, or Vulkan (Req 19.4).
- **Layout:** A custom solver implements the Flexbox and Grid subset. It is pure and deterministic. The Preview uses real browser CSS for the same layout, which gives a reference for equivalence tests (Req 8.6).
- **Persistence:** A `StorageAdapter` interface with an IndexedDB implementation (portable and browser) and a SQLite implementation (desktop, via Tauri `tauri-plugin-sql` or `rusqlite` commands, single file in the app data directory).
- **File I/O:** A `FileAdapter` interface with a Tauri dialog and fs implementation and a browser File System Access or download/upload implementation.
- **Packaging:** Tauri v2 with the NSIS bundler (`currentUser` install mode, LZMA compression) and a GitHub Actions Windows workflow that also zips the portable build.
- **Language for tests:** Vitest with **fast-check** for property-based tests (at least 100 runs each).

## Architecture

```mermaid
flowchart TD
  subgraph UI[UI layer - Preact]
    Toolbar --- CanvasView
    Panels[Token_Panel / Inspector / ARIA_Inspector / Dev_Inspector]
    PreviewPane
  end
  subgraph Core[Core - pure TypeScript]
    Store[Document Store + History]
    Layout[Auto_Layout_Solver]
    Tokens[Token Engine]
    Comp[Component Engine]
    Ser[Serializer]
    A11y[Contrast_Checker]
    Codegen[Code Generators]
    Geo[Geometry / Viewport / Snapping]
  end
  subgraph Render[Renderer]
    Canvas2D[Canvas 2D + Tile Cache]
    SVGOverlay[SVG Overlays]
  end
  subgraph Adapters
    FA[FileAdapter]
    SA[StorageAdapter]
  end
  subgraph Native[Tauri v2 Desktop_Shell]
    Dialog[Dialog plugin]
    FS[fs plugin]
    SQLite[SQLite file]
  end
  UI --> Store
  CanvasView --> Render
  Render --> Geo
  Store --> Layout
  Store --> Tokens
  Store --> Comp
  Store --> Ser
  Panels --> A11y
  Panels --> Codegen
  PreviewPane --> Codegen
  Store --> SA
  Ser --> FA
  FA --> Dialog
  FA --> FS
  SA --> SQLite
```

### Repository layout

```
src/
  core/        document, history, layout, tokens, components, serializer, a11y, codegen, geometry
  render/      canvas renderer, tile cache, svg overlays
  ui/          panels, toolbar, preview
  adapters/    file (tauri, browser), storage (indexeddb, sqlite)
  tools/       select, shape, text, pen
src-tauri/     tauri.conf.json, capabilities, Rust shell (minimal)
.github/workflows/release-windows.yml
```

### Build phases

Phases 1 to 4 from the requirements map to modules as follows: Phase 1 covers `geometry`, `renderer`, `tools`, `history`, `serializer`, `storage`. Phase 2 covers `layout` and `tokens`. Phase 3 covers `components`, `preview`, `a11y`, `codegen`. Phase 4 covers `src-tauri` and the workflow.

## Components and Interfaces

### Viewport and Renderer (Req 1)

```ts
interface Viewport { x: number; y: number; scale: number; width: number; height: number }
const MIN_SCALE = 0.02, MAX_SCALE = 256;
function pan(v: Viewport, dx: number, dy: number): Viewport;
function zoomAt(v: Viewport, factor: number, px: number, py: number): Viewport; // clamps scale
function screenToWorld(v: Viewport, p: Point): Point;
function visibleNodes(nodes: Node[], v: Viewport): Node[]; // culling
class Renderer { invalidate(): void /* coalesced into one rAF */; }
```

`invalidate()` sets a dirty flag and schedules one `requestAnimationFrame` callback if none is pending. Static content is cached in offscreen tiles keyed by tile coordinates, zoom bucket, and a content version. Tiles are evicted by LRU with a fixed memory budget to hold the 150 to 250 MB RAM target (Req 19.3).

### Tools and Snapping (Req 2, 3, 4)

```ts
function rectFromDrag(a: Point, b: Point): Rect;                  // normalized
function snapValue(v: number, candidates: number[], threshold: number): number;
function alignmentGuides(moving: Rect, others: Rect[], threshold: number): Guide[];
function hitTestFrame(doc: Doc, p: Point, exclude: NodeId[]): NodeId | null;
```

Pen_Tool state machine: `idle -> placing -> (dragging handle) -> placing -> closed | finished`. Finishing with fewer than two anchors discards the Path.

```ts
interface Anchor { x: number; y: number; hIn?: Point; hOut?: Point }
interface PathData { anchors: Anchor[]; closed: boolean }
function pathToSvgD(p: PathData): string;
function svgDToPath(d: string): PathData; // used for round-trip verification
```

Scratchpad_Mode is a document-level flag. While true, the layout pass is skipped and Nodes can be moved freely. Layout configuration is never modified by the toggle.

### Document, History (Req 2.6, 5)

```ts
type Doc = { version: number; nodes: Record<NodeId, Node>; rootOrder: NodeId[]; tokens: TokenSet; components: ...; ... };
type Command = { apply(d: Doc): Doc };
class History {
  commit(label: string, next: Doc): void; // pushes one step, clears redo
  beginGesture(): void; endGesture(): void; // coalesces into one step
  undo(): Doc | null; redo(): Doc | null;
}
```

History holds at least 200 steps and drops the oldest beyond a configurable cap (default 500).

### Serializer (Req 6)

```ts
function serialize(doc: Doc): string;            // canonical JSON, sorted keys, 2-space indent, trailing newline
function parse(text: string): Result<Doc, ParseError>; // validates schema and version
const FORMAT_VERSION = 1;
```

Canonicalization sorts keys recursively. Arrays that represent order (children, anchors) keep their order. Collections that are sets of identified objects (nodes by id) are serialized as objects keyed by id, so they sort. Numbers are written in the shortest round-trip form, with `-0` normalized to `0`. Asset files (WebP, SVG) live beside the project file and are referenced by relative path. A schema validator (hand-written or Zod, tree-shaken) returns the JSON pointer of the first failure (Req 6.5).

### Auto_Layout_Solver (Req 8, 9)

```ts
interface FlexConfig { direction: 'row'|'column'; wrap: boolean; gap: number; padding: Sides;
  justify: 'start'|'center'|'end'|'space-between'|'space-around'|'space-evenly';
  align: 'start'|'center'|'end'|'stretch'; }
type Sizing = { mode: 'fixed'|'hug'|'fill'; value?: number };
type Track = { kind: 'px'; v: number } | { kind: 'fr'; v: number } | { kind: 'minmax'; min: number; max: number|'fr:n' };
interface GridConfig { columns: Track[]; rows: Track[]; gap: Gap; padding: Sides }
function solve(frame: FrameNode, children: LayoutChild[]): Placement[]; // pure
function parseTrackList(src: string): Result<Track[], string>;
```

Layout runs on the dirty subtree only (bottom-up for hug sizing, top-down for fill sizing). Spacing_Overlay reads the solver output and draws padding and gap bands in SVG.

### Token Engine (Req 10, 11, 12)

```ts
type TokenValue = Primitive | Composite | AliasRef; // "{group.token}"
function resolve(set: TokenSet, path: string, mode: ModeId): Result<Resolved, TokenError>;
function exportDtcg(set: TokenSet): string;     // sorted keys, $type, $value, $description
function importDtcg(text: string): { set: TokenSet; errors: TokenError[] };
```

`resolve` follows aliases with a visited set to detect cycles. A mode override map `{ [modeId]: { [tokenPath]: TokenValue } }` is consulted first, then the default value. Bindings are stored on Nodes as `{ prop: tokenPath }`. When a token changes, the store marks bound Nodes dirty and the Renderer redraws.

### Component Engine (Req 13)

```ts
interface Component { id; masterNodeId; variants: Variant[]; properties: ComponentProperty[] }
type ComponentProperty = { name; type: 'boolean'|'text'|'instance-swap'; default: unknown };
interface Instance { componentId; variantId; overrides: Record<PathInMaster, Partial<NodeProps>>; propValues: Record<string, unknown> }
function materialize(doc: Doc, instanceId: NodeId): Node; // master + variant + overrides
```

Instances store only overrides. `materialize` applies master values, then variant values, then overrides, so master edits propagate except for overridden fields.

### Preview and State (Req 14, 15)

`PreviewPane` renders an iframe (`srcdoc`) or a shadow-DOM container with generated HTML and CSS from `Codegen`, with CSS custom properties for the active Theme_Mode. Viewport_Handles set the container width, clamped to 320 px minimum with no upper limit below 1920 px. State logic is a small runtime:

```ts
type StateVar = { name; type: 'string'|'number'|'boolean'; default: string|number|boolean };
function setVar(state: Record<string, Val>, def: StateVar, raw: string|boolean): { state; valid: boolean };
function resetState(defs: StateVar[]): Record<string, Val>;
```

Text-input Nodes bound to a variable are emitted as real `<input>` elements. Edits to the design rebuild the preview through a debounced (about 100 ms) update to meet the 500 ms budget.

### Accessibility (Req 16)

```ts
function relativeLuminance(rgb: RGB): number;
function contrastRatio(fg: RGBA, bg: RGBA): number; // alpha-composites fg over bg
function wcagResult(ratio: number, largeText: boolean): { aa: boolean; aaa: boolean };
function accessibleName(node: Node): string | null;
```

Effective background is found by walking ancestors and compositing fills. Tab_Order_Overlay uses explicit tab indexes first, then document order of focusable Nodes.

### Dev_Inspector and Codegen (Req 17)

```ts
function toHtml(node: Node, ctx: CodegenCtx): string;
function toCss(node: Node, ctx: CodegenCtx): string;       // flex/grid + var(--token)
function toTailwind(node: Node, ctx: CodegenCtx): string;  // utility classes
function toSvg(path: PathData): string;
```

Only web targets exist. There is no SwiftUI or Compose generator.

### Adapters (Req 7, 20)

```ts
interface FileAdapter { open(kind: 'project'|'tokens'): Promise<{ name: string; text: string } | null>;
                        save(kind, suggestedName: string, text: string): Promise<void>; }
interface StorageAdapter { put(docId: string, entry: AutosaveEntry): Promise<void>;
                           list(docId: string): Promise<AutosaveEntry[]>; remove(docId: string): Promise<void>; }
```

`put` trims entries beyond the most recent 5 per document. A factory selects the adapter by environment: Tauri present means SQLite and native dialogs, otherwise IndexedDB and browser file APIs. In portable mode, the shell passes the `data/` folder beside the executable as the data directory. If it cannot be created, the factory falls back to IndexedDB with a user notice (Req 22.5).

### Desktop Shell and Packaging (Req 19 to 23)

- `tauri.conf.json`: `bundle.targets: ["nsis"]`, `bundle.windows.nsis.installMode: "currentUser"`, desktop shortcut enabled, `webviewInstallMode` set to `downloadBootstrapper` or `skip` with a prerequisite check that informs the user when WebView2 is missing. Capabilities grant only dialog and fs access scoped to user-selected paths and the `data/` folder.
- Rust release profile: `opt-level = "z"`, `lto = true`, `codegen-units = 1`, `panic = "abort"`, `strip = true` to keep the binary small.
- `release-windows.yml`: runs on `windows-latest`. Steps: checkout, set up Node, set up Rust, `npm ci`, `npm test`, `tauri build`, copy `StratumStudioLite.exe` and `README.txt` and `installer/StratumStudioLite-Setup.exe` into a staging folder, `Compress-Archive` to `StratumStudioLite-Portable.zip`, assert installer size under 15 MB (fail with a size report), then upload both files as artifacts. Artifacts are uploaded only if all earlier steps succeed.
- Portable mode detection: the app checks for a `portable.flag` or the absence of an installer marker and uses `data/` beside the executable. No registry writes occur in this mode.

## Data Models

```ts
interface Node { id: NodeId; type: 'frame'|'rect'|'ellipse'|'text'|'path'|'group'|'instance';
  x; y; width; height; rotation; parent: NodeId|null; children: NodeId[];
  fills: Fill[]; strokes: Stroke[]; text?: TextProps; path?: PathData;
  layout?: FlexConfig | GridConfig; sizing?: { w: Sizing; h: Sizing };
  bindings: Record<string, string>; // prop -> token path
  a11y: { role?: string; label?: string; tabIndex?: number };
  instance?: Instance; }
interface TokenSet { tokens: TokenTree; modes: Mode[]; activeMode: ModeId; overrides: Record<ModeId, Record<string, TokenValue>> }
interface ProjectFile { formatVersion: number; name: string; doc: Doc; assets: AssetRef[]; stateVars: StateVar[] }
interface AutosaveEntry { docId: string; savedAt: number; payload: string }
```

Project file example (keys sorted):

```json
{
  "assets": [],
  "doc": { "nodes": { "n1": { "height": 100, "id": "n1", "type": "frame", "width": 200, "x": 0, "y": 0 } } },
  "formatVersion": 1,
  "name": "Demo"
}
```

## Error Handling

| Situation | Behavior | Req |
|---|---|---|
| Invalid JSON or schema failure on open | Show error with JSON pointer, keep current document | 6.5 |
| Newer `formatVersion` | Refuse to open, show supported version | 6.6 |
| Autosave write failure | Non-blocking notice, editing continues | 7.6 |
| Circular or missing token alias | Error naming the token, value not applied | 10.5 |
| Malformed token in imported file | Report entry path, import the rest | 12.4 |
| Invalid grid track string | Inline validation message, previous value kept | 9.4 |
| Non-numeric input for number variable | Input marked invalid, previous value kept | 15.6 |
| File read/write failure | Show reason, document unchanged | 20.4 |
| `data/` folder not creatable | Notice, fall back to IndexedDB | 22.5 |
| Deleting a master Component with Instances | Confirm dialog with detach option | 13.7 |
| Pen path with fewer than two anchors | Path discarded | 3.6 |
| Installer size 15 MB or larger in CI | Workflow fails with size report | 23.3 |
| Any CI step fails | No artifacts published | 23.4 |

All fallible core functions return `Result<T, E>` rather than throwing. The UI maps errors to toasts or inline messages.

## Testing Strategy

- **Property-based tests:** Vitest with fast-check, at least 100 iterations each (`numRuns: 100` or more). Each test carries a comment tag `Feature: stratum-studio-lite, Property N: <title>`. Generators produce random documents, node trees, token sets, flex and grid configs, paths, and input strings.
- **Example tests:** Tool behavior, Component creation, Variant selection, tab order edits, ARIA edits, and code output snapshots.
- **Integration tests:** Preview reflow in a real browser (Playwright against the Vite build) at 320, 375, 768, 1440, and 1920 px, input binding, native dialogs through a mocked Tauri API, IndexedDB with `fake-indexeddb`, SQLite adapter against a temp file, and layout comparison against browser CSS for a fixed corpus (supports Req 8.6).
- **Smoke tests (CI):** Installer under 15 MB, ZIP contents, no Chromium or Node binaries in the bundle, no registry writes in portable mode (checked by static review of the shell code), no SwiftUI or Compose generators, and dependency checks for WASM, Skia, and Vulkan.
- **Performance checks (manual or scripted):** 55 FPS median at 2,000 Nodes (Req 1.6) and RAM usage in the 150 to 250 MB band (Req 19.3) are measured on reference hardware, not asserted in unit tests.
- **Not covered by automated tests:** Visual drawing of handles, Spacing_Overlay, and Tab_Order_Overlay get manual visual review plus unit tests on the data they draw.

## Correctness Properties

*A property is a characteristic that must hold for all valid inputs. Each property below is implemented by one fast-check test.*

### Property 1: Viewport pan and zoom invariants

*For any* viewport, pan delta, zoom factor, and pointer position, panning by (dx, dy) shifts the viewport offset by exactly (dx, dy), zooming keeps the world point under the pointer at the same screen position (when not clamped), and the resulting scale always lies within 0.02 and 256.

**Validates: Requirements 1.1, 1.2, 1.3**

### Property 2: Culling equals reference intersection

*For any* set of Nodes and any viewport, `visibleNodes` returns exactly the Nodes whose bounds intersect the viewport rectangle.

**Validates: Requirements 1.4**

### Property 3: Drag rectangle normalization

*For any* two drag points, `rectFromDrag` returns a rectangle with non-negative width and height that contains both points as opposite corners.

**Validates: Requirements 2.1**

### Property 4: Snapping chooses the nearest candidate within threshold

*For any* value, candidate list, and threshold, `snapValue` returns the nearest candidate if its distance is within the threshold, otherwise the original value.

**Validates: Requirements 2.3**

### Property 5: Alignment guides appear iff aligned

*For any* moving rectangle and other rectangles, `alignmentGuides` contains a guide for an edge or center pair if and only if their coordinates differ by no more than the threshold.

**Validates: Requirements 2.4**

### Property 6: Document operations are scoped

*For any* document and selection, deleting removes exactly the selected Nodes and their descendants, duplicating adds copies with fresh ids and unchanged originals, and grouping followed by ungrouping restores the original structure and positions.

**Validates: Requirements 2.6**

### Property 7: Path SVG round trip

*For any* valid `PathData`, `svgDToPath(pathToSvgD(p))` equals `p` (within a numeric tolerance of 1e-9).

**Validates: Requirements 3.5**

### Property 8: Scratchpad toggling preserves layout settings

*For any* document and any sequence of free moves and Scratchpad_Mode toggles, the layout configuration of every Frame is unchanged.

**Validates: Requirements 4.2**

### Property 9: Undo and redo are inverses

*For any* document and edit sequence, committing an edit then undoing yields the prior document, undoing then redoing yields the edited document, each edit adds exactly one step, and a new edit after an undo empties the redo stack.

**Validates: Requirements 5.1, 5.2, 5.3, 5.4**

### Property 10: Canonical serialization

*For any* document, every object in the serialized output has sorted keys, and serializing two structurally equal documents (including ones built with different key insertion orders) yields byte-identical text.

**Validates: Requirements 6.1, 6.2**

### Property 11: Project file round trip

*For any* valid document, `parse(serialize(doc))` yields a document equal to `doc`.

**Validates: Requirements 6.3**

### Property 12: Invalid input never replaces the document

*For any* text that is not a valid Project_File, `parse` returns an error and the store's current document is unchanged.

**Validates: Requirements 6.5**

### Property 13: Autosave retention

*For any* sequence of N autosave writes for a document, the store holds exactly min(N, 5) entries and they are the most recent ones.

**Validates: Requirements 7.7**

### Property 14: Flex layout invariants

*For any* Flex configuration and children whose total size fits, the solver places children in order along the main axis with exactly `gap` between them, keeps all children inside the padded content box, applies justify and align correctly, honors fixed, hug, and fill sizing, and matches a simple reference implementation of CSS Flexbox.

**Validates: Requirements 8.1, 8.4, 8.6**

### Property 15: Incremental layout equals full layout

*For any* document and edit (add, remove, resize, reorder, or frame resize), recomputing layout on the dirty subtree yields the same placements as a full solve.

**Validates: Requirements 8.2**

### Property 16: Grid track resolution

*For any* valid track list and available size, resolved track sizes respect fixed sizes and `minmax` bounds, and when `fr` tracks exist and space allows, resolved tracks plus gaps fill the available size. Every child placed in a cell lies within that cell.

**Validates: Requirements 9.1, 9.2**

### Property 17: Invalid track lists are rejected

*For any* malformed track string, `parseTrackList` returns an error and the Frame's previous valid track definition is unchanged.

**Validates: Requirements 9.4**

### Property 18: Alias resolution reaches the terminal value

*For any* acyclic alias chain, `resolve` returns the value of the terminal Token.

**Validates: Requirements 10.4**

### Property 19: Bad aliases produce errors

*For any* token set containing a circular alias or an alias to a missing Token, `resolve` returns an error identifying the Token and no value is applied.

**Validates: Requirements 10.5**

### Property 20: Bindings follow token values

*For any* document with bindings, the resolved value of every bound Node property equals the resolved Token value, and after changing a Token, every bound property reflects the new value while unbound properties are unchanged.

**Validates: Requirements 10.6, 10.7**

### Property 21: Theme mode resolution with fallback

*For any* token set and mode, a Token with an override in the mode resolves to the override, and a Token without one resolves to its default value.

**Validates: Requirements 11.3, 11.4**

### Property 22: DTCG export is canonical and round-trips

*For any* valid token set, `exportDtcg` output has sorted keys, and `importDtcg(exportDtcg(set))` returns a token set equal to `set` with no errors.

**Validates: Requirements 12.1, 12.3**

### Property 23: Partial import on malformed entries

*For any* token file mixing valid and malformed entries, import reports an error for each malformed entry path and imports every valid entry.

**Validates: Requirements 12.4**

### Property 24: Instances follow the master except for overrides

*For any* Component, Instance, overrides, and master edit, the materialized Instance equals the edited master with the Instance overrides and Component_Property values applied.

**Validates: Requirements 13.4, 13.6**

### Property 25: Preview width clamping

*For any* requested width, the Preview viewport width is at least 320 px, and widths from 320 px to 1920 px are applied unchanged.

**Validates: Requirements 14.3**

### Property 26: State variable binding and reset

*For any* state variable definitions and sequence of valid updates, every bound element shows the current variable value, and resetting returns all variables to their defaults.

**Validates: Requirements 15.3, 15.5**

### Property 27: Number variable rejects non-numeric input

*For any* string that is not a valid number, `setVar` on a number variable returns `valid: false` and leaves the stored value unchanged.

**Validates: Requirements 15.6**

### Property 28: Contrast ratio and WCAG thresholds

*For any* two opaque colors, the contrast ratio is symmetric in the two colors, lies in [1, 21], equals 1 for identical colors, and the AA and AAA flags match the thresholds 4.5, 3, 7, and 4.5 for normal and large text.

**Validates: Requirements 16.1, 16.2**

### Property 29: Missing accessible name is flagged

*For any* focusable Node, the ARIA_Inspector flags it as missing a label if and only if `accessibleName` returns null.

**Validates: Requirements 16.6**

### Property 30: Token-bound properties emit custom properties

*For any* Node with a Token binding on a property, the generated CSS uses `var(--<token-path>)` for that property and does not inline the resolved literal.

**Validates: Requirements 17.3**
