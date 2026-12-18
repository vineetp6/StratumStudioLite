# Implementation Plan: Stratum Studio Lite

## Overview

Implementation is in TypeScript (Preact, Vite, Tailwind, Vitest, fast-check) with a minimal Rust shell from Tauri v2. Pure core modules are built and tested first, then UI and adapters, then desktop packaging. Property tests are optional tasks (marked `*`) and each maps to one design property.

## Tasks

- [x] 1. Scaffold the project
  - Create the Vite + TypeScript + Preact (with `preact/compat` alias) + Tailwind project with the folder layout `src/core`, `src/render`, `src/ui`, `src/adapters`, `src/tools`
  - Configure Vitest and fast-check, ESLint, and a `Result<T, E>` helper
  - Add a CI-friendly `npm test` script that runs once (no watch mode)
  - _Requirements: 18.1, 18.2, 19.4_

- [x] 2. Viewport and Renderer
  - [x] 2.1 Implement viewport math
    - Implement `pan`, `zoomAt` (pointer-anchored, clamped to 0.02 to 256), and `screenToWorld`
    - _Requirements: 1.1, 1.2, 1.3_
  - [x]* 2.2 Write property test for viewport pan and zoom invariants
    - **Property 1: Viewport pan and zoom invariants**
    - **Validates: Requirements 1.1, 1.2, 1.3**
  - [x] 2.3 Implement viewport culling
    - Implement `visibleNodes` using bounds intersection
    - _Requirements: 1.4_
  - [x]* 2.4 Write property test for culling
    - **Property 2: Culling equals reference intersection**
    - **Validates: Requirements 1.4**
  - [x] 2.5 Implement the Canvas 2D Renderer
    - Coalesce invalidations into one `requestAnimationFrame` draw per frame
    - Add offscreen tile cache with LRU eviction and a memory budget
    - Draw nodes (frames, rectangles, ellipses, text, paths) and wire up pan and zoom input
    - _Requirements: 1.1, 1.2, 1.4, 1.5, 18.5, 19.3, 19.4_

- [x] 3. Document model and History
  - [x] 3.1 Implement the document model and reducers
    - Define `Node`, `Doc`, and ids; implement select, delete, duplicate, group, ungroup, and reorder reducers
    - _Requirements: 2.6_
  - [x]* 3.2 Write property test for scoped document operations
    - **Property 6: Document operations are scoped**
    - **Validates: Requirements 2.6**
  - [x] 3.3 Implement History
    - Implement `commit`, `beginGesture`/`endGesture`, `undo`, `redo`, redo clearing on new edit, and a retention cap of at least 200 steps
    - _Requirements: 5.1, 5.2, 5.3, 5.4, 5.5, 5.6_
  - [x]* 3.4 Write property test for undo and redo
    - **Property 9: Undo and redo are inverses**
    - **Validates: Requirements 5.1, 5.2, 5.3, 5.4**

- [x] 4. Tools
  - [x] 4.1 Implement geometry helpers for tools
    - Implement `rectFromDrag`, `snapValue`, and `alignmentGuides`
    - _Requirements: 2.1, 2.3, 2.4_
  - [x]* 4.2 Write property test for drag rectangle normalization
    - **Property 3: Drag rectangle normalization**
    - **Validates: Requirements 2.1**
  - [x]* 4.3 Write property test for snapping
    - **Property 4: Snapping chooses the nearest candidate within threshold**
    - **Validates: Requirements 2.3**
  - [x]* 4.4 Write property test for alignment guides
    - **Property 5: Alignment guides appear iff aligned**
    - **Validates: Requirements 2.4**
  - [x] 4.5 Implement shape, frame, text, and selection tools
    - Rectangle, ellipse, frame, and text creation; drop-to-reparent via `hitTestFrame`; snapping and guide overlay; example tests for text creation and reparenting
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6_
  - [x] 4.6 Implement the Pen_Tool and SVG path conversion
    - Implement the state machine (corner click, curve drag with symmetric handles, close path, discard when fewer than two anchors), live handle overlay, `pathToSvgD`, and `svgDToPath`
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6_
  - [x]* 4.7 Write property test for path SVG round trip
    - **Property 7: Path SVG round trip**
    - **Validates: Requirements 3.5**
  - [x] 4.8 Implement Scratchpad_Mode
    - Add the document flag that skips the layout pass and allows free placement without changing layout settings
    - _Requirements: 4.1, 4.2, 4.3_
  - [x]* 4.9 Write property test for Scratchpad toggling
    - **Property 8: Scratchpad toggling preserves layout settings**
    - **Validates: Requirements 4.2**

