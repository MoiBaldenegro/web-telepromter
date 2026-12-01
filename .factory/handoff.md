# Handoff

- Issue #31 en estado `done`. La biblioteca tiene tarjetas adaptables y filtros por estado y tipo. El editor agrupa título, tipo y acciones de guardado. Supabase y MCP aceptan guiones cortos y largos. Los guiones anteriores conservan sus datos y se muestran como Sin clasificar.
- Pasaron `npm test` (102/102), `npm run build` y `npm run verify:e2e` en Chrome y Edge. Las pruebas usan PostgreSQL embebido, respuestas de prueba de Supabase y medios simulados.
- Siguiente paso. Aplicar `supabase/migrations/20261201000001_add_script_video_type.sql` en el proyecto Supabase antes de publicar esta versión. Después de publicar, comprobar en la biblioteca en línea que un guion puede guardarse, reabrirse y filtrarse por tipo.
