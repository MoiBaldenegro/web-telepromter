# Handoff

- Issue #10/B08 (validación del MVP en Windows): repetido sobre un clon de `main` con `npm ci` limpio (23 paquetes, 0 vulnerabilidades), `npm test` (85/85 en verde, ~0,41 s) y `npm run build` (Vite 8.4.0, dist generado).
- Se re-ejecutó `.factory/outbox/verify-b08.mjs` sobre `vite preview` con medios simulados: V1, V2a, V2b, V3 y V4 pasan en Chrome 158.0.8127.37 y Edge 158.0.4370.45. Resultados en `.factory/outbox/b08-results.json`.
- V3 simulado: MIME `video/webm;codecs=vp8,opus`, extensión `.webm`, 640×480, duración del medio ≈6,56 s en ambos navegadores.
- `docs/verification.md` recoge entorno, comandos, resultados, detalle V1–V4 y la sección «Validación manual pendiente»; se añadió la nota de la repetición del agente (2026-11-30). `README.md` mantiene la sección «Verificación».
- La persona mantenedora indicó que hará la validación con cámara y micrófono reales (toma de 5 min) y el bloqueo de permisos después. Por eso el MVP aún no se marca como validado.
- Estado: **done** para el alcance del agente; la parte que requiere dispositivos reales queda asignada a una persona.
- Siguiente paso concreto: una persona ejecuta `npm run preview` y completa la lista «Validación manual pendiente» de `docs/verification.md` en Chrome y Edge; si todo pasa, marca el MVP como validado.