- [x] 5. Serializer
  - [x] 5.1 Implement canonical serialize and parse
    - Recursive sorted keys, 2-space indent, trailing newline, number normalization, `formatVersion`, schema validation with JSON-pointer errors, newer-version refusal, relative asset references
    - _Requirements: 6.1, 6.2, 6.3, 6.4, 6.5, 6.6, 6.7_
  - [x]* 5.2 Write property test for canonical serialization
    - **Property 10: Canonical serialization**
    - **Validates: Requirements 6.1, 6.2**
  - [x]* 5.3 Write property test for the project file round trip
    - **Property 11: Project file round trip**
    - **Validates: Requirements 6.3**
  - [x]* 5.4 Write property test for invalid input handling
    - **Property 12: Invalid input never replaces the document**
    - **Validates: Requirements 6.5**

- [x] 6. Storage and file adapters
  - [x] 6.1 Implement the IndexedDB StorageAdapter
    - Implement `put`, `list`, `remove` with retention of the most recent 5 entries per document
    - _Requirements: 7.3, 7.7_
  - [x]* 6.2 Write property test for autosave retention
    - **Property 13: Autosave retention**
    - **Validates: Requirements 7.7**
  - [x] 6.3 Implement the browser FileAdapter
    - Open and save using File System Access with download and upload fallback; surface read and write errors without changing the document
    - _Requirements: 20.4, 20.5_
  - [x] 6.4 Wire autosave and recovery
    - Autosave at most every 10 seconds while dirty, recovery prompt on startup, removal of autosave on save, non-blocking notice on write failure
    - _Requirements: 7.1, 7.2, 7.5, 7.6_

- [x] 7. Checkpoint - Phase 1 complete
  - Ensure all tests pass, ask the user if questions arise.

- [x] 8. Auto-Layout
  - [x] 8.1 Implement the Flexbox solver
    - Direction, wrap, gap, padding, justify, align, fixed/hug/fill sizing, and CSS shrink-based overflow
    - _Requirements: 8.1, 8.4, 8.6, 8.7_
  - [x]* 8.2 Write property test for flex layout invariants
    - **Property 14: Flex layout invariants**
    - **Validates: Requirements 8.1, 8.4, 8.6**
  - [x] 8.3 Implement incremental layout
    - Recompute the dirty subtree on add, remove, resize, reorder, and frame resize
    - _Requirements: 8.2, 8.3_
  - [x]* 8.4 Write property test for incremental layout
    - **Property 15: Incremental layout equals full layout**
    - **Validates: Requirements 8.2**
  - [x] 8.5 Implement the Grid solver
    - Track parsing for px, `fr`, and `minmax()`, track resolution, and cell placement; reject invalid track lists and keep the previous value
    - _Requirements: 9.1, 9.2, 9.3, 9.4_
  - [x]* 8.6 Write property test for grid track resolution
    - **Property 16: Grid track resolution**
    - **Validates: Requirements 9.1, 9.2**
  - [x]* 8.7 Write property test for invalid track lists
    - **Property 17: Invalid track lists are rejected**
    - **Validates: Requirements 9.4**
  - [x] 8.8 Implement the Spacing_Overlay
    - SVG overlay for padding, gap, and grid tracks on a selected Auto-Layout Frame, plus Auto-Layout inspector controls
    - _Requirements: 8.5, 9.5_

- [x] 9. Design tokens
  - [x] 9.1 Implement token resolution
    - Primitive and composite types, alias resolution with cycle and missing-target errors
    - _Requirements: 10.2, 10.3, 10.4, 10.5_
  - [x]* 9.2 Write property test for alias resolution
    - **Property 18: Alias resolution reaches the terminal value**
    - **Validates: Requirements 10.4**
  - [x]* 9.3 Write property test for bad aliases
    - **Property 19: Bad aliases produce errors**
    - **Validates: Requirements 10.5**
  - [x] 9.4 Implement node-to-token bindings
    - Apply resolved values and mark bound nodes dirty when tokens change
    - _Requirements: 10.6, 10.7_
  - [x]* 9.5 Write property test for bindings
    - **Property 20: Bindings follow token values**
    - **Validates: Requirements 10.6, 10.7**
  - [x] 9.6 Implement theme modes
    - Unlimited modes, per-mode overrides, default fallback, and active mode switching
    - _Requirements: 11.1, 11.2, 11.3, 11.4_
  - [x]* 9.7 Write property test for theme mode resolution
    - **Property 21: Theme mode resolution with fallback**
    - **Validates: Requirements 11.3, 11.4**
  - [x] 9.8 Implement DTCG export and import
    - Sorted-key `.tokens.json` export, import with per-entry error reporting
    - _Requirements: 12.1, 12.2, 12.4, 12.5_
  - [x]* 9.9 Write property test for DTCG round trip
    - **Property 22: DTCG export is canonical and round-trips**
    - **Validates: Requirements 12.1, 12.3**
  - [x]* 9.10 Write property test for partial import
    - **Property 23: Partial import on malformed entries**
    - **Validates: Requirements 12.4**
  - [x] 9.11 Build the Token_Panel UI
    - Create, edit, rename, group, delete tokens; mode switcher; import and export actions
    - _Requirements: 10.1, 11.1, 11.2, 11.3, 12.1, 12.2_

