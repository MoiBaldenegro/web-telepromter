import { defineConfig, loadEnv } from 'vite';

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd());
  const url = env.VITE_SUPABASE_URL;
  const key = env.VITE_SUPABASE_PUBLISHABLE_KEY;
  if (key && !/^sb_publishable_[\w-]+$/.test(key)) {
    throw new Error('VITE_SUPABASE_PUBLISHABLE_KEY debe contener una clave publicable de Supabase.');
  }
  if (url && !/^https:\/\/[\w.-]+\/?$/.test(url)) {
    throw new Error('VITE_SUPABASE_URL debe contener la URL HTTPS del proyecto Supabase.');
  }
  return {
    base: command === 'build' ? './' : '/',
    define: { __SCRIPT_LIBRARY_CONFIG__: JSON.stringify(url && key ? { url, key } : null) },
  };
});
