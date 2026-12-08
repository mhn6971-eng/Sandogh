@echo off
title Sandogh Fund - Local Server
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0serve.ps1"
pause
