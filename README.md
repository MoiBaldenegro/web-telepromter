# Teleprompter web

Aplicación web estática en español para leer un guion mientras se graba una toma. El esqueleto inicial muestra el área del guion, el visor vacío y los controles deshabilitados.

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
| `npm run preview` | Sirve la distribución localmente después de compilarla. |

Para revisar la pantalla, abre en Chrome o Edge la dirección de `localhost` que imprime Vite. Debes ver el título «Teleprompter web», el área «Guion» y el «Visor de lectura» sin errores en la consola. Pulsa Ctrl+C en la terminal para detener el servidor.
