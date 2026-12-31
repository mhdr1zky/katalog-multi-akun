@echo off
cd /d "%~dp0"
python katalog.py
if errorlevel 1 pause
