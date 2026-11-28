# Sonora MP3

Aplicación web e instalable para PC (PWA) para capturar pistas de Spotify Premium en **WAV PCM 24 bits / 48 kHz sin pérdida**, codificarlas con **FFmpeg (SoX 28-bit)** a **MP3 320 kbps CBR**, **MP3 V0**, **M4A AAC 320 kbps HD** o **M4A ALAC Lossless**, editar etiquetas **ID3v2.3 / MP4** y organizar carpetas automáticamente.

---

## Instalación rápida en 1 clic en tu PC (Windows / macOS)

Ya no necesitas instalar FFmpeg manualmente ni configurar variables técnicas: **FFmpeg y FFprobe vienen integrados automáticamente con el proyecto**.

### Windows
1. Descarga el repositorio desde GitHub (**Code → Download ZIP** y descomprime, o usa `git clone`).
2. Haz doble clic en **`Instalar-y-Abrir-Sonora.bat`**.
3. El script instala automáticamente Node.js (si falta), las dependencias + FFmpeg integrado, te pide una sola vez tu `SPOTIFY_CLIENT_ID` y `SPOTIFY_CLIENT_SECRET` (opcional) y abre `http://localhost:3000`.
4. En Chrome o Edge pulsa **Instalar App PC** en la barra superior para fijarlo como programa independiente en tu computadora.

### macOS / Linux
1. Descarga o clona el repositorio.
2. Ejecuta `./Instalar-y-Abrir-Sonora.command` (o haz doble clic en macOS tras dar permiso `chmod +x Instalar-y-Abrir-Sonora.command`).
3. Abre `http://localhost:3000` en Chrome/Edge y pulsa **Instalar App PC**.

*(Recuerda añadir `http://localhost:3000/auth/callback` en **Redirect URIs** dentro de tu app en [Spotify Developer Dashboard](https://developer.spotify.com/dashboard).)*

---

## Importante sobre GitHub Pages (`github.io`)

**GitHub Pages (`usuario.github.io`) NO puede ejecutar esta aplicación completa**, porque solo aloja páginas estáticas (`HTML`, `CSS`, `JS`) y **Sonora MP3** usa un servidor Node.js (`server.ts`) para el intercambio OAuth de Spotify y la codificación de audio con FFmpeg.

Para usarla **sin límites en tu propia PC**, usa **`Instalar-y-Abrir-Sonora.bat`** o **`Instalar-y-Abrir-Sonora.command`**. Para usarla en línea desde otra cuenta de **Google AI Studio**, importa el repositorio desde GitHub y configura `SPOTIFY_CLIENT_ID` y `SPOTIFY_CLIENT_SECRET` en Secrets.
