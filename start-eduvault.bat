@echo off
setlocal
cd /d "%~dp0"

call :ensure_service 5000 "EduVault Backend" "cd /d backend && npm run dev"
if errorlevel 1 exit /b 1

call :ensure_service 5173 "EduVault Frontend" "cd /d frontend && npm run dev -- --host 127.0.0.1"
if errorlevel 1 exit /b 1

start "" "http://localhost:5173"
exit /b 0

:ensure_service
call :check_port %1
if not errorlevel 1 exit /b 0

echo Starting %~2...
start "%~2" cmd /k "%~3"
for /l %%i in (1,1,45) do (
  call :check_port %1
  if not errorlevel 1 exit /b 0
  timeout /t 2 /nobreak >nul
)

echo ERROR: %~2 did not start on port %1. Check its terminal for the startup error.
exit /b 1

:check_port
powershell -NoProfile -Command "$client = New-Object Net.Sockets.TcpClient; try { $client.Connect('127.0.0.1', %1); exit 0 } catch { exit 1 } finally { $client.Dispose() }" >nul 2>nul
exit /b %errorlevel%
