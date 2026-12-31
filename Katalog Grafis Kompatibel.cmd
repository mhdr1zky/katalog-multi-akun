@echo off
cd /d "%~dp0"
python katalog.py --grafis-kompatibel
if errorlevel 1 pause
