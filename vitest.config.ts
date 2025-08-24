import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
    coverage: {
      include: ['src/**/*.ts'],
      exclude: ['src/**/*.test.ts', 'src/**/*.integration.test.ts', 'src/index.ts']
    },
    // Separate timeouts for integration tests
    testTimeout: process.env.NODE_ENV === 'integration' ? 30000 : 10000,
    hookTimeout: process.env.NODE_ENV === 'integration' ? 30000 : 10000
  },
  esbuild: {
    target: 'node14'
  },
  resolve: {
    alias: {
      '@': '/src'
    }
  }
})
