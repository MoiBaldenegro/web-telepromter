# Handoff

- Issue #28. Se implementó una biblioteca privada en Supabase para guardar y reabrir guiones desde el editor, conservar sus cambios, filtrar por estado y marcar como Pendiente o Grabado. La migración restringe el acceso a la cuenta propietaria. El README documenta la configuración local y en GitHub Pages.
- Pasaron `npm ci`, `npm test` (100/100), `npm run build` y `npm run verify:e2e` en Chrome y Edge. La migración se probó en PostgreSQL embebido y el navegador usó respuestas de prueba de Supabase.
- Estado `needs-human`. El entorno carece de un proyecto Supabase configurado. El siguiente paso es habilitar un proyecto, aplicar `supabase/migrations/20261201000000_create_scripts.sql`, crear un usuario confirmado de Supabase Auth y configurar `VITE_SUPABASE_URL` y `VITE_SUPABASE_PUBLISHABLE_KEY` en `.env` y en las variables de Actions para Pages. Después, verificar guardado, reapertura tras recargar y cambio de estado contra el servicio real.
