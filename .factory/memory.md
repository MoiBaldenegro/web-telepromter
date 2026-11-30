# Memoria de web-telepromter

Decisiones, convenciones y aprendizajes que cualquier agente futuro debe conocer.
Agrega entradas cortas y fechadas; no borres las de otros salvo que ya no sean ciertas.

- 2026-11-30 · Issue #1. El MVP se define en `docs/vision.md`. Se eligió una aplicación estática en español, con Chrome y Edge de escritorio en Windows como referencia inicial.
- 2026-11-30 · La grabación se interpreta como video de cámara y audio de micrófono con descarga local. El teleprompter también funciona por separado y solo las preferencias de lectura se conservan entre sesiones.
- 2026-11-30 · Issue #2. La arquitectura propone Vite, módulos ES, `node:test` y `markdown-it` con un visor que genera nodos permitidos. La preferencia de pantalla completa se guarda y su activación requiere un gesto tras recargar.
- 2026-11-30 · Issue #2. Lectura y captura tienen estados independientes. La toma se negocia según capacidades del navegador y la extensión sale del MIME efectivo. V1–V4 en `docs/backlog.md` guían las pruebas de los criterios de éxito en Chrome y Edge para Windows.
- 2026-11-30 · Issue #3/B01. Node.js mínimo 22.12.0, Vite 8.4.0 como dependencia de desarrollo fijada en el lockfile y pruebas con `node:test`. El HTML contiene la pantalla base y `src/main.js` importa la hoja de estilos.
- 2026-11-30 · Issue #4/B02. `src/script.js` valida y decodifica archivos, descarta selecciones obsoletas y construye el fragmento seguro de Markdown con `markdown-it` 15.0.3. `src/main.js` actualiza el visor y reinicia su posición al cambiar el guion o el formato. Las muestras V1 y el guion de 60 líneas están en `test/fixtures/`.
- 2026-11-30 · Issue #5/B03. `src/preferences.js` centraliza validación, persistencia y pantalla completa. Clave única `web-teleprompter:preferences:v1`; cada campo inválido o faltante cae a su predeterminado sin romper la sesión. La preferencia de pantalla completa se guarda pero nunca se entra automáticamente al cargar: requiere clic. `fullscreenchange` mantiene el botón sincronizado. Velocidad en px/s (5–300, predeterminado 40) para B04.
- 2026-11-30 · Issue #5/B03. El visor tiene `.reader-content` dentro de `.reader-display`: el display conserva el scroll y el contenido recibe ancho/espejo. Verificación V2a automatizada en `.factory/outbox/verify-v2a.mjs`; en headless hace falta `page.bringToFront()` para que `requestFullscreen` no devuelva «not granted».
