# Handoff

- Issue #29 en estado `done`. Se implementó el servidor MCP local por stdio. La herramienta `insert_script` crea guiones pendientes en la biblioteca Supabase de la cuenta configurada. El README documenta la conexión y las variables.
- Pasaron `npm ci`, las 102 pruebas, la compilación y el e2e en Chrome y Edge. El MCP se probó con un cliente del SDK, respuestas simuladas de Supabase y la migración real en PostgreSQL embebido.
- Siguiente paso para la fábrica. Publicar los cambios del issue #29. Para usarlo con la biblioteca real, el README indica cómo configurar el cliente MCP con la misma cuenta de la web.
