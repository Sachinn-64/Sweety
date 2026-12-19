import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';

const root = fileURLToPath(new URL('.', import.meta.url));
const envDir = fileURLToPath(new URL('..', import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, envDir, '');
  return {
    root,
    envDir,
    plugins: [react()],
    server: {
      proxy: { '/api': `http://127.0.0.1:${process.env.PORT ?? env.PORT ?? 3000}` },
    },
  };
});
