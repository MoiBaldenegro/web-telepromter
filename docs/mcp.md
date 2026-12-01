# Instalar y conectar el MCP del teleprompter

La herramienta `insert_script` guarda un guion pendiente en la biblioteca de la cuenta de Supabase configurada. El cliente MCP inicia el servidor como un proceso local y se comunica con él por entrada y salida estándar (`stdio`). Puedes comprobar el guion en la versión web local o publicada si ambas usan el mismo proyecto y la misma cuenta de Supabase.

## 1. Instala las dependencias

Instala Node.js 22.12.0 o posterior en el equipo donde se ejecuta tu cliente MCP. Si ya tienes una copia local del repositorio, abre su carpeta y ejecuta `npm ci`. Para empezar desde cero con Git, ejecuta estos comandos.

```powershell
git clone https://github.com/MoiBaldenegro/web-telepromter.git
cd web-telepromter
npm ci
```

Si PowerShell bloquea `npm.ps1`, usa `npm.cmd ci` desde esa misma carpeta.

## 2. Configura el acceso a la biblioteca

Aplica la migración de la biblioteca en tu proyecto Supabase y confirma que puedes entrar en **Guiones guardados** con correo y contraseña. [Configuración de la biblioteca](../README.md#biblioteca-de-guiones)

Crea o edita el archivo `.env` en la raíz del repositorio y completa las cuatro variables con tus valores. Si ya usas la biblioteca en local, conserva las dos variables `VITE_SUPABASE_*` existentes.

```dotenv
VITE_SUPABASE_URL=
VITE_SUPABASE_PUBLISHABLE_KEY=
MCP_SUPABASE_EMAIL=
MCP_SUPABASE_PASSWORD=
```

Usa la URL HTTPS del proyecto y su clave pública `sb_publishable_…`. Las variables `MCP_SUPABASE_*` corresponden a la misma cuenta de Supabase Auth que usas en la web. Guarda las credenciales en `.env`, que está ignorado por Git. El servidor también acepta las cuatro variables desde el entorno del proceso y da prioridad a los valores del entorno.

## 3. Añade el servidor a tu cliente MCP

Selecciona el transporte `stdio`, usa `node` como comando y pasa la ruta absoluta a `scripts/mcp-server.mjs` como un solo argumento. Para obtener esa ruta, ejecuta `Resolve-Path scripts/mcp-server.mjs` desde la raíz en PowerShell. El servidor lee el `.env` de la raíz aunque el cliente lo inicie desde otro directorio. Si el cliente no encuentra `node`, ejecuta `Get-Command node` y usa la ruta completa a `node.exe` como comando.

Si tu cliente usa un archivo JSON con `mcpServers`, añade esta entrada y reemplaza la ruta de ejemplo por la de tu copia local. En Windows puedes usar `/` en la ruta, como en este ejemplo.

```json
{
  "mcpServers": {
    "web-teleprompter": {
      "command": "node",
      "args": ["C:/proyectos/web-telepromter/scripts/mcp-server.mjs"]
    }
  }
}
```

En VS Code con una sesión de Copilot, abre la paleta de comandos y ejecuta **MCP: Add Server**. Elige **Command (stdio)**, escribe `node "C:/proyectos/web-telepromter/scripts/mcp-server.mjs"` con tu ruta y registra el servidor como `web-teleprompter`. Selecciona **Global → Copilot Global** para guardarlo en tu configuración de usuario. [Añadir servidores MCP en VS Code](https://code.visualstudio.com/docs/agent-customization/mcp-servers)

Recarga la configuración en el cliente o vuelve a abrirlo. En su lista de herramientas, comprueba que el servidor `web-teleprompter` ofrece `insert_script`. Si el cliente solicita autorización para ejecutar el servidor local, revisa la ruta y apruébala para conectarlo.

## 4. Envía un guion de prueba

Llama a `insert_script` con estos argumentos. Si usas un chat, pídele que llame a la herramienta con los valores del ejemplo y confirma la ejecución si lo solicita.

```json
{
  "title": "Prueba de conexión MCP",
  "body": "# Inicio\n\nBienvenida al canal."
}
```

`title` admite hasta 120 caracteres y `body` debe contener texto. El campo opcional `format` admite `markdown` (valor predeterminado) o `text`. El campo opcional `video_type` admite `short` (corto) o `long` (largo). Si se omite, el guion se muestra como **Sin clasificar**. La respuesta incluye un UUID en `id` y `"status": "pending"`. En la web, inicia sesión en **Guiones guardados**, pulsa **Actualizar lista**, elige **Pendientes** y abre **Prueba de conexión MCP**. Cada llamada exitosa crea un guion nuevo.

## Si la conexión falla

| Síntoma | Qué revisar |
| --- | --- |
| El cliente no inicia el servidor o informa que no encuentra el módulo. | Revisa la ruta absoluta, ejecuta `npm ci` en la raíz y comprueba la versión de Node con `node --version`. Usa la ruta completa a `node.exe` si el cliente no lo encuentra. |
| El registro del servidor indica que faltan variables. | Comprueba los nombres de las cuatro variables en `.env` y reinicia el servidor desde el cliente. |
| La herramienta aparece, pero informa que no pudo iniciar sesión en Supabase. | Revisa `MCP_SUPABASE_EMAIL` y `MCP_SUPABASE_PASSWORD` y confirma que la cuenta puede entrar en la web. El servidor valida las credenciales al llamar a la herramienta. |
| La herramienta informa que no pudo insertar el guion. | Comprueba que la migración de la biblioteca se aplicó en el proyecto señalado por `VITE_SUPABASE_URL`. |
| La herramienta devuelve `pending`, pero el guion no aparece. | Actualiza la lista y comprueba que la web usa el mismo proyecto de Supabase y la misma cuenta. |

Para ver los errores de arranque directamente, ejecuta `npm run mcp` desde la raíz (`npm.cmd run mcp` si PowerShell bloquea `npm.ps1`). Si arranca correctamente, el proceso espera mensajes MCP en la terminal. Detenlo con Ctrl+C y deja que el cliente inicie su propia conexión.
