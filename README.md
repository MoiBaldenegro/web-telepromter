# Teleprompter web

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

Para revisar la pantalla, abre en Chrome o Edge la dirección de `localhost` que imprime Vite. Debes ver el título «Teleprompter web», el área «Guion» y el «Visor de lectura» sin errores en la consola. Pulsa Ctrl+C en la terminal para detener el servidor.

## Verificación

Los comandos `npm ci`, `npm test`, `npm run build` y `npm run preview` permiten repetir la instalación, las pruebas y la revisión de la distribución. Los resultados de la validación en Chrome y Edge de escritorio en Windows, el entorno y el procedimiento V1–V4 están en [docs/verification.md](docs/verification.md). La validación con cámara y micrófono reales, incluida una toma de cinco minutos, requiere una persona y está descrita en ese documento.
