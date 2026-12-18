# Requirements Document

## Introduction

Stratum Studio Lite is a lightweight, offline-first UI/UX design, responsive prototyping, and design-token workbench for Windows 10/11 PCs with limited free disk space. It provides an infinite canvas, vector editing, Auto-Layout, components and variants, W3C DTCG design tokens, a responsive stateful preview, WCAG accessibility checks, and a code inspector. Projects are stored as deterministic, Git-friendly JSON files. The application is a TypeScript and React web app rendered with HTML5 Canvas 2D and SVG, wrapped by Tauri v2 over the preinstalled Windows WebView2 runtime. Releases are an NSIS installer and a portable ZIP built by GitHub Actions.

The scope follows four phases: (1) canvas and file format, (2) Auto-Layout and tokens, (3) components, preview, accessibility, and inspector, (4) packaging and release. Out of scope: real-time multiplayer, bundled Chromium, Node, or Python runtimes, RAW/PSD scratch caches, background daemons, and mobile code generation (SwiftUI, Compose).

## Glossary

- **Studio**: The Stratum Studio Lite application, including the web UI and the Tauri desktop shell.
- **Canvas**: The infinite 2D workspace rendered by the Studio using HTML5 Canvas 2D and SVG.
- **Renderer**: The Studio subsystem that draws the Canvas, including viewport culling, requestAnimationFrame batching, and offscreen tile caching.
- **Node**: Any design object on the Canvas, such as a frame, rectangle, ellipse, text node, or path.
- **Frame**: A Node that contains other Nodes and may have Auto-Layout applied.
- **Pen_Tool**: The Studio tool that creates and edits Bézier paths.
- **Path**: A Node defined by anchor points and Bézier control handles.
- **Scratchpad_Mode**: A Canvas mode in which Nodes are placed freely without Auto-Layout constraints.
- **History**: The undo/redo stack of document edits.
- **Project_File**: A `.stratum.json` file containing a design document.
- **Serializer**: The Studio subsystem that converts a document to and from Project_File content.
- **Autosave_Store**: Local persistence of working state, using IndexedDB in portable mode and a single-file SQLite database in desktop mode.
- **Auto_Layout_Solver**: The Studio subsystem that computes child positions and sizes for a Frame using Flexbox-style or Grid-style rules.
- **Spacing_Overlay**: The on-canvas display of padding and gap values for a selected Frame.
- **Token**: A W3C DTCG design token, either primitive (color, dimension, number, boolean) or composite (typography, shadow, border, gradient).
- **Token_Panel**: The Studio UI for creating, editing, and organizing Tokens.
- **Token_File**: A `.tokens.json` file in W3C DTCG format.
- **Theme_Mode**: A named set of Token value overrides, such as Light, Dark, or High-Contrast.
- **Component**: A master design object that can be instanced.
- **Variant**: A named state of a Component, such as Default, Hover, Active, Error, or Disabled.
- **Instance**: A usage of a Component on the Canvas, with property overrides.
- **Component_Property**: A typed Component property of type boolean, text, or instance-swap.
- **Preview**: The live DOM/CSS rendering of a selected Frame in a resizable viewport.
- **Viewport_Handle**: A draggable control that changes the Preview viewport width.
- **State_Variable**: A prototype variable of type string, number, or boolean.
- **Contrast_Checker**: The Studio subsystem that computes WCAG contrast ratios.
- **Tab_Order_Overlay**: The on-canvas visualization of keyboard focus order.
- **ARIA_Inspector**: The Studio UI for viewing and editing ARIA labels and roles of a Node.
- **Dev_Inspector**: The Studio UI that outputs HTML, CSS, and Tailwind code for a selection.
- **Desktop_Shell**: The Tauri v2 native wrapper that hosts the Studio in WebView2.
- **Installer**: The NSIS-built `StratumStudioLite-Setup.exe`.
- **Portable_Archive**: The `StratumStudioLite-Portable.zip` file.
- **Release_Workflow**: The GitHub Actions workflow `.github/workflows/release-windows.yml`.

## Requirements

### Requirement 1: Infinite Canvas Navigation

**User Story:** As a designer, I want to pan and zoom an infinite canvas smoothly, so that I can work across many screens.

#### Acceptance Criteria

1. WHEN the user drags with the pan gesture, THE Canvas SHALL translate the viewport by the drag delta.
2. WHEN the user zooms, THE Canvas SHALL scale the viewport around the pointer position.
3. THE Canvas SHALL limit zoom to a range of 2% to 25600%.
4. THE Renderer SHALL draw only Nodes that intersect the visible viewport.
5. THE Renderer SHALL batch draw operations using requestAnimationFrame so that at most one frame is drawn per animation frame.
6. WHILE the user pans or zooms a document of up to 2,000 Nodes, THE Renderer SHALL sustain a median of at least 55 frames per second on reference hardware.