- [x] 10. Checkpoint - Phase 2 complete
  - Ensure all tests pass, ask the user if questions arise.

- [x] 11. Components and variants
  - [x] 11.1 Implement the Component engine
    - Convert selection to Component, Variants, Instances with overrides, typed Component_Properties, and `materialize`
    - _Requirements: 13.1, 13.2, 13.3, 13.4, 13.5, 13.6_
  - [x]* 11.2 Write property test for instance materialization
    - **Property 24: Instances follow the master except for overrides**
    - **Validates: Requirements 13.4, 13.6**
  - [x] 11.3 Build the Components UI
    - Variant picker, property editor, and master-delete warning with detach option
    - _Requirements: 13.2, 13.5, 13.6, 13.7_

- [x] 12. Code generation and Dev_Inspector
  - [x] 12.1 Implement code generators
    - HTML, CSS (Flexbox, Grid, `var(--token)` references, theme mode custom properties), Tailwind classes, and SVG for paths
    - _Requirements: 17.1, 17.2, 17.3, 17.4, 17.6, 17.7_
  - [x]* 12.2 Write property test for token custom properties in CSS
    - **Property 30: Token-bound properties emit custom properties**
    - **Validates: Requirements 17.3**
  - [x] 12.3 Build the Dev_Inspector UI
    - HTML, CSS, and Tailwind tabs with copy and export working offline
    - _Requirements: 17.1, 17.4, 17.5_

- [x] 13. Responsive preview and state
  - [x] 13.1 Implement the Preview pane
    - Live DOM and CSS render, draggable Viewport_Handles, width presets (320, 375, 768, 1440, 1920), debounced updates, active Theme_Mode applied
    - _Requirements: 11.5, 14.1, 14.2, 14.3, 14.4, 14.5_
  - [x]* 13.2 Write property test for preview width clamping
    - **Property 25: Preview width clamping**
    - **Validates: Requirements 14.3**
  - [x] 13.3 Implement State_Variables and real inputs
    - Variable definitions, bound `<input>` elements, boolean-driven Variant and visibility, number validation, reset
    - _Requirements: 15.1, 15.2, 15.3, 15.4, 15.5, 15.6_
  - [x]* 13.4 Write property test for state variable binding and reset
    - **Property 26: State variable binding and reset**
    - **Validates: Requirements 15.3, 15.5**
  - [x]* 13.5 Write property test for number variable validation
    - **Property 27: Number variable rejects non-numeric input**
    - **Validates: Requirements 15.6**

- [x] 14. Accessibility
  - [x] 14.1 Implement the Contrast_Checker
    - Relative luminance, alpha compositing, ratio, AA and AAA results, effective background lookup
    - _Requirements: 16.1, 16.2_
  - [x]* 14.2 Write property test for contrast ratio
    - **Property 28: Contrast ratio and WCAG thresholds**
    - **Validates: Requirements 16.1, 16.2**
  - [x] 14.3 Implement the ARIA_Inspector
    - Role and label editing, `accessibleName`, missing-label flag
    - _Requirements: 16.5, 16.6_
  - [x]* 14.4 Write property test for missing accessible names
    - **Property 29: Missing accessible name is flagged**
    - **Validates: Requirements 16.6**
  - [x] 14.5 Implement the Tab_Order_Overlay
    - Numbered markers in tab order, editable tab index, and live update
    - _Requirements: 16.3, 16.4_

- [ ] 15. Browser integration tests
  - [ ]* 15.1 Write Playwright tests for preview reflow and layout equivalence
    - Check reflow at 320, 375, 768, 1440, and 1920 px, input binding, and flex layout against browser CSS for a fixed corpus
    - _Requirements: 8.6, 14.2, 14.4, 15.2_

