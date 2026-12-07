@echo off
rem Doble clic para abrir Arrox en http://localhost:3000
title Arrox
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo No encuentro Node.js. Instalalo desde https://nodejs.org ^(version LTS^) y vuelve a abrir este archivo.
  pause
  exit /b 1
)
node scripts\iniciar.mjs
pause
