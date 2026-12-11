import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  base: '/',
  server: {
    port: 5173,
    proxy: {
      '/api': 'http://127.0.0.1:3000',
      '/static': 'http://127.0.0.1:3000',
      '/ai': 'http://127.0.0.1:3000',
      '/p': 'http://127.0.0.1:3000'
    }
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules')) {
            if (id.includes('framer-motion')) return 'vendor-motion';
            if (id.includes('@phosphor-icons') || id.includes('lucide-react')) return 'vendor-icons';
            if (id.includes('react')) return 'vendor-react';
          }
          if (id.includes('/pages/GovernancePages') || id.includes('/pages/ProvenanceAndAdminPages') || id.includes('/pages/CurriculumPages') || id.includes('/pages/GuidePages')) {
            return 'studio-secondary';
          }
          if (id.includes('/pages/WorldAndTimelinePages') || id.includes('/pages/SagaEnginePage') || id.includes('/pages/RulesPage')) {
            return 'studio-index';
          }
          return undefined;
        }
      }
    }
  }
});
