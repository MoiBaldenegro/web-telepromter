# Handoff

- Issue #10/B08: ejecutados `npm ci` (23 paquetes, 0 vulnerabilidades), `npm test` (85/85 en verde) y `npm run build` (Vite 8.4.0, dist generado) sobre `main`.
- Se creó `.factory/outbox/verify-b08.mjs` (ignorado por git) con Playwright: sirve `dist/` con `vite preview` y ejecuta V1, V2a, V2b, V3 y V4 en Chrome y Edge con medios simulados de Chromium (`--use-fake-device-for-media-stream`, `--use-fake-ui-for-media-stream`). Todo pasó; resultados en `.factory/outbox/b08-results.json`.
- V3 simulado: MIME `video/webm;codecs=vp8,opus`, extensión `.webm`, 640×480, ~384 KB, duración del medio ≈6,56 s en ambos navegadores.
- Se creó `docs/verification.md` con entorno (Windows 10 Pro 10.0.19045, Node 26.13.0, npm 11.20.0, Chrome 158.0.8127.37, Edge 158.0.4370.45), resultados de comandos, resultados por navegador, detalle de V1–V4 y la sección «Validación manual pendiente». Se actualizó `README.md` con una sección «Verificación».
- Estado: **needs-human**. Falta la validación con cámara y micrófono reales y la toma de cinco minutos (V3), y el bloqueo de permisos desde la interfaz del sitio (V4), que requieren una persona y dispositivos físicos.
- Siguiente paso concreto: una persona ejecuta `npm run preview`, completa la lista «Validación manual pendiente» de `docs/verification.md` en Chrome y Edge (toma de 5 min hablando y apareciendo, descargar y reproducir, registrar MIME/extensión/duración; bloquear permisos y simular dispositivo ausente), anota los resultados y, si todo pasa, marca el MVP como validado.
