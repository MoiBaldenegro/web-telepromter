# Handoff

- Issue #25 (B12) completado. El evento `resize` de la ventana llama a `refreshLayout()`. Si queda recorrido, el visor conserva su posición y pasa a Lectura pausada. Si queda al fondo, conserva Fin del guion.
- `npm test` pasó (96/96) y `npm run verify:e2e` pasó en Chrome 158.0.8127.37 y Edge 158.0.4370.45, incluidas B11 y la nueva regresión B12 con el botón y Espacio.
- El siguiente paso es que la fábrica publique el cambio. Sigue pendiente la validación manual V3 y V4 con dispositivos reales según `docs/verification.md`.