### Requirement 2: Shape, Frame, and Text Tools

**User Story:** As a designer, I want to create and edit frames, shapes, and text, so that I can compose screens.

#### Acceptance Criteria

1. WHEN the user drags with the rectangle, ellipse, or frame tool, THE Studio SHALL create a Node of that type with bounds matching the drag rectangle.
2. WHEN the user clicks with the text tool and types, THE Studio SHALL create a text Node containing the typed content.
3. WHEN the user moves or resizes a Node, THE Studio SHALL snap the Node edges to the nearest grid or guide position within the snapping threshold, at sub-pixel precision.
4. WHEN a dragged Node edge or center aligns with another Node edge or center within the snapping threshold, THE Canvas SHALL display a smart alignment guide.
5. WHEN the user drops a Node onto a Frame, THE Studio SHALL make the Node a child of that Frame.
6. THE Studio SHALL support selecting, deleting, duplicating, grouping, and reordering Nodes.

### Requirement 3: Pen Tool and Path Export

**User Story:** As a designer, I want to draw Bézier paths, so that I can create custom vector shapes.

#### Acceptance Criteria

1. WHEN the user clicks with the Pen_Tool, THE Pen_Tool SHALL add a corner anchor point at the click position.
2. WHEN the user drags with the Pen_Tool after pressing, THE Pen_Tool SHALL add a curve anchor point with symmetric control handles following the drag.
3. WHILE a Path is being edited, THE Canvas SHALL display the anchor points and control handles of that Path.
4. WHEN the user closes a Path by clicking its first anchor point, THE Pen_Tool SHALL mark the Path as closed.
5. WHEN the user exports a Path as SVG, THE Studio SHALL output an SVG `d` attribute that represents the same anchor points and handles.
6. IF a Path has fewer than two anchor points when the user finishes drawing, THEN THE Pen_Tool SHALL discard the Path.

### Requirement 4: Scratchpad Mode

**User Story:** As a designer, I want to sketch loose wireframes, so that I can explore ideas without layout constraints.

#### Acceptance Criteria

1. WHEN the user enables Scratchpad_Mode, THE Studio SHALL allow Nodes to be placed and moved freely without applying Auto-Layout.
2. WHILE Scratchpad_Mode is enabled, THE Studio SHALL leave the Auto-Layout settings of existing Frames unchanged.
3. WHEN the user disables Scratchpad_Mode, THE Studio SHALL resume applying Auto-Layout to Frames that have it enabled.

### Requirement 5: Undo and Redo

**User Story:** As a designer, I want to undo and redo edits, so that I can experiment safely.

#### Acceptance Criteria

1. WHEN the user performs an edit, THE History SHALL record it as one undoable step.
2. WHEN the user triggers undo, THE Studio SHALL restore the document state prior to the most recent recorded step.
3. WHEN the user triggers redo after an undo, THE Studio SHALL reapply the undone step.
4. WHEN the user performs a new edit after an undo, THE History SHALL discard the redo steps.
5. WHEN a continuous gesture such as a drag completes, THE History SHALL record the gesture as a single step.
6. THE History SHALL retain at least 200 steps.

### Requirement 6: Deterministic Project File Format

**User Story:** As a team member, I want diff-friendly project files, so that I can use Git for collaboration.

#### Acceptance Criteria

1. WHEN the user saves a document, THE Serializer SHALL write a Project_File with object keys in sorted order and a stable indentation format.
2. THE Serializer SHALL produce byte-identical Project_File content when serializing the same document twice.
3. WHEN the user opens a Project_File, THE Serializer SHALL restore a document equal to the one that was saved.
4. THE Serializer SHALL store a format version number in every Project_File.
5. IF a Project_File is not valid JSON or fails schema validation, THEN THE Studio SHALL show an error naming the failing location and SHALL leave the current document unchanged.
6. IF a Project_File has a newer format version than the Studio supports, THEN THE Studio SHALL refuse to open it and SHALL show the supported version.
7. WHERE a Project_File references optional assets in WebP or SVG format, THE Serializer SHALL store the assets compressed alongside the Project_File and reference them by relative path.

### Requirement 7: Local Persistence and Recovery

**User Story:** As a designer, I want automatic local saves, so that I can recover work after a crash.

#### Acceptance Criteria

