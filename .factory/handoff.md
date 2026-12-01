# Handoff

- Issue #22/B10 completado. Grabar invalida enseguida la lectura de archivo pendiente. Su resultado tardío conserva el guion, el formato, la posición del visor y el mensaje de importación vigentes. Una selección nueva tras la toma se importa normalmente.
- La regresión reprodujo el fallo antes del arreglo. El 2026-12-01 pasaron `npm test` (94/94) y `npm run verify:e2e` (V1–V4 y B10 en Chrome 158.0.8127.37 y Edge 158.0.4370.45 con medios simulados).
- Siguiente paso. La fábrica publica el #22 y continúa con el #23, que ya está abierto. `productionReady=false`.
