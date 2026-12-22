import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    proxy: {
      // Keep the browser's Host header, which the backend compares with Origin
      '/api': { target: 'http://127.0.0.1:3005', changeOrigin: false },
    },
  },
  test: {
    globals: true,
    environment: 'node',
  },
});
