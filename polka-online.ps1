$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $MyInvocation.MyCommand.Path
$app  = Join-Path $root 'app'
$port = 8765
$logOut = Join-Path $root 'tunnel.out.log'
$logErr = Join-Path $root 'tunnel.err.log'
$ssh  = 'C:\WINDOWS\System32\OpenSSH\ssh.exe'

function Test-Port($p) {
    try { $c = New-Object Net.Sockets.TcpClient; $c.Connect('127.0.0.1', $p); $c.Close(); return $true }
    catch { return $false }
}

if (-not (Test-Path $app)) { Write-Host "Не найдена папка app рядом со скриптом." -ForegroundColor Red; Read-Host "Enter — закрыть"; exit 1 }
if (-not (Test-Path $ssh)) { Write-Host "Не найден ssh.exe. Включите компонент Windows «Клиент OpenSSH»." -ForegroundColor Red; Read-Host "Enter — закрыть"; exit 1 }
if (-not (Get-Command python -ErrorAction SilentlyContinue)) { Write-Host "Не найден Python. Установите с python.org и отметьте «Add Python to PATH»." -ForegroundColor Red; Read-Host "Enter — закрыть"; exit 1 }

if (-not (Test-Port $port)) {
    Write-Host "Запускаю локальный сервер на порту $port ..."
    Start-Process -FilePath 'python' -ArgumentList '-m','http.server',"$port",'--bind','127.0.0.1','--directory',$app -WindowStyle Hidden | Out-Null
    for ($i = 0; $i -lt 40; $i++) { Start-Sleep -Milliseconds 300; if (Test-Port $port) { break } }
    if (-not (Test-Port $port)) { Write-Host "Сервер не поднялся: возможно, порт $port занят." -ForegroundColor Red; Read-Host "Enter — закрыть"; exit 1 }
} else {
    Write-Host "Локальный сервер уже работает на порту $port."
}

Get-CimInstance Win32_Process -Filter "Name='ssh.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -like '*serveo*' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Remove-Item -LiteralPath $logOut, $logErr -Force -ErrorAction SilentlyContinue

Write-Host "Открываю туннель наружу ..."
$sshArgs = @('-o','StrictHostKeyChecking=no','-o','UserKnownHostsFile=NUL','-o','ServerAliveInterval=30','-T','-R',"80:127.0.0.1:$port",'serveo.net')
$tunnel = Start-Process -FilePath $ssh -ArgumentList $sshArgs -RedirectStandardError $logErr -RedirectStandardOutput $logOut -WindowStyle Hidden -PassThru

$url = $null
for ($i = 0; $i -lt 60; $i++) {
    Start-Sleep -Milliseconds 500
    foreach ($f in @($logOut, $logErr)) {
        if (Test-Path $f) {
            $text = Get-Content -LiteralPath $f -Raw -ErrorAction SilentlyContinue
            if ($text -match 'https://[a-zA-Z0-9\-]+\.serveousercontent\.com') { $url = $Matches[0]; break }
        }
    }
    if ($url) { break }
    if ($tunnel.HasExited) { break }
}

if (-not $url) {
    Write-Host "Не удалось получить ссылку. Содержимое лога:" -ForegroundColor Red
    foreach ($f in @($logOut, $logErr)) { if (Test-Path $f) { Get-Content -LiteralPath $f -Tail 15 } }
    Read-Host "Enter — закрыть"
    exit 1
}

Set-Clipboard -Value $url
Write-Host ""
Write-Host "Полка доступна по ссылке:" -ForegroundColor Green
Write-Host "  $url" -ForegroundColor Yellow
Write-Host "(ссылка скопирована в буфер обмена)"
Write-Host ""
Write-Host "Ссылка живёт, пока открыто это окно и включён компьютер."
Start-Process $url
Read-Host "Enter — остановить туннель и закрыть"

Stop-Process -Id $tunnel.Id -Force -ErrorAction SilentlyContinue
