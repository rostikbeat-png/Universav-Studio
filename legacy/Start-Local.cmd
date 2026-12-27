@echo off
set "ROOT=%~dp0.."
cd /d "%ROOT%"
node server\main.mjs 8 --open
pause
