# ADR-004 — Topología: 5 contextos por proceso de Chromium

Estado: aceptada por evidencia (`docs/05-testing/evidence/bench-20261220.json`). Entorno: 4 vCPU, 16 GB.
Con 15 sesiones autenticadas, transmitiendo en modo general y recibiendo teclado:

| Topología | Navegadores | RAM lab | CPU activa | Entrada→fotograma p50/p95 | Inicio | Sesiones perdidas si cae un navegador |
|---|---|---|---|---|---|---|
| 1×15 | 1 | 2 291 MB | 34 % | 82 / 120 ms | 0,49 s | 15 |
| **3×5** | 3 | 2 931 MB | 32 % | **51 / 67 ms** | 0,59 s | **5** |
| 5×3 | 5 | 3 555 MB | 34 % | 50 / 71 ms | 0,61 s | 3 |
| 15×1 | 15 | 6 675 MB | 36 % | 58 / 71 ms | 0,97 s | 1 |

(CPU en % de un núcleo para el árbol de procesos; RAM = RSS sumado, incluye el proceso de medición y el destino sintético.)

Decisión: `MSL_CONTEXTS_PER_BROWSER=5`. Frente a 1×15 reduce 38 % la latencia mediana y el radio de impacto de 15 a 5
por +640 MB. 5×3 y 15×1 consumen más memoria sin mejorar la latencia. Configurable por variable de entorno.
Ancho de banda en todas: ≈ 415 KB/s. Riesgo: las cifras dependen de la aplicación; repetir con ACERP TEST.
