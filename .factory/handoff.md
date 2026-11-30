# Handoff

- Issue #4/B02 completado. El editor admite importación UTF-8 de TXT y Markdown, texto pegado y cambios de formato. El visor genera DOM con una lista permitida y muestra en español los errores de importación, que conservan texto, formato y posición. Las selecciones obsoletas se descartan.
- `npm ci`, `npm test` (7 pruebas) y `npm run build` pasaron con Node.js 26.13.0. `test/fixtures/` contiene las muestras de V1 y el guion de 60 líneas para V2.
- V1 pasó sobre la compilación estática en Windows 10 (10.0.19045), Chrome 158.0.8127.37 y Edge 158.0.4370.45 de escritorio en modo headless. Se comprobó pegado, edición, estructura, HTML literal, ausencia de diálogos y peticiones a `example.invalid`, y conservación del guion ante ambos errores de V1. La lectura rechazada se cubrió con `node:test`.
- Para repetir la verificación automatizada local, instalar Playwright Core con `npm.cmd install --prefix .factory/outbox/v1-tools playwright-core --cache .factory/outbox/v1-npm-cache` y ejecutar `node .factory/outbox/verify-v1.mjs` después de compilar. El script de esta corrida está en el directorio ignorado de la fábrica.
- Siguiente paso. Ejecutar el issue #5/B03 para conectar las preferencias de lectura y la pantalla completa al visor. El issue #7/B05 también está habilitado por B01.
