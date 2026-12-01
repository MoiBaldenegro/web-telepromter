# Handoff

- Issue #32 en estado `done`. La biblioteca abre con «Pendientes» al iniciar sesión o recargar. «Todos los estados» y «Grabados» se pueden seleccionar manualmente.
- Pasaron `npm test` (102/102), `npm run build` y `npm run verify:e2e` en Chrome y Edge. La prueba de biblioteca usa respuestas simuladas de Supabase y verifica el filtro inicial, el cambio a todos los estados y el filtro tras recargar con guiones de ambos estados.
- Siguiente paso. La fábrica publica el cambio. Después, abrir la biblioteca publicada con guiones pendientes y grabados y comprobar que «Pendientes» es el filtro inicial.
- Del issue #31 queda verificar en el despliegue que se aplicó la migración `supabase/migrations/20261201000001_add_script_video_type.sql` y que se puede guardar, reabrir y filtrar un guion por tipo.
