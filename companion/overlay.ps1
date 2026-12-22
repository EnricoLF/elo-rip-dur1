# Compila e apre il riquadro di Overlay.cs con quello che Windows ha gia'.
# Lo avvia companion/overlay.mjs: da solo non mostra niente.
param([int]$Port)
$ErrorActionPreference = "Stop"
try {
  Add-Type -IgnoreWarnings -Path (Join-Path $PSScriptRoot "Overlay.cs") -ReferencedAssemblies System.Windows.Forms, System.Drawing
  [EloOverlay]::Run($Port, (Join-Path (Split-Path $PSScriptRoot) "assets"))
} catch {
  [Console]::Out.WriteLine(($_.Exception.Message -replace "\s+", " "))
  exit 1
}
