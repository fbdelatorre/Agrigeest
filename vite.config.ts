import { defineConfig,loadEnv } from 'vite';
import {validateClientBuildEnvironment} from './src/features/licensing/clientConfiguration';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig(({ mode }) => {
 validateClientBuildEnvironment(loadEnv(mode,process.cwd(),'VITE_'));
 return ({
  plugins: [
    react(),
    mode !== 'native' && VitePWA({
      filename: 'service-worker.js',
      strategies: 'injectManifest',
      srcDir: 'src',
      registerType: 'autoUpdate',
      injectRegister: false,
      includeAssets: ['icons/icon-180.png'],
      manifest: {
        id: '/',
        name: 'AgriGest - Gestão Agrícola',
        short_name: 'AgriGest',
        description: 'Aplicativo de gestão agrícola para controle de áreas, operações e estoque',
        lang: 'pt-BR',
        theme_color: '#2D5E40',
        background_color: '#f0f9f1',
        display: 'standalone',
        scope: '/',
        start_url: '/',
        icons: [
          { src: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: '/icons/icon-512.png', sizes: '512x512', type: 'image/png' }
        ]
      },
      injectManifest: {
        globPatterns: ['**/*.{js,css,html,woff2}'],
        globIgnores: ['**/sw.js'],
        maximumFileSizeToCacheInBytes: 5 * 1024 * 1024,
      }
    })
  ],
  optimizeDeps: {
    exclude: ['lucide-react'],
    include: ['maplibre-gl'],
  },
});});
