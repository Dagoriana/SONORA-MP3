@echo off
setlocal enabledelayedexpansion
title Sonora MP3 - Instalador y Lanzador

cd /d "%~dp0"
echo ============================================================
echo   SONORA MP3 - Instalacion y Configuracion Automatica
echo ============================================================
echo.

where node >nul 2>nul
if errorlevel 1 (
  echo [1/4] Node.js no encontrado. Instalando Node.js LTS con winget...
  winget install -e --id OpenJS.NodeJS.LTS --accept-package-agreements --accept-source-agreements
  if errorlevel 1 (
    echo.
    echo ERROR: No se pudo instalar Node.js automaticamente.
    echo Descargalo desde https://nodejs.org e intentalo de nuevo.
    pause
    exit /b 1
  )
  echo.
  echo Node.js instalado. Cierra esta ventana y vuelve a abrir este archivo.
  pause
  exit /b 0
)

if not exist "node_modules" (
  echo [2/4] Instalando dependencias y motor FFmpeg integrado...
  call npm install
  if errorlevel 1 (
    echo ERROR instalando dependencias.
    pause
    exit /b 1
  )
) else (
  echo [2/4] Dependencias listas.
)

if not exist ".env" (
  echo.
  echo [3/4] Configuracion inicial de Spotify ^(opcional, pulsa Enter para omitir^):
  echo Crea tu app en https://developer.spotify.com/dashboard
  echo y agrega como Redirect URI: http://localhost:3000/auth/callback
  echo.
  set /p SP_ID="Pega tu SPOTIFY_CLIENT_ID: "
  set /p SP_SEC="Pega tu SPOTIFY_CLIENT_SECRET: "
  (
    echo APP_URL="http://localhost:3000"
    echo SPOTIFY_CLIENT_ID="!SP_ID!"
    echo SPOTIFY_CLIENT_SECRET="!SP_SEC!"
  ) > .env
  echo Archivo .env creado correctamente.
) else (
  echo [3/4] Configuracion .env detectada.
)

echo.
echo [4/4] Iniciando Sonora MP3 en http://localhost:3000 ...
echo Cuando se abra Chrome o Edge, pulsa "Instalar App PC" en la barra superior.
echo No cierres esta ventana mientras uses la aplicacion.
echo.
start "" cmd /c "timeout /t 3 /nobreak >nul && start http://localhost:3000"
call npm run dev
pause
