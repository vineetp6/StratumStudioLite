# Stratum Studio Lite

An offline-first UI/UX design, responsive prototyping, and design-token workbench for Windows. It is built with TypeScript, Preact, Vite and Tailwind CSS, rendered on HTML5 Canvas 2D and SVG, and wrapped by Tauri v2 over the Windows WebView2 runtime. The installer targets under 15 MB and the app needs no account or network.

## Current status

The editor is wired and runs on launch. It opens with a sample "Login" frame (Auto-Layout, title, two input-like fields, a button) and starter tokens (colors and spacing, Light and Dark modes).

- **Canvas:** pan with middle-mouse or Space+drag, wheel zoom at the pointer, select/rectangle/ellipse/frame/text/pen tools, resize handles, alignment guides, Spacing overlay for selected Auto-Layout frames, optional Tab order overlay, Scratchpad toggle.
- **Toolbar and shortcuts:** New/Open/Save (Ctrl+N/O/S), Undo/Redo (Ctrl+Z, Ctrl+Y or Ctrl+Shift+Z), Delete, Duplicate (Ctrl+D), Group/Ungroup (Ctrl+G, Ctrl+Shift+G), tool keys V R O F T P, zoom reset and fit.
- **Panels:** Layers on the left. On the right: Properties (geometry, fill, text, Auto-Layout, accessibility with contrast check, token bindings, preview state), Tokens, Components, Code, Preview (width presets, frame picker, state variables).
- **Autosave:** every 10 seconds while there are unsaved changes, with a recovery prompt on the next launch.

Known limitations:

- Grid frames can be edited and appear in Preview and code output, but the canvas does not reflow them yet. Flex Auto-Layout does reflow.
- Tokens are not part of the project file format. They are kept in local storage between launches and can be exported or imported as DTCG files.
- Save cannot tell a cancelled dialog from a completed save, so cancelling still clears the autosave.
- The Preview's state-variable script is inline, so the Tauri CSP allows `script-src 'unsafe-inline'`. This was not verified in a packaged Tauri build (no Rust toolchain here); the web build was checked in Edge.
## Requirements

