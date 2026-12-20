# ADR-001 — Stack: Node.js + TypeScript, React + Vite, Playwright

Estado: aceptada (19/12/2026).
Contexto: el entorno trae Node 22 y Chromium compatible con Playwright 1.63; se pidió evitar sobreingeniería.
Decisión: un solo paquete npm; servidor `http` nativo + `ws` (sin framework web); consola React 19 + Vite;
estado global con `useSyncExternalStore` (sin librería de estado); iconos `lucide-react`.
Consecuencias: 4 dependencias de ejecución (playwright, ws, react, react-dom). El servidor corre con `tsx`, sin
paso de compilación propio; `tsc --noEmit` valida tipos de todo el repositorio.
