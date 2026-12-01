# Teleprompter web

[![CI](https://github.com/MoiBaldenegro/web-telepromter/actions/workflows/ci.yml/badge.svg)](https://github.com/MoiBaldenegro/web-telepromter/actions/workflows/ci.yml)

Aplicación web estática en español para leer un guion mientras se graba una toma con la cámara y el micrófono. Incluye importación de `.txt` y `.md`, ajustes de lectura, control de avance, grabación con `MediaRecorder` y descarga local del video.

## Requisitos

- Node.js 22.12.0 o posterior y el npm incluido con Node.js.
- Chrome o Edge de escritorio en Windows para revisar la pantalla en el navegador.

## Comandos

| Comando | Resultado |
| --- | --- |
| `npm ci` | Instala las versiones fijadas en `package-lock.json`. Ejecútalo primero desde un clon limpio. |
| `npm test` | Ejecuta las pruebas con `node:test`. |
| `npm run dev` | Sirve la aplicación en desarrollo. |
| `npm run build` | Genera la distribución estática en `dist/`. |
| `npm run preview` | Sirve la distribución localmente después de compilarla (por omisión en `http://localhost:4173`). |
| `npm run verify:e2e` | Compila, sirve `dist/` y ejecuta V1–V4 con medios simulados en Chrome y Edge; termina con código distinto de cero si algo falla. |

Para revisar la pantalla, abre en Chrome o Edge la dirección de `localhost` que imprime Vite. Debes ver el título «Teleprompter web», el área «Guion» y el «Visor de lectura» sin errores en la consola. Pulsa Ctrl+C en la terminal para detener el servidor.

## Verificación

Los comandos `npm ci`, `npm test`, `npm run build` y `npm run preview` permiten repetir la instalación, las pruebas y la revisión de la distribución. Los resultados de la validación en Chrome y Edge de escritorio en Windows, el entorno y el procedimiento V1–V4 están en [docs/verification.md](docs/verification.md).

`npm run verify:e2e` repite la parte automatizada (V1–V4 con medios simulados de Chromium) sobre la distribución compilada en Chrome y Edge, sin cámara ni micrófono reales. El script versionado vive en `scripts/verify-e2e.mjs` y siempre cierra el servidor de `vite preview` y los perfiles temporales al terminar. Requiere tener Chrome y Edge instalados. La validación con cámara y micrófono reales, incluida una toma de cinco minutos, requiere una persona y está descrita en ese documento.
