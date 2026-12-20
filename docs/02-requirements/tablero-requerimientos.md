# Tablero de seguimiento de requerimientos

Estados: **Demostrado** (implementado + prueba automatizada aprobada) · **Implementado** (código y verificación
manual/visual, sin prueba automatizada específica) · **Parcial** · **Pendiente** · **Bloqueado**.
Responsable de todas las filas en esta fase: agente Claude Code (desarrollo) / Director (aprobación).
Tiempo estimado: estimación inicial por requerimiento; tiempo real: la sesión completa duró ≈ 45 min de reloj
para todo el conjunto, sin registro fiable por fila (se indica "—").

| Código | Descripción | Prioridad | Dependencias | Estado | Evidencia | Est. | Real | Criterio |
|---|---|---|---|---|---|---|---|---|
| MSL-01 | Configuración del espacio de trabajo | Alta | — | Implementado | Modal Configuración; `updateWorkspace` validado (URL, ambiente no productivo) | 2 h | — | CA-14 |
| MSL-02 | Motor de 1–15 sesiones aisladas | Crítica | MSL-20 | Demostrado | bench 2/4/8/12/15; integración CA-01 | 6 h | — | CA-01, CA-02 |
| MSL-03 | Perfiles de dispositivos (emulación) | Alta | MSL-02 | Demostrado | `tests/unit/devices.test.ts`; E2E con escritorio, laptop, tablet, iPad, iPhone y Android | 2 h | — | — |
| MSL-04 | URL general y por sesión, solo autorizadas | Crítica | Seguridad | Demostrado | `urlPolicy.test.ts`; integración SSRF | 2 h | — | CA-12 |
| MSL-05 | Autenticación manual independiente | Crítica | MSL-02, MSL-06 | Demostrado | Integración (ratón y toque) y E2E | 2 h | — | CA-01 |
| MSL-06 | Interacción real (ratón, teclado, rueda, toque, archivos) | Crítica | MSL-18 | Demostrado | Integración CA-08, desplazamiento, carga de archivo | 4 h | — | CA-08 |
| MSL-07 | Controles por sesión | Alta | MSL-02 | Demostrado (atrás/adelante/URL/refrescar/reconectar/recuperar/reiniciar/capturar/girar/ampliar) · Implementado (detener carga, desconectar, zoom visual) | Integración + E2E | 3 h | — | CA-05 |
| MSL-08 | Modo individual con miniaturas | Crítica | MSL-19 | Demostrado | E2E, `screens/01` | 2 h | — | CA-05 |
| MSL-09 | Modo cuatro pantallas, arrastrar y reemplazar | Crítica | MSL-08 | Demostrado | E2E, `screens/02` | 3 h | — | CA-06 |
| MSL-10 | Modo general 15 pantallas (adaptable / 5×3 / 3×5) | Crítica | MSL-19 | Demostrado | E2E, `screens/03` | 2 h | — | CA-07 |
| MSL-11 | Pantalla completa con Escape | Crítica | MSL-08 | Demostrado | E2E, `screens/04` | 1 h | — | CA-05 |
| MSL-12 | Distribuciones 2/6/8 | Media | MSL-09 | Demostrado (6) · Implementado (2, 8) | E2E | 1 h | — | — |
| MSL-13 | Persistencia visual | Media | — | Demostrado | E2E (recarga de la consola conserva modo y orden) | 1 h | — | CA-09 |
| MSL-14 | Refresco independiente con advertencia | Crítica | MSL-02 | Demostrado | Integración + E2E, `screens/05` | 2 h | — | CA-03 |
| MSL-15 | Refresco general con confirmación y concurrencia | Alta | MSL-14 | Demostrado | E2E (confirmación) + unit `mapLimit` | 1 h | — | — |
| MSL-16 | Refresco selectivo | Alta | MSL-14 | Demostrado | Integración | 1 h | — | — |
| MSL-17 | Refresco automático por sesión (apagado por defecto) | Media | MSL-14 | Demostrado | Integración (5 s) | 1 h | — | — |
| MSL-18 | Transmisión visual | Crítica | ADR-002 | Demostrado | Screencast CDP; latencia medida | 4 h | — | — |
| MSL-19 | Niveles de calidad y suspensión de ocultas | Alta | MSL-18 | Demostrado | `viewTiers.test.ts`; integración (oculta sin fotogramas ni recarga) | 2 h | — | — |
| MSL-20 | Topología de Chromium medida | Alta | — | Demostrado | ADR-004 + bench | 2 h | — | CA-13 |
| MSL-21 | Estados de conexión (9) | Alta | MSL-02 | Implementado (9 estados) · Demostrado (conectada, cargando, activa, error, reconectando) | Integración | 1 h | — | CA-12 |
| MSL-22 | Recuperación individual | Crítica | MSL-21 | Demostrado | Integración (renderizador y navegador) | 2 h | — | CA-10 |
| MSL-23 | Dashboard técnico (métricas medidas) | Media | — | Implementado | Barra inferior; métricas de `/proc` | 2 h | — | CA-13 |
| MSL-24 | Capturas (una, selección, todas) | Alta | — | Demostrado | Integración + E2E | 1 h | — | CA-11 |
| MSL-25 | Registro de eventos sin datos sensibles | Alta | — | Demostrado | Integración (no contiene token ni clave) | 1 h | — | CA-11 |
| MSL-26 | Exportación JSON/CSV/capturas/reporte QA | Media | MSL-24 | Demostrado | Integración | 1 h | — | CA-11 |
| UX | Interfaz profesional en español, preparada para i18n | Alta | — | Implementado | `web/src/i18n.ts`; capturas | 4 h | — | — |
| SEC | Controles de seguridad (§14) | Crítica | — | Demostrado (acceso, origen, SSRF, redirecciones, CSV, rutas) | `SECURITY.md` | 3 h | — | — |
| ACCESO | Consola accesible para el Director | Crítica | Equipo de pruebas (D-01) | Implementado (TLS, `tls:create`, `MSL_ALLOWED_CLIENTS`, `.env`, doctor) · escenario B · instalación pendiente | `exposure.test.ts`, `scenarioB.test.ts`, guía de instalación | 2 h | — | CA-15 |
| VAL-ACERP | Validación contra ACERP TEST | Alta | URL + red permitida | Pendiente | — | 2 h | — | CA-01…13 |
