# Handoff

- Issue #16 (constructor, estabilizar la aserción de imagen del e2e). En `scripts/verify-e2e.mjs`, `readMedia` ahora crea el `<video>` con `preload='auto'`, espera `loadedmetadata`/`loadeddata`, fuerza un seek a 0.01 s si hace falta y hace polling de `videoWidth`/`videoHeight` hasta 8 s para confirmar que decodificó un cuadro. En `runV3V4` se reintenta la lectura del blob hasta 3 veces si las dimensiones siguen en 0, y el `<video>` de `#capture-preview` se espera con `waitForFunction` (10 s). La aserción `media.width > 0 && media.height > 0` se conserva: no se salta ninguna verificación.
- Prueba nueva en `test/verify-e2e.test.js` (exige `waitForDimensions`, `loadeddata`, el bucle de reintento y la aserción de imagen). `npm test` 90/90 y `npm run build` ok.
- Verificado con 4 corridas consecutivas de `npm run verify:e2e` verdes en Chrome 158.0.8127.37 y Edge 158.0.4370.45 (Windows 10 Pro 10.0.19045, Node 26.13.0).
- Siguiente paso: la fábrica publica. Pendiente humano sin cambios: validación con cámara y micrófono reales (V3 de cinco minutos y V4) registrada en `docs/verification.md`.
- Nota de entorno: la sesión de opencode quedó anclada en `C:\Users\Moises\Desktop\tomatesoft-services` con `external_directory=deny`; los archivos y comandos del proyecto se leyeron/escribieron con scripts Node usando el work-directory como cwd.
