import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: {
    testTimeout: 60_000,
    hookTimeout: 60_000,
    fileParallelism: false, // las pruebas de integración/E2E levantan navegadores: evitar saturar el entorno
    reporters: ['default'],
  },
});
