# Runs the app in dev mode. Adds Rust to PATH for shells opened before Rust was installed.
$cargoBin = Join-Path $env:USERPROFILE ".cargo\bin"
if (-not ($env:Path -split ";" | Where-Object { $_ -eq $cargoBin })) { $env:Path = "$cargoBin;$env:Path" }
Set-Location (Join-Path $PSScriptRoot "..")
npx tsc --noEmit
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
npm run tauri dev
