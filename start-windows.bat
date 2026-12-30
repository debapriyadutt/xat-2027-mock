@echo off
title XAT 2027 Mock Portal - Local Server
cd /d "%~dp0"
echo Starting XAT 2027 Mock Portal on http://localhost:8080 ...
start "" "http://localhost:8080/index.html"
where python >nul 2>nul
if %errorlevel%==0 (
  python -m http.server 8080 --bind 127.0.0.1
) else (
  where py >nul 2>nul
  if %errorlevel%==0 (
    py -m http.server 8080 --bind 127.0.0.1
  ) else (
    echo Python not found. Opening standalone offline file instead...
    start "" "xat-2027-all-11-mocks.html"
    pause
  )
)