1. WHILE a document has unsaved changes, THE Studio SHALL write the working state to the Autosave_Store at an interval of no more than 10 seconds.
2. WHEN the Studio starts and the Autosave_Store contains a newer state than the last saved Project_File, THE Studio SHALL offer to recover it.
3. WHERE the Studio runs in portable mode, THE Autosave_Store SHALL use IndexedDB.
4. WHERE the Studio runs in desktop mode, THE Autosave_Store SHALL use a single SQLite database file.
5. WHEN the user saves the document to a Project_File, THE Studio SHALL remove the corresponding autosave entry.
6. IF the Autosave_Store write fails, THEN THE Studio SHALL notify the user and SHALL continue operating.
7. THE Autosave_Store SHALL limit retained autosave entries to the most recent 5 per document.

### Requirement 8: Auto-Layout (Flexbox)

**User Story:** As a designer, I want Frames that lay out their children like CSS Flexbox, so that designs reflow like real interfaces.

#### Acceptance Criteria

1. WHERE Auto-Layout is enabled on a Frame, THE Auto_Layout_Solver SHALL position children according to direction (row or column), wrap, gap, padding, justify, and align settings.
2. WHEN a child is added, removed, resized, or reordered in an Auto-Layout Frame, THE Auto_Layout_Solver SHALL recompute the child positions.
3. WHEN the Frame width or height changes, THE Auto_Layout_Solver SHALL recompute the child positions.
4. WHERE a child has a fixed, hug, or fill sizing mode, THE Auto_Layout_Solver SHALL apply that sizing mode on the main and cross axes.
5. WHEN the user selects an Auto-Layout Frame, THE Spacing_Overlay SHALL display its padding and gap values on the Canvas.
6. THE Auto_Layout_Solver SHALL produce the same positions as the equivalent CSS Flexbox rendering for the same settings and sizes.
7. IF the children of a Frame do not fit and wrap is disabled, THEN THE Auto_Layout_Solver SHALL allow the children to overflow the Frame according to CSS Flexbox shrink rules.

### Requirement 9: Auto-Layout (Grid)

**User Story:** As a designer, I want grid-based layout, so that I can build two-dimensional layouts.

#### Acceptance Criteria

1. WHERE grid layout is enabled on a Frame, THE Auto_Layout_Solver SHALL position children into tracks defined by column and row track lists.
2. THE Auto_Layout_Solver SHALL support track sizes in fixed pixels, `fr` units, and `minmax()` expressions.
3. WHEN the Frame size changes, THE Auto_Layout_Solver SHALL recompute track sizes.
4. IF a track definition is invalid, THEN THE Studio SHALL reject the value, display a validation message, and keep the previous valid definition.
5. WHEN the user selects a grid Frame, THE Spacing_Overlay SHALL display track boundaries and gaps.

### Requirement 10: Design Tokens (Primitive and Composite)

**User Story:** As a design system owner, I want W3C DTCG tokens, so that styles are consistent and portable.

#### Acceptance Criteria

1. THE Token_Panel SHALL support creating, editing, renaming, grouping, and deleting Tokens.
2. THE Studio SHALL support primitive Token types color, dimension, number, and boolean.
3. THE Studio SHALL support composite Token types typography, shadow, border, and gradient.
4. WHERE a Token value is an alias reference, THE Studio SHALL resolve the reference to the target Token value.
5. IF an alias reference is circular or points to a missing Token, THEN THE Studio SHALL report an error identifying the Token and SHALL not apply the value.
6. WHEN the user binds a Node property to a Token, THE Studio SHALL apply the resolved Token value to that Node property.
7. WHEN a Token value changes, THE Studio SHALL update every Node property bound to that Token.

### Requirement 11: Theme Modes

**User Story:** As a design system owner, I want multiple theme modes, so that I can support Light, Dark, and High-Contrast themes.

#### Acceptance Criteria

1. THE Studio SHALL support an unlimited number of Theme_Modes per document.
2. WHEN the user creates a Theme_Mode, THE Studio SHALL allow Token values to be overridden for that mode.
3. WHEN the user switches the active Theme_Mode, THE Studio SHALL re-resolve all bound Token values using that mode.
4. IF a Token has no override in the active Theme_Mode, THEN THE Studio SHALL use the Token default value.
5. WHEN the user switches the active Theme_Mode, THE Preview SHALL reflect the new mode.

### Requirement 12: Token Import and Export

**User Story:** As a design system owner, I want to import and export standard token files, so that tokens move between tools.

#### Acceptance Criteria

