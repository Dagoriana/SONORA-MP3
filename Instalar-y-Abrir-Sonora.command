#!/usr/bin/env bash
set -e
cd "$(dirname "$0")"

echo "============================================================"
echo "  SONORA MP3 - Instalacion y Configuracion Automatica"
echo "============================================================"
echo ""

if ! command -v node >/dev/null 2>&1; then
  echo "Node.js no encontrado. Instalando o abriendo pagina de descarga..."
  if command -v brew >/dev/null 2>&1; then
    brew install node
  else
    echo "Instala Node.js 22+ desde https://nodejs.org y vuelve a abrir este archivo."
    read -r -p "Pulsa Enter para salir..."
    exit 1
  fi
fi

if [ ! -d "node_modules" ]; then
  echo "[1/3] Instalando dependencias y FFmpeg integrado..."
  npm install
else
  echo "[1/3] Dependencias listas."
fi

if [ ! -f ".env" ]; then
  echo ""
  echo "[2/3] Configuracion inicial de Spotify (pulsa Enter para omitir):"
  echo "Agrega como Redirect URI en Spotify Developer: http://localhost:3000/auth/callback"
  read -r -p "SPOTIFY_CLIENT_ID: " SP_ID
  read -r -p "SPOTIFY_CLIENT_SECRET: " SP_SEC
  cat > .env <<EOF
APP_URL="http://localhost:3000"
SPOTIFY_CLIENT_ID="${SP_ID}"
SPOTIFY_CLIENT_SECRET="${SP_SEC}"
EOF
  echo "Archivo .env guardado."
else
  echo "[2/3] Configuracion .env detectada."
fi

echo ""
echo "[3/3] Iniciando Sonora MP3 en http://localhost:3000 ..."
(
  sleep 3
  if command -v open >/dev/null 2>&1; then
    open "http://localhost:3000"
  elif command -v xdg-open >/dev/null 2>&1; then
    xdg-open "http://localhost:3000" >/dev/null 2>&1 || true
  fi
) &

npm run dev
