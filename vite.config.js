import { defineConfig } from 'vite';
import basicSsl from '@vitejs/plugin-basic-ssl';

export default defineConfig({
  // Web MIDI and device sensors need a secure context. A self-signed cert lets
  // a phone reach the dev server over the LAN; browsers show a one-time warning.
  plugins: [basicSsl()],
  resolve: {
    // All Strudel packages must resolve to one @strudel/core instance.
    dedupe: ['@strudel/core', '@strudel/webaudio', '@strudel/transpiler', '@strudel/mini'],
  },
  optimizeDeps: {
    include: ['@strudel/core', '@strudel/webaudio', '@strudel/midi'],
  },
  build: {
    rollupOptions: {
      input: {
        controller: 'index.html',
        strudel: 'strudel.html',
      },
    },
  },
});
