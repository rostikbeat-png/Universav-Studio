# Run only in the Studio process environment, never persist plaintext keys.
$ErrorActionPreference='Stop'
$env:STUDIO_AI_PROVIDER='free'
$env:STUDIO_AI_PORT='11434'
$env:STUDIO_FREE_LOCAL_TIMEOUT_MS='90000'
$env:STUDIO_FREE_ACCESS='verified-google'
$env:STUDIO_FREE_GLOBAL_DAILY_LIMIT='100'
$env:STUDIO_FREE_OLLAMA_DAILY_LIMIT='80'
$env:STUDIO_FREE_OPENROUTER_DAILY_LIMIT='30'
$env:STUDIO_FREE_GROQ_DAILY_LIMIT='30'
$env:STUDIO_FREE_GEMINI_DAILY_LIMIT='10'
Remove-Item Env:\STUDIO_OPENROUTER_API_KEY,Env:\STUDIO_GROQ_API_KEY,Env:\STUDIO_GEMINI_API_KEY,Env:\STUDIO_GROQ_FREE_PLAN_CONFIRMED,Env:\STUDIO_GEMINI_UNBILLED_CONFIRMED -ErrorAction SilentlyContinue
$base=Join-Path $env:LOCALAPPDATA 'UniversalStudioFreeAI'
if(Test-Path -LiteralPath $base){
  if((Get-Item -LiteralPath $base -Force).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Unexpected credentials directory link'}
  foreach($p in @(@{Id='openrouter';Key='STUDIO_OPENROUTER_API_KEY'},@{Id='groq';Key='STUDIO_GROQ_API_KEY';Flag='STUDIO_GROQ_FREE_PLAN_CONFIRMED'},@{Id='gemini';Key='STUDIO_GEMINI_API_KEY';Flag='STUDIO_GEMINI_UNBILLED_CONFIRMED'})){
    $file=Join-Path $base ($p.Id+'.dpapi')
    if(-not(Test-Path -LiteralPath $file)){continue}
    if((Get-Item -LiteralPath $file -Force).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Unexpected credential link'}
    $s=ConvertTo-SecureString ([IO.File]::ReadAllText($file))
    $ptr=[Runtime.InteropServices.Marshal]::SecureStringToBSTR($s)
    try{
      $value=[Runtime.InteropServices.Marshal]::PtrToStringBSTR($ptr)
      if($value.Length -lt 20 -or $value.Length -gt 512 -or $value -notmatch '^[!-~]+$'){throw 'Invalid key format'}
      [Environment]::SetEnvironmentVariable($p.Key,$value,'Process')
      if($p.Flag){[Environment]::SetEnvironmentVariable($p.Flag,'1','Process')}
    }finally{$value=$null;[Runtime.InteropServices.Marshal]::ZeroFreeBSTR($ptr);$s.Dispose()}
  }
}
