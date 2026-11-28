$ErrorActionPreference = 'Stop'
Set-Location -LiteralPath $PSScriptRoot
$nodeCommand = Get-Command node -ErrorAction SilentlyContinue
$nodeCandidates = @()
if ($nodeCommand) { $nodeCandidates += $nodeCommand.Source }
$nodeCandidates += @(Get-ChildItem -Path 'C:\Program Files\WindowsApps\OpenAI.CodexPrimaryRuntime*\dependencies\node\bin\node.exe' -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | Select-Object -ExpandProperty FullName)
$runtime = $null
foreach ($candidate in $nodeCandidates) {
    $version = & $candidate -p "Number(process.versions.node.split('.')[0])"
    if ([int]$version -ge 24) { $runtime = $candidate; break }
}
if (-not $runtime) { throw 'Install Node.js 24 LTS from https://nodejs.org/' }
$env:PATH = (Split-Path $runtime) + ';' + $env:PATH
if (-not (Test-Path -LiteralPath '.env')) { & $runtime scripts/setup-local.js }
if (-not (Test-Path -LiteralPath 'node_modules/express')) { throw 'Run npm ci in this folder first.' }
& $runtime server.js
Read-Host 'Press Enter to close'


