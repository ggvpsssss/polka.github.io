@echo off
setlocal
set "APP=%~dp0app"
set "PORT=8765"
set "URL=http://127.0.0.1:%PORT%/"

rem 1. Server already running?
powershell -NoProfile -ExecutionPolicy Bypass -Command "try { (Invoke-WebRequest -UseBasicParsing '%URL%' -TimeoutSec 2) | Out-Null; exit 0 } catch { exit 1 }"
if not errorlevel 1 goto open

rem 2. Need Python to serve the app locally
where python >nul 2>&1
if errorlevel 1 goto nopython

start "Polka server" /min python -m http.server %PORT% --bind 127.0.0.1 --directory "%APP%"

rem 3. Wait until it answers
powershell -NoProfile -ExecutionPolicy Bypass -Command "$u='%URL%'; for($i=0;$i -lt 15;$i++){ try { (Invoke-WebRequest -UseBasicParsing $u -TimeoutSec 1) | Out-Null; exit 0 } catch { Start-Sleep -Milliseconds 400 } }; exit 1"
if errorlevel 1 goto fail

:open
rem 4. Open as a separate app window (no address bar)
set "EDGE=C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe"
if exist "%EDGE%" (
  start "" "%EDGE%" --app=%URL% --window-size=430,900
) else (
  start "" "%URL%"
)
exit /b 0

:nopython
echo Python not found. Install Python from python.org (check "Add to PATH") and run this file again.
echo Manual start: python -m http.server %PORT% --directory "%APP%"
pause
exit /b 1

:fail
echo Could not start the local server on port %PORT%.
echo Port may be busy - close the "Polka server" window or change PORT in this file.
pause
exit /b 1