| Goal | You need |
| --- | --- |
| Run tests and the web dev server | Windows 10/11, [Node.js](https://nodejs.org/) 22.12 or newer (24 LTS recommended) |
| Run the app in a Tauri window | Above, plus [Rust](https://rustup.rs/) (stable, MSVC toolchain) and Microsoft C++ Build Tools ("Desktop development with C++") |
| Run the installed app | Windows 10/11 with the [WebView2 runtime](https://developer.microsoft.com/microsoft-edge/webview2/) (preinstalled on current Windows 11 and most updated Windows 10) |

The Rust and C++ toolchains take several GB. If your disk is tight, skip them and build in the cloud (see [Build without a local toolchain](#option-a-build-in-the-cloud-github-actions-recommended-for-low-disk-space)).

## 1. Run it locally to test

```powershell
npm install
npm test            # run the unit and property tests once
npm run typecheck   # TypeScript check
npm run lint        # ESLint
npm run dev         # web dev server at http://localhost:5173
```

Open <http://localhost:5173> in Edge or Chrome while `npm run dev` is running. Press `Ctrl+C` to stop it.

To check a production web build:

```powershell
npm run build       # type-checks, then writes dist/
npm run preview     # serves dist/ locally
```

### Run in a desktop window (needs Rust)

```powershell
npm run tauri dev
```

This starts the Vite dev server and opens the Tauri window. The first build compiles Rust dependencies and takes several minutes.

## 2. Build the Windows installer, ZIP and portable app

The release produces two files in `out/`:

- `StratumStudioLite-Setup.exe`, the NSIS installer.
- `StratumStudioLite-Portable.zip`, an extract-and-run archive.

### Option A: build in the cloud (GitHub Actions, recommended for low disk space)

No local Rust or MSVC is needed.

1. Push the project to a GitHub repository.
2. Either:
   - open the **Actions** tab, choose **Release (Windows)** and click **Run workflow**, or
   - push a version tag: `git tag v0.1.0` then `git push origin v0.1.0`.
3. When the run finishes, open it and download the artifact **StratumStudioLite-windows**. It contains both files.

The workflow (`.github/workflows/release-windows.yml`) runs the tests, builds with Tauri, assembles the ZIP, fails if the installer is 15 MB or larger, and uploads the artifacts only if every step passed.

Note: the Tauri config was written without a local compile. If the first run fails in `tauri build`, read the log and adjust `src-tauri/tauri.conf.json` or `src-tauri/Cargo.toml`.

### Option B: build locally (needs Rust and MSVC)

```powershell
npm ci
npm test
npx tauri build
./scripts/package-portable.ps1
./scripts/check-installer-size.ps1
```

- `npx tauri build` builds the web app and the NSIS installer under `src-tauri/target/release/bundle/nsis/`.
- `package-portable.ps1` copies the installer to `out/StratumStudioLite-Setup.exe` and creates `out/StratumStudioLite-Portable.zip`.
- `check-installer-size.ps1` fails if the installer is 15 MiB or larger or the ZIP contents are wrong.

If PowerShell blocks the scripts, run them with `powershell -ExecutionPolicy Bypass -File scripts/package-portable.ps1`.

## 3. Install it as a Windows app (NSIS installer)

1. Run `StratumStudioLite-Setup.exe`.
2. The installer installs for the current user under `%LOCALAPPDATA%`. It does not need administrator rights.
3. Launch from the Start menu or the desktop shortcut.
4. To remove it, use **Settings > Apps > Installed apps**, or run the uninstaller from the install folder.

If WebView2 is missing, the installer shows a message with the download link. Install WebView2 and run the app again.

The installed app stores autosaves in a single SQLite file in the app data folder.

## 4. Run the portable version (ZIP)

1. Extract `StratumStudioLite-Portable.zip` anywhere (for example `D:\Apps\StratumStudioLite`).
2. Double-click `StratumStudioLite.exe`. Nothing is installed.

The ZIP contains:

```
StratumStudioLite.exe
README.txt
installer/StratumStudioLite-Setup.exe   (optional, if you want to install later)
```

On launch the app creates a `data/` folder next to the `.exe` for settings and autosaves. It writes nothing to the Windows registry. If `data/` cannot be created (for example, a read-only folder), the app tells you and falls back to browser-style IndexedDB storage.

To remove the portable copy, delete its folder.

## Project files

- **Projects:** `*.stratum.json`, deterministic with sorted keys, so they diff cleanly in Git.
- **Design tokens:** `*.tokens.json`, in W3C DTCG format.
- **Autosave:** every 10 seconds while there are unsaved changes, keeping the last 5 per document.

## Repository layout

```
src/core/       document model, history, serializer, layout, tokens, components, a11y, codegen
src/render/     Canvas 2D renderer, tile cache, spacing overlay data
src/tools/      shape, text, select and pen tools
src/adapters/   file, storage (IndexedDB, SQLite), autosave, environment selection
src/ui/         token panel, components panel, dev inspector, preview, overlays
src-tauri/      Tauri v2 shell, config, NSIS hooks, capabilities
scripts/        package-portable.ps1, check-installer-size.ps1
.github/        release-windows.yml
```

## Troubleshooting

- **`npm run tauri dev` fails with a linker error:** install the Microsoft C++ Build Tools with the "Desktop development with C++" workload.
- **Blank window on a Tauri build:** confirm WebView2 is installed.
- **`package-portable.ps1` says the NSIS folder is missing:** run `npx tauri build` first.
- **Installer is 15 MiB or larger:** the size gate fails the build on purpose. Check for added dependencies or assets.
- **Icons look generic:** `src-tauri/icons` holds generated placeholders. Replace them with your own (`npx tauri icon path/to/logo.png`).
