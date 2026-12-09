import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    host: true, // reachable from a phone on the same Wi-Fi
    port: 5173,
    // Lets a tunnel (ngrok) show the local app on another phone, e.g. to try a pre-order link
    allowedHosts: ['.ngrok-free.app', '.ngrok.app', '.ngrok.io'],
    proxy: {
      '/api': process.env.API_URL ?? 'http://localhost:5000',
    },
  },
});
