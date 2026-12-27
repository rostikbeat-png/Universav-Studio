# Local interactive key setup. Never print or store plaintext credentials.
$ErrorActionPreference='Stop'
$root=Join-Path $env:LOCALAPPDATA 'UniversalStudioFreeAI'
if(-not(Test-Path -LiteralPath $root)){New-Item -ItemType Directory -Path $root|Out-Null}
if((Get-Item -LiteralPath $root -Force).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Unexpected credentials directory link'}
$providers=@(
  @{Id='openrouter';Name='OpenRouter';URL='https://openrouter.ai/settings/keys';Instruction='Використовуй окремий безкоштовний ключ. Не додавай платні кредити.'},
  @{Id='groq';Name='Groq';URL='https://console.groq.com/keys';Instruction='Перевір, що акаунт на тарифі Free, без переходу на платний.'},
  @{Id='gemini';Name='Gemini';URL='https://aistudio.google.com/apikey';Instruction='Перевір, що Google AI Studio показує Free tier, а білінг проєкту НЕ підключено.'}
)
Write-Host 'Universal Studio - налаштування безкоштовних моделей'
Write-Host 'Ключі шифруються для цього Windows-акаунта. Не надсилай їх у чат.'
Write-Host 'Натисни Enter, щоб пропустити сервіс. Введи FREE лише після перевірки безкоштовного тарифу.'
foreach($p in $providers){
  $file=Join-Path $root ($p.Id+'.dpapi')
  Write-Host ('--- '+$p.Name+' ---')
  Write-Host $p.URL
  Write-Host $p.Instruction
  if(Test-Path -LiteralPath $file){Write-Host 'Ключ уже збережено. Він залишиться без змін, якщо ти не підтвердиш заміну.'}
  if((Read-Host 'Введи FREE, якщо ключ безкоштовний, або натисни Enter') -cne 'FREE'){continue}
  $key=Read-Host 'Встав API-ключ сюди (символи приховані)' -AsSecureString
  if($key.Length -lt 20 -or $key.Length -gt 512){Write-Host 'Неправильна довжина ключа. Попередні налаштування не змінено.'; $key.Dispose();continue}
  try{
    if((Read-Host 'Зберегти ключ локально? Введи YES для підтвердження') -cne 'YES'){continue}
    $temp=Join-Path $root ($p.Id+'.'+[Guid]::NewGuid().ToString('N')+'.tmp')
    try{
      [IO.File]::WriteAllText($temp,($key|ConvertFrom-SecureString),[Text.UTF8Encoding]::new($false))
      if(Test-Path -LiteralPath $file){if((Get-Item -LiteralPath $file -Force).Attributes -band [IO.FileAttributes]::ReparsePoint){throw 'Unexpected key file link'};[IO.File]::Replace($temp,$file,$null)}
      else {[IO.File]::Move($temp,$file)}
      Write-Host ($p.Name+' - ключ зашифровано локально.')
    }finally{if(Test-Path -LiteralPath $temp){Remove-Item -LiteralPath $temp -Force}}
  }finally{$key.Dispose()}
}
Write-Host 'Готово. Збережи відкритий проєкт і перезапусти Universal Studio.'
Write-Host 'Жодного API-запиту чи покупки не здійснено.'