1. WHEN the user exports Tokens, THE Studio SHALL write a Token_File conforming to the W3C DTCG format with sorted keys.
2. WHEN the user imports a Token_File, THE Studio SHALL create Tokens matching its contents.
3. WHEN the Studio exports a Token_File and then imports it, THE Studio SHALL produce Tokens equal to the originals.
4. IF a Token_File contains an unsupported or malformed token entry, THEN THE Studio SHALL report the entry path and SHALL import the remaining valid entries.
5. THE Studio SHALL export and import Token_Files without network access.

### Requirement 13: Components and Variants

**User Story:** As a designer, I want reusable components with states, so that I can build consistent interfaces.

#### Acceptance Criteria

1. WHEN the user converts a selection to a Component, THE Studio SHALL create a master Component containing the selection.
2. THE Studio SHALL support defining multiple Variants per Component, including Default, Hover, Active, Error, and Disabled.
3. WHEN the user places a Component on the Canvas, THE Studio SHALL create an Instance linked to the master Component.
4. WHEN the master Component changes, THE Studio SHALL update every Instance, except for properties the Instance overrides.
5. WHEN the user selects a Variant on an Instance, THE Studio SHALL render that Variant for the Instance.
6. THE Studio SHALL support Component_Properties of type boolean, text, and instance-swap, and SHALL apply their overrides to Instances.
7. IF the user deletes a master Component that has Instances, THEN THE Studio SHALL warn the user and SHALL offer to detach the Instances.

### Requirement 14: Responsive Live Preview

**User Story:** As a designer, I want to preview layouts at different widths, so that I can verify real responsive behavior.

#### Acceptance Criteria

1. WHEN the user opens the Preview for a Frame, THE Preview SHALL render the Frame as a live DOM and CSS document.
2. WHEN the user drags a Viewport_Handle, THE Preview SHALL resize its viewport and reflow the layout without a page reload.
3. THE Preview SHALL support viewport widths from 320 px to at least 1920 px.
4. WHEN the viewport width is set to 375 px, 768 px, or 1440 px, THE Preview SHALL render the layout at that width.
5. WHEN the user edits the design while the Preview is open, THE Preview SHALL update within 500 ms.

### Requirement 15: Stateful Prototyping

**User Story:** As a designer, I want working forms and state in prototypes, so that I can test interactions on one screen.

#### Acceptance Criteria

1. THE Studio SHALL support State_Variables of type string, number, and boolean with default values.
2. WHERE a text input Node is bound to a State_Variable, THE Preview SHALL render a real HTML `<input>` element whose value reads and writes that State_Variable.
3. WHEN the user changes a State_Variable in the Preview, THE Preview SHALL update every element bound to it.
4. WHERE a boolean State_Variable is bound to a Variant selection or visibility, THE Preview SHALL show the matching Variant or visibility for the variable value.
5. WHEN the user resets the Preview, THE Preview SHALL restore all State_Variables to their default values.
6. IF the user enters a non-numeric value into an input bound to a number State_Variable, THEN THE Preview SHALL mark the input invalid and SHALL keep the previous number value.

### Requirement 16: Accessibility Checks

**User Story:** As a designer, I want built-in accessibility checks, so that I can meet WCAG requirements.

#### Acceptance Criteria

1. WHEN the user selects a Node with text, THE Contrast_Checker SHALL compute the WCAG contrast ratio between the text color and its effective background color.
2. THE Contrast_Checker SHALL report pass or fail against WCAG AA (4.5:1 normal text, 3:1 large text) and AAA (7:1 normal text, 4.5:1 large text).
3. WHEN the user enables the Tab_Order_Overlay, THE Canvas SHALL display numbered markers on focusable Nodes in keyboard tab order.
4. WHEN the user edits the tab order of a Node, THE Tab_Order_Overlay SHALL update the displayed numbers.
5. WHEN the user selects a Node, THE ARIA_Inspector SHALL display and allow editing of its ARIA role and label.
6. IF a focusable Node has no accessible name, THEN THE ARIA_Inspector SHALL flag the Node as missing a label.

### Requirement 17: Dev Inspector and Code Export

**User Story:** As a developer, I want clean code output from designs, so that I can implement them quickly.

#### Acceptance Criteria

