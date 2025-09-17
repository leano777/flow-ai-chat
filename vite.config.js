import { defineConfig } from 'vite'

export default defineConfig({
  // Explicitly disable all React-related features
  plugins: [],

  // Disable auto-detection
  esbuild: {
    jsx: undefined,
    jsxFactory: undefined,
    jsxFragment: undefined
  },

  // Configure the server
  server: {
    port: 5173,
    open: false,
    host: true,
    hmr: {
      overlay: false
    }
  },

  // Build configuration
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    sourcemap: true,
    target: 'es2020',
    rollupOptions: {
      input: './index.html'
    }
  },

  // Ensure proper MIME types and disable problematic optimizations
  optimizeDeps: {
    include: [],
    exclude: ['@react-refresh']
  },

  // Disable React-related defines
  define: {
    global: 'globalThis',
    'process.env.NODE_ENV': '"production"'
  }
})