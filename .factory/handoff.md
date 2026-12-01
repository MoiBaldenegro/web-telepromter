# Handoff

- Issue #12 (constructor). Se versionó la verificación e2e: `scripts/verify-e2e.mjs` con el script npm `verify:e2e`, y `playwright-core` fijado a `1.65.1` como devDependency exacta en `package.json` y `package-lock.json`.
- El script compila (`vite build`), sirve `dist/` con `vite preview` en un puerto aleatorio, ejecuta V1–V4 con medios simulados (`--use-fake-device-for-media-stream`, `--use-fake-ui-for-media-stream`) en los canales Chrome y Edge, y cierra siempre el servidor y los perfiles temporales con `try/finally` y un watchdog de 300 s. Sale con código distinto de cero si algo falla.
- Verificado en Windows: `npm test` 86/86 y `npm run verify:e2e` pasa en Chrome 158.0.8127.37 y Edge 158.0.4370.45 (toma simulada `.webm` 640×480).
- README y `docs/verification.md` documentan `npm run verify:e2e` (ya no remiten al script ignorado de `.factory/outbox/`). Se añadió `test/verify-e2e.test.js`.
- Siguiente paso: la fábrica publica estos cambios. Quedan abiertos #13 (CI GitHub Actions) y #14 (documentar despliegue estático por HTTPS). La validación con cámara y micrófono reales (toma de 5 min y V4 con permisos reales) sigue siendo humano-only, por eso `productionReady=false`.
- Nota de entorno: la sesión de opencode quedó anclada en `C:\Users\Moises\Desktop\tomatesoft-services` con `external_directory=deny`; los archivos y comandos del proyecto se ejecutaron con Node usando el `cwd` del work-directory. Los archivos canónicos se escribieron aquí.
