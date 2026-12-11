@echo off
setlocal
set PORT=8765
set APPDIR=%~dp0app

powershell -NoProfile -Command "try{(New-Object Net.Sockets.TcpClient).Connect('127.0.0.1',%PORT%);exit 0}catch{exit 1}" >nul 2>&1
if errorlevel 1 (
  start "" /min py -3 -m http.server %PORT% --bind 127.0.0.1 --directory "%APPDIR%"
  ping -n 3 127.0.0.1 >nul
)

set EDGE=%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe
if exist "%EDGE%" (
  start "" "%EDGE%" --app="http://127.0.0.1:%PORT%/index.html" --window-size=430,900
  exit /b
)
set CHROME=%ProgramFiles%\Google\Chrome\Application\chrome.exe
if exist "%CHROME%" (
  start "" "%CHROME%" --app="http://127.0.0.1:%PORT%/index.html" --window-size=430,900
  exit /b
)
start "" "http://127.0.0.1:%PORT%/index.html"
