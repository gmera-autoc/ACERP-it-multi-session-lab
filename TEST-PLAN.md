# Plan de pruebas

| Nivel | Herramienta | Alcance | Ubicación | Cómo ejecutar |
|---|---|---|---|---|
| Unitarias | Vitest | Política de URLs, saneamiento, CSV, concurrencia, dispositivos, modalidades y niveles | `tests/unit/` | `npm run test:unit` |
| Integración | Vitest + Chromium real + WebSocket | Acceso, aislamiento, entrada, carga de archivos, refrescos, transmisión, SSRF, errores, recuperación, evidencias | `tests/integration/` | `npm run test:integration` |
| Extremo a extremo | Vitest + navegador operador Playwright | Consola completa con 15 sesiones, como la usaría el Director | `tests/e2e/` | `npm run build && npm run test:e2e` |
| Rendimiento / escalado | `scripts/bench.ts` | 2→4→8→12→15 y topologías 1×15, 3×5, 5×3, 15×1 | `docs/05-testing/evidence/` | `npm run bench -- salida.json` |
| Viabilidad | `scripts/poc-two-sessions.ts` | PoC MSL-T00 | `docs/05-testing/evidence/poc/` | `npm run poc` |

Principios: las pruebas usan solo el destino sintético local (ADR-007); nunca producción ni ACERP. La entrada se
envía por el mismo protocolo que la consola; los ganchos de prueba (`MSL_TEST_HOOKS=1`) solo leen el DOM o provocan
fallos y están desactivados por defecto. Las pruebas que lanzan navegadores corren en serie para no saturar 4 vCPU.

Matriz CA → prueba: `docs/02-requirements/criterios-aceptacion.md`. Resultados: `docs/05-testing/informe-pruebas.md`.
