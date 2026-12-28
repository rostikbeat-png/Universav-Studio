# Device-specific launcher: existing local Google OAuth + canonical DB + free engines.
# Personal values come from the environment. Never write them into this file.
#   STUDIO_AI_OWNER_EMAIL     required, Google address of the owner
#   STUDIO_GOOGLE_PROJECT_ID  required, expected Google Cloud project of the OAuth client
#   STUDIO_DB_PATH            optional, existing database file
#   STUDIO_OLLAMA_LAUNCHER    optional, script that starts Ollama
$ErrorActionPreference='Stop'
foreach($name in 'STUDIO_AI_OWNER_EMAIL','STUDIO_GOOGLE_PROJECT_ID'){
  if([string]::IsNullOrWhiteSpace([Environment]::GetEnvironmentVariable($name))){
    throw "$name is not set. Set it once: [Environment]::SetEnvironmentVariable('$name','<value>','User'), then open a new window."
  }
}
Set-Location -LiteralPath (Join-Path $PSScriptRoot '..')
$ollama=if($env:STUDIO_OLLAMA_LAUNCHER){$env:STUDIO_OLLAMA_LAUNCHER}else{'D:\UniversalStudio-Ollama\Start-Ollama.ps1'}
& $ollama
$p=Join-Path $env:LOCALAPPDATA 'UniversalStudioOAuth\google-web-v05.dpapi'
$s=ConvertTo-SecureString ([IO.File]::ReadAllText($p))
$ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
try{$cfg=([Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)|ConvertFrom-Json).web}
finally{[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr);$s.Dispose()}
$callback='http://127.0.0.1:8767/api/auth/google/callback'
if($cfg.project_id -ne $env:STUDIO_GOOGLE_PROJECT_ID -or $cfg.redirect_uris -notcontains $callback){throw 'Wrong existing OAuth configuration'}
$env:GOOGLE_CLIENT_ID=$cfg.client_id
$env:GOOGLE_CLIENT_SECRET=$cfg.client_secret
$env:GOOGLE_CALLBACK=$callback
$db=if($env:STUDIO_DB_PATH){$env:STUDIO_DB_PATH}else{Join-Path $PSScriptRoot '..\..\Universal-Studio-0.6\studio-local.sqlite'}
$env:STUDIO_DB_PATH=(Resolve-Path -LiteralPath $db).Path
. (Join-Path $PSScriptRoot 'Load-Free-Keys.ps1')
if(Get-NetTCPConnection -LocalPort 8767 -State Listen -ErrorAction SilentlyContinue){throw 'Studio already running; close or stop the existing local server after saving.'}
& npm.cmd start
if($LASTEXITCODE -ne 0){exit $LASTEXITCODE}
