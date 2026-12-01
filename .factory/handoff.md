# Handoff

- Issue #24 completado como planificación. `docs/architecture.md`, `docs/backlog.md` y `docs/verification.md` registran el estado del MVP, las correcciones B10 y B11 y el fallo B12. `.factory/outbox/result.json` contiene `status=done`, `productionReady=false` y un issue para constructor.
- Pasaron `npm test` (96/96), `npm run build` y `npm run verify:e2e` (V1–V4, MXVI, B10 y B11 en Chrome 158.0.8127.37 y Edge 158.0.4370.45, con medios simulados). La prueba manual con dispositivos reales sigue pendiente.
- Siguiente paso. Implementar B12 (`p2`), que debe habilitar Reanudar lectura cuando reducir la altura de la ventana deja recorrido después de finalizar el guion. El backlog incluye medidas, guion de reproducción y criterios de aceptación.
