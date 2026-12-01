import { randomUUID } from 'node:crypto';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { createScriptLibrary, SCRIPT_VIDEO_TYPES } from '../src/script-library.js';

function readConfig() {
  try {
    process.loadEnvFile(new URL('../.env', import.meta.url));
  } catch (error) {
    if (error.code !== 'ENOENT') throw new Error('No se pudo leer el archivo .env.');
  }

  const variables = ['VITE_SUPABASE_URL', 'VITE_SUPABASE_PUBLISHABLE_KEY', 'MCP_SUPABASE_EMAIL', 'MCP_SUPABASE_PASSWORD'];
  const missing = variables.filter((name) => !process.env[name]?.trim());
  if (missing.length) throw new Error(`Faltan variables de entorno (${missing.join(', ')}).`);

  const [url, key, email, password] = variables.map((name) => process.env[name]);
  const endpoint = URL.parse(url);
  const localHttp = endpoint?.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname);
  if (endpoint?.protocol !== 'https:' && !localHttp) {
    throw new Error('VITE_SUPABASE_URL debe ser una URL HTTPS o una URL HTTP local.');
  }
  if (!/^sb_publishable_[\w-]+$/.test(key)) {
    throw new Error('VITE_SUPABASE_PUBLISHABLE_KEY debe contener una clave pública de Supabase (sb_publishable_…).');
  }
  return { url, key, email, password };
}

function toolError(text) {
  return { isError: true, content: [{ type: 'text', text }] };
}

async function start({ url, key, email, password }) {
  const supabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const library = createScriptLibrary(supabase);
  const server = new McpServer({ name: 'web-teleprompter', version: '0.1.0' });
  let signingIn;

  async function authenticate() {
    const { data } = await supabase.auth.getSession();
    if (data.session) return;
    signingIn ??= supabase.auth.signInWithPassword({ email, password }).finally(() => {
      signingIn = undefined;
    });
    const { data: login, error } = await signingIn;
    if (error || !login.session) throw new Error('Sesión de Supabase no disponible.');
  }

  server.registerTool('insert_script', {
    title: 'Insertar guion',
    description: 'Crea un guion pendiente en la biblioteca del teleprompter de la cuenta configurada.',
    inputSchema: z.strictObject({
      title: z.string().trim().min(1).max(120).describe('Título del guion'),
      body: z.string().refine((value) => value.trim().length > 0, 'Escribe el contenido del guion.').describe('Contenido del guion'),
      format: z.enum(['markdown', 'text']).default('markdown').describe('Formato del contenido'),
      video_type: z.enum(SCRIPT_VIDEO_TYPES).optional().describe('Tipo de video: short (corto) o long (largo)'),
    }),
    outputSchema: { id: z.uuid(), status: z.literal('pending') },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
  }, async ({ title, body, format, video_type }) => {
    try {
      await authenticate();
    } catch {
      return toolError('No se pudo iniciar sesión en Supabase. Revisa MCP_SUPABASE_EMAIL y MCP_SUPABASE_PASSWORD.');
    }

    try {
      const script = await library.insert({ id: randomUUID(), title, body, format, video_type });
      return {
        structuredContent: script,
        content: [{ type: 'text', text: JSON.stringify(script) }],
      };
    } catch {
      return toolError('No se pudo insertar el guion en Supabase.');
    }
  });

  await server.connect(new StdioServerTransport());
}

let config;
try {
  config = readConfig();
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}

if (config) {
  try {
    await start(config);
  } catch {
    console.error('No se pudo iniciar el servidor MCP.');
    process.exitCode = 1;
  }
}
