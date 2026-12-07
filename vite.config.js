import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
export default defineConfig({ plugins: [react()], build: { rollupOptions: { output: { manualChunks: { editor: ['@tiptap/react','@tiptap/starter-kit','@tiptap/extension-image','@tiptap/extension-placeholder'] } } } } });
