@echo off
setlocal
set SCRIPT_DIR=%~dp0

set VENV_PY=%SCRIPT_DIR%.venv\Scripts\python.exe

if not exist "%VENV_PY%" (
    set VENV_PY=python
)

"%VENV_PY%" "%SCRIPT_DIR%censor.py" %*
