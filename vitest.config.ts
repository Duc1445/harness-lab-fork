import { defineConfig } from 'vitest/config'

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    coverage: {
      provider: 'v8',
      all: false, // tránh v8 trên Windows đếm trùng file (e:/ vs E:/) thành 0%
      include: ['src/**'],
      exclude: ['src/server.ts'],
      thresholds: {
        lines: 90,
        functions: 90,
        branches: 80,
        statements: 90,
      },
    },
  },
})
