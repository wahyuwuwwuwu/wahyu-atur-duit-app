/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      manifest: {
        name: 'Wahyu Atur Duit',
        short_name: 'Atur Duit',
        description: 'Personal Finance PWA untuk pencatatan harian & target finansial',
        theme_color: '#2563EB',
        background_color: '#F8FAFC',
        display: 'standalone',
        lang: 'id',
      },
    }),
  ],
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
  },
});
