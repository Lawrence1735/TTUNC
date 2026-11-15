/// <reference types="vitest/config" />
import { defineConfig } from 'vite'
import path from 'path'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'


function figmaAssetResolver() {
  return {
    name: 'figma-asset-resolver',
    resolveId(id) {
      if (id.startsWith('figma:asset/')) {
        const filename = id.replace('figma:asset/', '')
        return path.resolve(__dirname, 'src/assets', filename)
      }
    },
  }
}

export default defineConfig({
  plugins: [
    figmaAssetResolver(),
    // The React and Tailwind plugins are both required for Make, even if
    // Tailwind is not being actively used – do not remove them
    react(),
    tailwindcss(),
  ],
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src/app'),
    },
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes('node_modules')) return undefined

          if (id.includes('@mui') || id.includes('@emotion')) {
            return 'vendor-mui'
          }

          if (id.includes('@radix-ui')) {
            return 'vendor-radix'
          }

          if (id.includes('recharts') || id.includes('d3-')) {
            return 'vendor-charts'
          }

          if (id.includes('react-router')) {
            return 'vendor-router'
          }

          return 'vendor-core'
        },
      },
    },
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text', 'html'],
      all: false,
      include: [
        'src/api/applicationClient.ts',
        'src/api/trainingClient.ts',
        'src/app/services/authService.ts',
        'src/app/services/engagementService.ts',
        'src/app/services/documentService.ts',
        'src/app/services/notificationService.ts',
        'src/app/services/productService.ts',
        'src/app/services/scholarshipService.ts',
        'src/app/utils/completion.ts',
      ],
      exclude: [
        'src/**/*.test.ts',
        'src/assets/**',
        'dist/**',
        'backend/**',
        'node_modules/**',
      ],
      thresholds: {
        lines: 50,
        functions: 65,
        branches: 60,
        statements: 50,
      },
    },
  },
})
