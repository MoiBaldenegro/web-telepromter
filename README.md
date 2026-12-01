# Teleprompter web

[![CI](https://github.com/MoiBaldenegro/web-telepromter/actions/workflows/ci.yml/badge.svg)](https://github.com/MoiBaldenegro/web-telepromter/actions/workflows/ci.yml)

Aplicación web estática en español para leer un guion mientras se graba una toma con la cámara y el micrófono. Incluye importación de `.txt` y `.md`, ajustes de lectura, control de avance, grabación con `MediaRecorder` y descarga local del video.

## Biblioteca de guiones

Con Supabase configurado, inicia sesión en **Guiones guardados**, escribe o importa un guion, añade un título y pulsa **Guardar guion**. El guion queda **Pendiente**. Puedes abrirlo desde la lista, guardar cambios en el mismo guion y marcarlo como **Grabado** cuando termines. El filtro muestra todos los guiones, los pendientes o los grabados. Las tomas de video se descargan al equipo.

Para activar la biblioteca:

1. En un proyecto de Supabase aplica `supabase/migrations/20261201000000_create_scripts.sql` desde su editor SQL. La migración limita el acceso a los guiones de la cuenta autenticada.
2. Habilita el acceso por correo y contraseña en Supabase Auth y crea un usuario confirmado. [Inicio de sesión con contraseña](https://supabase.com/docs/reference/javascript/auth-signinwithpassword)
3. En el archivo `.env` de la raíz, añade `VITE_SUPABASE_URL` con la URL HTTPS del proyecto y `VITE_SUPABASE_PUBLISHABLE_KEY` con su clave `sb_publishable_…`. Reinicia Vite o vuelve a compilar después de cambiar los valores. Ambas variables son públicas en el sitio compilado. [Claves de API de Supabase](https://supabase.com/docs/guides/getting-started/api-keys)
4. Para GitHub Pages, configura ambas variables del mismo nombre en **Settings → Secrets and variables → Actions → Variables**, y ejecuta el workflow de despliegue.

## Insertar guiones con MCP

El servidor MCP se ejecuta localmente mediante `stdio`. Después de ejecutar `npm ci` y configurar la biblioteca, añade `MCP_SUPABASE_EMAIL` y `MCP_SUPABASE_PASSWORD` al archivo `.env` de la raíz. Usa la misma cuenta de Supabase Auth con la que abres **Guiones guardados** en la web. El servidor también admite esas variables y las dos variables `VITE_SUPABASE_*` desde el entorno del proceso.

Configura tu cliente MCP para ejecutar `node` con la ruta absoluta a `scripts/mcp-server.mjs` como argumento. Por ejemplo, para un cliente que use `mcpServers`:

```json
{
  "mcpServers": {
    "web-teleprompter": {
      "command": "node",
      "args": ["C:/ruta/al/web-telepromter/scripts/mcp-server.mjs"]
    }
  }
}
```

La herramienta `insert_script` recibe `title` (hasta 120 caracteres), `body` (el contenido) y `format` (`markdown` por omisión o `text`). Por ejemplo, envía `{"title":"Presentación","body":"# Inicio\n\nBienvenida al canal."}`. Cada llamada exitosa crea un guion y devuelve su UUID en `id` y el estado `pending`. Pulsa **Actualizar lista** en la biblioteca web para encontrarlo en **Pendientes**.

## Requisitos

- Node.js 22.12.0 o posterior y el npm incluido con Node.js.
- Chrome o Edge de escritorio en Windows para revisar la pantalla en el navegador.

## Comandos

| Comando | Resultado |
| --- | --- |
| `npm ci` | Instala las versiones fijadas en `package-lock.json`. Ejecútalo primero desde un clon limpio. |
| `npm test` | Ejecuta las pruebas con `node:test`. |
| `npm run dev` | Sirve la aplicación en desarrollo. |
| `npm run build` | Genera la distribución estática en `dist/`. |
| `npm run preview` | Sirve la distribución localmente después de compilarla (por omisión en `http://localhost:4173`). |
| `npm run mcp` | Arranca el servidor MCP en la terminal. Para conectarlo a un cliente, usa el comando `node` del ejemplo. |
| `npm run verify:e2e` | Sirve una compilación temporal y ejecuta V1–V4 con medios simulados y el flujo de la biblioteca con respuestas de prueba en Chrome y Edge. |

Para revisar la pantalla, abre en Chrome o Edge la dirección de `localhost` que imprime Vite. Debes ver el título «Teleprompter web», el área «Guion» y el «Visor de lectura» sin errores en la consola. Pulsa Ctrl+C en la terminal para detener el servidor.

## Verificación

Los comandos `npm ci`, `npm test`, `npm run build` y `npm run preview` permiten repetir la instalación, las pruebas y la revisión de la distribución. Los resultados de la validación en Chrome y Edge de escritorio en Windows, el entorno y el procedimiento V1–V4 están en [docs/verification.md](docs/verification.md).

`npm run verify:e2e` ejecuta V1–V4 con medios simulados de Chromium y verifica el guardado, la reapertura y los filtros con respuestas de prueba de Supabase. El script versionado vive en `scripts/verify-e2e.mjs` y siempre cierra el servidor de `vite preview` y los perfiles temporales al terminar. Requiere tener Chrome y Edge instalados. La validación con cámara y micrófono reales, incluida una toma de cinco minutos, requiere una persona y está descrita en ese documento.

## Despliegue estático por HTTPS

`npm run build` compila la aplicación con Vite y deja los archivos estáticos en `dist/` (`index.html` y la carpeta `assets/`). No hay servidor de aplicación: lo único que se publica es el contenido de `dist/`.

En desarrollo, `localhost` se considera un **origen seguro**, así que `getUserMedia` y `MediaRecorder` funcionan con `npm run dev` y `npm run preview` sin certificados. En producción la aplicación **debe** servirse por **HTTPS**: los navegadores solo conceden cámara y micrófono en orígenes seguros (`https://` o `localhost`). Si publicas `dist/` por HTTP simple, la grabación fallará aunque concedas los permisos.

### GitHub Pages (revisión en línea)

La aplicación se publica como página de proyecto en [https://moibaldenegro.github.io/web-telepromter/](https://moibaldenegro.github.io/web-telepromter/). El workflow [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) se ejecuta en cada push a `main` y también a mano con `workflow_dispatch` (**Actions → Despliegue en GitHub Pages → Run workflow**).

El workflow ejecuta `npm ci`, `npm test` y `npm run build`, y publica `dist/` con las acciones oficiales `actions/configure-pages`, `actions/upload-pages-artifact` y `actions/deploy-pages` con los permisos `pages: write` e `id-token: write`. Para que `assets/` cargue desde el subdirectorio del proyecto, `vite.config.js` fija un `base` relativo (`./`) al compilar.

Pasos reproducibles:

1. Compila desde un clon limpio:

   ```sh
   npm ci
   npm run build
   ```

2. Publica el contenido de `dist/` en un alojamiento estático que entregue HTTPS. Con GitHub Pages basta con hacer push a `main` o lanzar el workflow desde **Actions**; el `base` relativo hace que `index.html` y `assets/` funcionen bajo `/web-telepromter/`. En otros alojamientos (Netlify, Vercel, Cloudflare Pages o un servidor propio con TLS) sube `index.html` y la carpeta `assets/`; no subas `node_modules/` ni el código fuente.
3. Configuración inicial, una sola vez y a cargo de una persona con permisos de administración del repositorio: en **Settings → Pages → Source** elige **GitHub Actions**. Sin ese ajuste el job «Publicar en GitHub Pages» falla.
4. Repite el despliegue con un push a `main` o con **Run workflow** en la pestaña **Actions**.
5. Abre [https://moibaldenegro.github.io/web-telepromter/](https://moibaldenegro.github.io/web-telepromter/) en Chrome o Edge y comprueba que la página carga sin errores de consola ni 404 en `assets/`. La URL es HTTPS (origen seguro): `window.isSecureContext` es `true` y el botón Grabar solicita cámara y micrófono.

Para volver a comprobar la distribución antes de publicarla puedes usar `npm run preview`, que sirve `dist/` en `http://localhost:4173`; al ser `localhost`, ese origen también es seguro. Cierra el servidor con Ctrl+C al terminar.
