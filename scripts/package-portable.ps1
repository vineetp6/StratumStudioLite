# Assembles out/StratumStudioLite-Setup.exe and out/StratumStudioLite-Portable.zip
# from the release build output. Exits non-zero on any failure.
$ErrorActionPreference = 'Stop'

$root      = Split-Path -Parent $PSScriptRoot
$release   = Join-Path $root 'src-tauri/target/release'
$nsisDir   = Join-Path $release 'bundle/nsis'
$exeSrc    = Join-Path $release 'StratumStudioLite.exe'
$out       = Join-Path $root 'out'
$setupOut  = Join-Path $out 'StratumStudioLite-Setup.exe'
$zipOut    = Join-Path $out 'StratumStudioLite-Portable.zip'
$stage     = Join-Path $out 'portable-staging'

function Fail([string]$msg) {
    throw $msg
}

try {
    # --- Validate inputs ---
    if (-not (Test-Path -LiteralPath $nsisDir)) {
        Fail "NSIS bundle folder not found: $nsisDir. Run 'tauri build' first."
    }
    $installers = @(Get-ChildItem -LiteralPath $nsisDir -Filter '*.exe' -File)
    if ($installers.Count -eq 0) {
        Fail "No NSIS installer (*.exe) found in $nsisDir."
    }
    if ($installers.Count -gt 1) {
        $names = ($installers | ForEach-Object { $_.Name }) -join ', '
        Fail "Expected exactly one NSIS installer in $nsisDir but found: $names."
    }
    if (-not (Test-Path -LiteralPath $exeSrc)) {
        Fail "Release binary not found: $exeSrc. Check the [[bin]] name in src-tauri/Cargo.toml is 'StratumStudioLite'."
    }

    # --- Prepare output ---
    New-Item -ItemType Directory -Force -Path $out | Out-Null
    Copy-Item -LiteralPath $installers[0].FullName -Destination $setupOut -Force

    if (Test-Path -LiteralPath $stage) { Remove-Item -LiteralPath $stage -Recurse -Force }
    New-Item -ItemType Directory -Force -Path (Join-Path $stage 'installer') | Out-Null

    Copy-Item -LiteralPath $exeSrc   -Destination (Join-Path $stage 'StratumStudioLite.exe') -Force
    Copy-Item -LiteralPath $setupOut -Destination (Join-Path $stage 'installer/StratumStudioLite-Setup.exe') -Force

    $readme = @'
Stratum Studio Lite - Portable
==============================

Stratum Studio Lite is an offline UI/UX design and design-token workbench.

QUICK START
-----------
1. Extract this ZIP to any folder you can write to (for example a USB drive
   or your Documents folder). Do not run it from inside the ZIP.
2. Double-click StratumStudioLite.exe.
3. Create a new document, draw frames and shapes on the canvas, and bind
   design tokens in the inspector.
4. Use File > Save to write a .stratum project file, and the export options
   to produce HTML/CSS, Tailwind, SVG, or token JSON.

OFFLINE USE
-----------
The app needs no internet connection. All features, including editing,
code generation, and export, work fully offline. No data is sent anywhere.

DATA FOLDER
-----------
On first launch the app creates a "data" folder beside StratumStudioLite.exe.
Settings and autosaves are stored there, so you can move or delete the whole
folder to carry or reset your state. The portable app does not write to the
Windows registry.
If the data folder cannot be created (for example the location is read-only),
the app shows a notice and falls back to browser-style IndexedDB storage.

WEBVIEW2 REQUIREMENT
--------------------
The app uses the Microsoft Edge WebView2 Runtime, which is preinstalled on
Windows 11 and on up-to-date Windows 10. If the app does not start, install
the runtime from https://developer.microsoft.com/microsoft-edge/webview2/
(an internet connection is needed once for that download).

INSTALLER
---------
The installer/ folder contains StratumStudioLite-Setup.exe if you prefer a
per-user installation with Start menu shortcuts and an uninstaller.
'@
    Set-Content -LiteralPath (Join-Path $stage 'README.txt') -Value $readme -Encoding UTF8

    # --- Create ZIP ---
    if (Test-Path -LiteralPath $zipOut) { Remove-Item -LiteralPath $zipOut -Force }
    Compress-Archive -Path (Join-Path $stage '*') -DestinationPath $zipOut -CompressionLevel Optimal

    Remove-Item -LiteralPath $stage -Recurse -Force

    if (-not (Test-Path -LiteralPath $zipOut)) { Fail "ZIP was not created: $zipOut" }
    Write-Host "Created $setupOut"
    Write-Host "Created $zipOut"
}
catch {
    Write-Error "package-portable: $($_.Exception.Message)"
    exit 1
}
