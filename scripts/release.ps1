# Builds the Windows installer and prints its path and SHA-256 checksum.
$cargoBin = Join-Path $env:USERPROFILE ".cargo\bin"
if (-not ($env:Path -split ";" | Where-Object { $_ -eq $cargoBin })) { $env:Path = "$cargoBin;$env:Path" }
Set-Location (Join-Path $PSScriptRoot "..")
npm run tauri build
if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }
Get-ChildItem "src-tauri\target\release\bundle\nsis\*.exe" | ForEach-Object {
  $hash = (Get-FileHash $_.FullName -Algorithm SHA256).Hash
  "{0}  {1:N1} MB  SHA256 {2}" -f $_.FullName, ($_.Length / 1MB), $hash
}