1. WHEN the user selects a Node or Frame, THE Dev_Inspector SHALL output HTML and CSS for it.
2. WHERE Auto-Layout is enabled, THE Dev_Inspector SHALL output CSS using Flexbox or Grid properties.
3. WHERE a property is bound to a Token, THE Dev_Inspector SHALL output a CSS custom property reference for it.
4. WHEN the user selects the Tailwind output, THE Dev_Inspector SHALL output Tailwind utility classes equivalent to the CSS.
5. WHEN the user copies or exports code, THE Studio SHALL complete the operation without network access or account sign-in.
6. THE Dev_Inspector SHALL output SVG for Paths.
7. THE Dev_Inspector SHALL NOT generate SwiftUI or Jetpack Compose code.

### Requirement 18: Offline Operation and Privacy

**User Story:** As a user on a limited PC, I want the app to work fully offline without accounts, so that it stays small and private.

#### Acceptance Criteria

1. THE Studio SHALL provide project creation, editing, preview, accessibility checking, and export without network access.
2. THE Studio SHALL operate without requiring a user account.
3. THE Studio SHALL NOT include real-time multiplayer or a collaboration server.
4. THE Studio SHALL NOT run background daemons or services while closed.
5. THE Studio SHALL NOT create disk caches other than the Autosave_Store and user-saved files.

### Requirement 19: Footprint and Performance Targets

**User Story:** As a user with 20-30 GB free disk, I want a small and light app, so that it fits my machine.

#### Acceptance Criteria

1. THE Installer SHALL be smaller than 15 MB.
2. THE Desktop_Shell SHALL use the preinstalled Windows WebView2 runtime and SHALL NOT bundle Chromium, Node, or Python.
3. WHILE a project with multiple screens is open for typical editing, THE Studio SHALL use between 150 MB and 250 MB of RAM.
4. THE Studio SHALL NOT use WebAssembly, Skia, or Vulkan SDK dependencies for rendering.

### Requirement 20: Desktop Shell and Native File Dialogs

**User Story:** As a Windows user, I want native open and save dialogs, so that file handling feels native.

#### Acceptance Criteria

1. WHERE the Studio runs in the Desktop_Shell, THE Studio SHALL use native dialogs to open and save Project_Files and Token_Files.
2. WHEN the user chooses Open, THE Desktop_Shell SHALL read the selected Project_File and pass it to the Serializer.
3. WHEN the user chooses Save, THE Desktop_Shell SHALL write the serialized Project_File to the chosen location.
4. IF a file read or write fails, THEN THE Studio SHALL show the error reason and SHALL leave the in-memory document unchanged.
5. WHERE the Studio runs in a browser without the Desktop_Shell, THE Studio SHALL use browser file APIs for open and save.
6. IF the WebView2 runtime is not installed, THEN THE Installer SHALL inform the user that WebView2 is required.

### Requirement 21: Installer Packaging

**User Story:** As a user, I want a small Windows installer, so that I can install the app easily.

#### Acceptance Criteria

1. THE Release_Workflow SHALL produce `StratumStudioLite-Setup.exe` using the Tauri NSIS bundler.
2. WHEN the user runs the Installer, THE Installer SHALL install to `%LOCALAPPDATA%` without requiring administrator rights.
3. WHEN the user runs the Installer, THE Installer SHALL create a desktop shortcut.
4. WHEN the user runs the uninstaller, THE Installer SHALL remove installed files and shortcuts.

### Requirement 22: Portable Archive

**User Story:** As a user, I want to run the app from a folder without installing, so that I can use it on restricted machines.

#### Acceptance Criteria

1. THE Release_Workflow SHALL produce `StratumStudioLite-Portable.zip` containing `StratumStudioLite.exe`, a `README.txt`, and an `installer/` subfolder with `StratumStudioLite-Setup.exe`.
2. WHEN the user launches the portable executable, THE Studio SHALL create a `data/` folder beside the executable for settings and autosaves.
3. WHILE running in portable mode, THE Studio SHALL NOT write to the Windows registry.
4. THE README.txt SHALL describe quick-start steps and offline use.
5. IF the `data/` folder cannot be created, THEN THE Studio SHALL notify the user and SHALL fall back to IndexedDB storage.

### Requirement 23: CI Release Workflow

**User Story:** As a developer on a low-disk PC, I want cloud builds, so that I do not need local Rust or MSVC toolchains.

#### Acceptance Criteria

1. THE Release_Workflow SHALL build the Installer and Portable_Archive on a Windows GitHub Actions runner.
2. WHEN the Release_Workflow completes successfully, THE Release_Workflow SHALL upload the Installer and Portable_Archive as downloadable artifacts.
3. IF the Installer size is 15 MB or larger, THEN THE Release_Workflow SHALL fail the build with a size report.
4. IF any build step fails, THEN THE Release_Workflow SHALL fail and SHALL NOT publish artifacts.
