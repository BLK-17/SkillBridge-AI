import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
    plugins: [react()],

    server: {
        port: 5173,

        proxy: {
            '/api': {
                target: 'http://localhost:4000',
                changeOrigin: true
            }
        }
    },

    build: {
        chunkSizeWarningLimit: 600,
        rollupOptions: {
            output: {
                manualChunks(id) {
                    if (!id.includes('node_modules')) return undefined;
                    if (id.includes('react-router') || id.includes('/react/') || id.includes('\\react\\') || id.includes('react-dom')) {
                        return 'react-vendor';
                    }
                    if (id.includes('chart.js') || id.includes('react-chartjs-2')) {
                        return 'charts-vendor';
                    }
                    if (id.includes('@xyflow')) {
                        return 'flow-vendor';
                    }
                    if (id.includes('lucide-react') || id.includes('qrcode.react') || id.includes('marked')) {
                        return 'ui-vendor';
                    }
                    return undefined;
                }
            }
        }
    }
});
