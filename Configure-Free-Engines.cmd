@echo off
cd /d "%~dp0"
powershell.exe -NoProfile -File "%~dp0Configure-Free-Engines.ps1"
pause
