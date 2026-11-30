# Handoff

- Issue #2 completado. `docs/architecture.md` define el flujo del guion a la descarga, los estados de lectura y captura, la gestión de dispositivos y formatos y el tratamiento de Markdown.
- `docs/backlog.md` ordena B01–B08 y vincula los cuatro criterios de `docs/vision.md` con verificaciones reproducibles en Chrome y Edge de escritorio en Windows. `.factory/outbox/result.json` propone esas ocho tareas con rol constructor.
- El repositorio aún no contiene código de producto ni pruebas del MVP. Las verificaciones en navegador se ejecutarán durante la construcción y validación.
- Siguiente paso. Ejecutar B01 para dejar el esqueleto estático con `npm ci`, `npm test`, `npm run build` y los comandos de desarrollo documentados.
