# Release gate (task 18.3, Req 19.1, 19.2, 23.3).
#  - Fails when out/StratumStudioLite-Setup.exe is >= 15 MiB (15 * 1024 * 1024 = 15,728,640 bytes).
#    The limit is 15 MiB (binary megabytes), not 15,000,000 bytes.
#  - Verifies out/StratumStudioLite-Portable.zip has the required entries and no
#    bundled browser or runtime binaries (chrome, chromium, node, python).
# Exits non-zero on any failure.
param(
  [string]$OutDir = (Join-Path $PSScriptRoot '..\out')
)
$ErrorActionPreference = 'Stop'

$LimitBytes = 15 * 1024 * 1024
$Installer = Join-Path $OutDir 'StratumStudioLite-Setup.exe'
$Zip = Join-Path $OutDir 'StratumStudioLite-Portable.zip'
$Required = @('StratumStudioLite.exe', 'README.txt', 'installer/StratumStudioLite-Setup.exe')
$ForbiddenPattern = '(^|[\\/])(chrome|chromium|node|python[0-9.]*)([._-][^\\/]*)?\.(exe|dll)$|(^|[\\/])(chrome|chromium|node|python)[^\\/]*[\\/]'

$failures = New-Object System.Collections.Generic.List[string]

# --- Installer size gate ---
if (-not (Test-Path -LiteralPath $Installer)) {
  $failures.Add("Installer not found: $Installer")
} else {
  $size = (Get-Item -LiteralPath $Installer).Length
  $mib = [math]::Round($size / 1MB, 2)
  Write-Host ("Installer size: {0:N0} bytes ({1} MiB); limit: {2:N0} bytes (15 MiB)" -f $size, $mib, $LimitBytes)
  if ($size -ge $LimitBytes) {
    $over = $size - $LimitBytes
    $failures.Add(("Installer is {0:N0} bytes ({1} MiB), which is {2:N0} bytes at or over the 15 MiB limit." -f $size, $mib, $over))
  }
}

# --- Portable ZIP smoke checks ---
if (-not (Test-Path -LiteralPath $Zip)) {
  $failures.Add("Portable ZIP not found: $Zip")
} else {
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  $archive = [System.IO.Compression.ZipFile]::OpenRead((Resolve-Path -LiteralPath $Zip).Path)
  try {
    $names = @($archive.Entries | ForEach-Object { $_.FullName.Replace('\', '/') })
  } finally {
    $archive.Dispose()
  }
  foreach ($req in $Required) {
    if (-not ($names | Where-Object { $_ -ieq $req })) {
      $failures.Add("ZIP is missing required entry: $req")
    }
  }
  foreach ($n in $names) {
    if ($n -imatch $ForbiddenPattern) {
      $failures.Add("ZIP contains forbidden browser/runtime binary: $n")
    }
  }
  Write-Host ("ZIP entries checked: {0}" -f $names.Count)
}

if ($failures.Count -gt 0) {
  Write-Host 'Release checks FAILED:' -ForegroundColor Red
  $failures | ForEach-Object { Write-Host "  - $_" -ForegroundColor Red }
  exit 1
}
Write-Host 'Release checks passed.'
exit 0
