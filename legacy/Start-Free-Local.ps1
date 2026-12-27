# Generic local Free AI server. Google OAuth must be configured by the administrator
# before remote/local model requests can be authenticated; rules and editing work offline.
$ErrorActionPreference='Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
. (Join-Path $PSScriptRoot 'Load-Free-Keys.ps1')
& node.exe server/main.mjs 8
if($LASTEXITCODE -ne 0){exit $LASTEXITCODE}
