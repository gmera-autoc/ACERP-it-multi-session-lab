# Resultados de criterios de aceptación

Corte: 19/12/2026 (America/Santo_Domingo). Rama `main` del repositorio independiente (SHA en `HANDOFF.md`).
Todas las pruebas se ejecutaron en el contenedor de Claude Code Cloud contra el **destino sintético local**
(`target-app/`), no contra ACERP TEST: su URL no fue entregada y su host no está permitido por la red del entorno.

| CA | Descripción | Estado | Evidencia verificable |
|---|---|---|---|
| CA-01 | Dos sesiones con usuarios diferentes sin compartir autenticación | **Aprobado** | `tests/integration/engine.test.ts` (entrada real ratón/teclado), `tests/e2e/console.test.ts` (desde la consola), `evidence/poc/` |
| CA-02 | Escalar progresivamente hasta 15 sesiones activas | **Aprobado** | `evidence/bench-20261220.json`: 2→4→8→12→15, todas autenticadas con 15 usuarios |
| CA-03 | Refrescar la 03 sin afectar las otras 14 | **Aprobado** | E2E con 15 sesiones (botón del mosaico S03) + integración |
| CA-04 | Cambiar entre los cuatro modos sin cerrar navegadores | **Aprobado** | E2E: identificadores de carga idénticos y 3 navegadores/15 contextos antes y después |
| CA-05 | Seleccionar cualquier sesión y verla individualmente | **Aprobado** | E2E (miniatura → principal; ampliar S07 a pantalla completa) |
| CA-06 | Elegir cuatro sesiones concretas y verlas a la vez | **Aprobado** | E2E (arrastrar S09 y S12) · `screens/02-cuatro-pantallas.png` |
| CA-07 | Ver las 15 sesiones en modo general | **Aprobado** | E2E (15 imágenes vivas) · `screens/03-general-15.png` |
| CA-08 | Interactuar con una sesión sin enviar eventos a otras | **Aprobado** | Integración (contadores de clic/doble clic/tecla/rueda) + E2E (teclado del operador) |
| CA-09 | Mantener formularios al cambiar de modalidad | **Aprobado** | E2E: borrador de S01 intacto tras 5 cambios de modalidad y recarga de la consola |
| CA-10 | Recuperar una sesión fallida sin reiniciar las demás | **Aprobado** | Integración: crash de renderizador → recuperación en el mismo contexto (autenticación conservada); pérdida de navegador → contexto nuevo |
| CA-11 | Evidencias identificadas por sesión | **Aprobado** | Integración + E2E (15 capturas `E2E-001`), exportación JSON/CSV/HTML sin parámetros sensibles |
| CA-12 | Detectar y mostrar errores reales de conexión | **Aprobado** | Integración: `ERR_CONNECTION_REFUSED` real y `ERR_BLOCKED_BY_CLIENT` por política |
| CA-13 | Medir consumo real con 15 sesiones | **Aprobado** | `evidence/bench-20261220.json` y tabla en `docs/05-testing/informe-pruebas.md` |
| CA-14 | Ejecutar sin usar la PC del cliente | **Aprobado** | Todo se ejecutó en el contenedor en la nube |
| CA-15 | Acceso a la consola desde el navegador del Director con mecanismos autorizados | **No ejecutado** | En Claude Cloud: bloqueado (viabilidad §8/§15). D-01 decidida: equipo de pruebas propio; escenario B (desde otro equipo). HTTPS/WSS, cookie Secure, certificado de `tls:create` y filtro `MSL_ALLOWED_CLIENTS` probados (`exposure.test.ts`, `scenarioB.test.ts`). Falta instalar y comprobar en ese equipo |
| CA-16 | No requerir modificaciones en ACERP | **Aprobado** | El repositorio ACERP quedó sin cambios (`git status` limpio); el laboratorio es independiente |
| CA-17 | No publicar en Cloudflare | **Aprobado** | No se usó ninguna herramienta ni cuenta de Cloudflare |
| CA-18 | No generar costos externos no autorizados | **Aprobado** | Solo paquetes de código abierto de npm; sin servicios contratados |

**Resumen:** 17 aprobados, 1 no ejecutado (CA-15, pendiente de instalación en el equipo de pruebas), 0 fallidos, 0 parciales.

Validación adicional **no ejecutada**: VAL-ACERP (repetir CA-01…CA-13 contra ACERP TEST). Requiere la URL de
TEST, que su host sea alcanzable públicamente y que el Director lo agregue a la red permitida del entorno.
