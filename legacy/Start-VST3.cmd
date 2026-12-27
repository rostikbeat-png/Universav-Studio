@echo off
set "ROOT=%~dp0.."
cd /d "%ROOT%"
if not exist "%ROOT%\.vst-env\Scripts\python.exe" (
  echo This optional mode installs Pedalboard and NumPy in this project folder.
  choice /M "Install the local VST3 renderer from PyPI"
  if errorlevel 2 exit /b
  python -m venv "%ROOT%\.vst-env" || goto failed
)
"%ROOT%\.vst-env\Scripts\python.exe" -I -c "import pedalboard, numpy" 2>nul
if errorlevel 1 "%ROOT%\.vst-env\Scripts\python.exe" -m pip install --only-binary=:all: pedalboard==0.9.26 numpy || goto failed
set STUDIO_VST=1
call "%~dp0Start-Local.cmd"
exit /b
:failed
echo Cannot prepare VST3. Check Python 3.12 and internet access.
pause
exit /b 1
