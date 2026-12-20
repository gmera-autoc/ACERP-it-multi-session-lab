# Informe de pruebas — 19/12/2026 (America/Santo_Domingo)

Ejecución completa más reciente (v0.3.0): `docs/05-testing/evidence/test-run-v0.3.0.txt`. Anteriores: `test-run-20261220.txt` (v0.1, fecha UTC), `test-run-v0.2.0.txt`.

| Suite | Archivos | Pruebas | Resultado | Duración |
|---|---|---|---|---|
| Typecheck (`tsc --noEmit`) | todo el repositorio | — | sin errores | — |
| Unitarias | 4 | 20 | 20 aprobadas | < 1 s |
| Integración | 4 | 25 | 25 aprobadas | ≈ 13 s |
| E2E (15 sesiones, consola) | 1 | 13 | 13 aprobadas | ≈ 11 s |
| **Total** | **8** | **58** | **58 aprobadas, 0 fallidas** | ≈ 27 s con compilación |

v0.2.0 agrega `tests/integration/exposure.test.ts` (3): rechazo de red sin TLS, HTTPS/WSS y cookie `Secure`.
v0.3.0 agrega `tests/integration/scenarioB.test.ts` (3): filtro `MSL_ALLOWED_CLIENTS` (403 por HTTP y WebSocket rechazado aun con cookie válida), certificado de `tls:create` (IP, nombre, CA:FALSE, clave 600, sin sobrescribir) y HTTPS con ese certificado.

## Defectos encontrados y corregidos durante las pruebas

| # | Defecto | Detectado por | Corrección |
|---|---|---|---|
| DEF-01 | El manejador de ventanas emergentes cerraba la página propia de la sesión | Prueba visual de humo | Solo se adoptan páginas con `opener` |
| DEF-02 | Miniaturas vacías en páginas estáticas (`everyNthFrame`) | Prueba visual | Limitación temporal con último fotograma garantizado |
| DEF-03 | Selector duplicado en modo cuatro mostraba la misma sesión dos veces | Unitaria | Deduplicación en `stageIds` |
| DEF-04 | Falso aviso de formulario modificado con `<select>` sin opción por defecto | Integración | Detección según `defaultSelected` / índice 0 |
| DEF-05 | Recuperación colgada tras el fallo: el gancho usaba `Page.crash`, que termina todo el navegador | Integración | Gancho realista `chrome://kill`; cierre con tiempo límite |
| DEF-06 | Prueba de desplazamiento móvil medía `scrollX` en lugar del viewport visual | Integración | Medición con `visualViewport` |
| DEF-08 | `server/src/evidence/evidenceStore.ts` excluido del commit por la regla `evidence/` de `.gitignore` | Compilación desde clon limpio antes del push | Regla anclada (`/evidence/`) y archivo agregado |
| DEF-07 | Redirecciones no interceptadas por `route()` (riesgo SSRF) | Prueba dirigida T00 | Guardia CDP `Fetch` (ADR-005) |

## Rendimiento medido (CA-13)

Escalado con un navegador (para aislar el efecto de la cantidad):

| Sesiones | RAM lab inactiva | RAM transmitiendo | CPU activa | Entrada→fotograma p50/p95 | Conexión de todas |
|---|---|---|---|---|---|
| 2 | 770 MB | 759 MB | 9 % | 33 / 45 ms | 0,21 s |
| 4 | 948 MB | 1 000 MB | 13 % | 34 / 48 ms | 0,23 s |
| 8 | 1 376 MB | 1 464 MB | 21 % | 58 / 73 ms | 0,36 s |
| 12 | 1 810 MB | 1 934 MB | 28 % | 68 / 91 ms | 0,41 s |
| 15 | 2 136 MB | 2 291 MB | 34 % | 82 / 120 ms | 0,49 s |

Topología elegida 3×5 con 15 sesiones: 2,9 GB, 32 % de un núcleo, p50 51 ms, p95 67 ms (ADR-004). Memoria disponible del
entorno durante la E2E: ≈ 14,6 GB de 16 GB. Cada nivel se validó antes del siguiente (autenticación de todas y
aislamiento de localStorage en cada escalón).

Notas de método: CPU en % de un núcleo para el árbol de procesos del laboratorio; latencia = tiempo entre enviar una
tecla y recibir el siguiente fotograma de esa sesión en la conexión local (no incluye la red hasta el Director).
La aplicación de destino es sintética y ligera; ACERP real consumirá más.