- [x] 16. Checkpoint - Phase 3 complete
  - Ensure all tests pass, ask the user if questions arise.

- [x] 17. Tauri v2 desktop shell
  - [x] 17.1 Initialize Tauri v2 and configure the bundle
    - `src-tauri/tauri.conf.json` with NSIS target, `currentUser` install mode, desktop shortcut, WebView2 handling with a missing-runtime message, scoped capabilities, and size-optimized Rust release profile
    - _Requirements: 19.1, 19.2, 20.6, 21.1, 21.2, 21.3, 21.4_
  - [x] 17.2 Implement the Tauri FileAdapter
    - Native open and save dialogs for project and token files with error reporting
    - _Requirements: 20.1, 20.2, 20.3, 20.4_
  - [x] 17.3 Implement the SQLite StorageAdapter
    - Single-file SQLite database with the same `StorageAdapter` contract and retention rule
    - _Requirements: 7.4, 7.7_
  - [x] 17.4 Implement portable mode
    - Create a `data/` folder beside the executable for settings and autosaves, avoid registry writes, and fall back to IndexedDB with a notice when the folder cannot be created
    - _Requirements: 22.2, 22.3, 22.5_

- [x] 18. Release workflow
  - [x] 18.1 Create `.github/workflows/release-windows.yml`
    - Windows runner, Node and Rust setup, `npm ci`, tests, `tauri build`, and artifact upload only when all steps succeed
    - _Requirements: 21.1, 23.1, 23.2, 23.4_
  - [x] 18.2 Assemble the portable ZIP
    - Stage `StratumStudioLite.exe`, `README.txt` (quick-start and offline notes), and `installer/StratumStudioLite-Setup.exe`, then create `StratumStudioLite-Portable.zip`
    - _Requirements: 22.1, 22.4_
  - [x] 18.3 Add size gate and smoke checks
    - Fail with a size report when the installer is 15 MB or larger; verify ZIP contents and that the bundle has no Chromium, Node, or Python binaries
    - _Requirements: 19.1, 19.2, 23.3_

- [x] 19. Final checkpoint
  - Ensure all tests pass, ask the user if questions arise.

- [x] 20. Build the editor app shell
  - Replace the placeholder in `src/main.tsx` with a working editor: toolbar (select, rectangle, ellipse, frame, text, pen, scratchpad toggle, undo, redo, open, save, new), a canvas view driven by the Renderer and tools, and side panels (layers list, properties with Auto-Layout inspector and token bindings, Token_Panel, Components panel, Dev_Inspector, ARIA and contrast checks, Tab_Order_Overlay toggle, Preview pane with state variables)
  - Wire History, autosave and recovery, file open and save through the environment adapter factory, and keyboard shortcuts
  - _Requirements: 1.1, 1.2, 2.1, 2.2, 2.6, 3.1, 4.1, 5.2, 5.3, 6.1, 6.3, 7.1, 7.2, 14.1, 20.1, 20.5_

## Task Dependency Graph

```json
{
"waves": [
  { "id": 0, "tasks": ["1"] },
  { "id": 1, "tasks": ["2.1", "3.1", "9.1", "14.1"] },
  { "id": 2, "tasks": ["2.2", "2.3", "3.2", "3.3", "4.1", "5.1", "6.1", "6.3", "8.1", "9.2", "9.3", "9.4", "9.6", "9.8", "14.2", "14.3", "17.1"] },
  { "id": 3, "tasks": ["2.4", "2.5", "3.4", "4.2", "4.3", "4.4", "4.5", "4.6", "4.8", "5.2", "5.3", "5.4", "6.2", "6.4", "8.2", "8.3", "8.5", "9.5", "9.7", "9.9", "9.10", "14.4", "17.2", "17.3"] },
  { "id": 4, "tasks": ["4.7", "4.9", "8.4", "8.6", "8.7", "8.8", "9.11", "11.1", "12.1", "14.5", "17.4"] },
  { "id": 5, "tasks": ["7", "10", "11.2", "11.3", "12.2", "12.3", "13.1", "18.1"] },
  { "id": 6, "tasks": ["13.2", "13.3", "15.1", "18.2", "18.3"] },
  { "id": 7, "tasks": ["13.4", "13.5"] },
  { "id": 8, "tasks": ["16"] },
  { "id": 9, "tasks": ["19"] },
  { "id": 10, "tasks": ["20"] }
]
}
```
