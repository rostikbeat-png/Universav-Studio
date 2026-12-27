# Device-specific launcher: existing local Google OAuth + canonical DB + free engines.
# Never include this configured launcher in a distributed release.
$ErrorActionPreference='Stop'
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
& 'D:\UniversalStudio-Ollama\Start-Ollama.ps1'
$p=Join-Path $env:LOCALAPPDATA 'UniversalStudioOAuth\google-web-v05.dpapi'
$s=ConvertTo-SecureString ([IO.File]::ReadAllText($p))
$ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
try{$cfg=([Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)|ConvertFrom-Json).web}
finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr);$s.Dispose()}
$callback='http://127.0.0.1:8767/api/auth/google/callback'
if($cfg.project_id -ne 'universal-studio-518818' -or $cfg.redirect_uris -notcontains $callback){throw 'Wrong existing OAuth configuration'}
$env:GOOGLE_CLIENT_ID=$cfg.client_id
$env:GOOGLE_CLIENT_SECRET=$cfg.client_secret
$env:GOOGLE_CALLBACK=$callback
$env:STUDIO_DB_PATH=(Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..\..\Universal-Studio-0.6\studio-local.sqlite')).Path
$env:STUDIO_AI_OWNER_EMAIL='rostikbeat@gmail.com'
. (Join-Path $PSScriptRoot 'Load-Free-Keys.ps1')
if(Get-NetTCPConnection -LocalPort 8767 -State Listen -ErrorAction SilentlyContinue){throw 'Studio already running; close or stop the existing local server after saving.'}
& node.exe server/main.mjs 8
if($LASTEXITCODE -ne 0){exit $LASTEXITCODE}
