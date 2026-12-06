@echo off
cd /d "%~dp0"
call npm.cmd run dev -- --host 127.0.0.1 --open /player-profile/CT2027
if errorlevel 1 pause
