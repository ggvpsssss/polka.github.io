@echo off
chcp 65001 >nul
setlocal
set "APP=%~dp0app"
set "PORT=8765"
set "IPFILE=%TEMP%\polka_ip.txt"

if not exist "%APP%\index.html" (
  echo Не нашёл папку app рядом с этим файлом.
  pause
  exit /b 1
)

where python >nul 2>&1
if errorlevel 1 (
  echo Не найден Python. Установите его с python.org и отметьте "Add Python to PATH".
  pause
  exit /b 1
)

rem адрес компьютера в домашней сети
powershell -NoProfile -ExecutionPolicy Bypass -Command "$ip=(Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway -ne $null -and $_.NetAdapter.Status -eq 'Up' } | ForEach-Object { $_.IPv4Address.IPAddress } | Select-Object -First 1); if(-not $ip){$ip=(Get-NetIPAddress -AddressFamily IPv4 | Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } | Select-Object -First 1).IPAddress}; Set-Content -Path '%IPFILE%' -Value $ip -Encoding ASCII"
set /p IP=<"%IPFILE%"

if "%IP%"=="" (
  echo Не удалось определить адрес компьютера в сети. Посмотрите его командой ipconfig.
  pause
  exit /b 1
)

echo.
echo   Полка на телефоне
echo   -----------------
echo   Телефон и компьютер должны быть в одной сети Wi-Fi.
echo.
echo   Адрес для телефона:  http://%IP%:%PORT%/
echo.
echo   Сервер работает, пока открыто это окно.
echo   Если Windows спросит про доступ в сеть для python.exe - разрешите.
echo   Остановить: закройте окно "Polka server" на панели задач.
echo.

start "Polka server" /min python -m http.server %PORT% --bind 0.0.0.0 --directory "%APP%"

powershell -NoProfile -ExecutionPolicy Bypass -Command "$u='http://%IP%:%PORT%/'; for($i=0;$i -lt 15;$i++){ try { (Invoke-WebRequest -UseBasicParsing $u -TimeoutSec 1) | Out-Null; exit 0 } catch { Start-Sleep -Milliseconds 400 } }; exit 1"
if errorlevel 1 (
  echo.
  echo Сервер не ответил. Возможно, порт %PORT% занят другим приложением
  echo или Windows блокирует python.exe в брандмауэре.
  echo.
)

echo   Проверка: сервер отвечает. Наберите адрес на телефоне и добавьте на главный экран.
echo.
pause
