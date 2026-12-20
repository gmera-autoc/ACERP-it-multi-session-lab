# Traspaso — Resumen ejecutivo (fases MSL-T00 a MSL-T07)

Fecha: 19/12/2026, America/Santo_Domingo. Destinatario: evaluación por ChatGPT y decisión del Director.

1. **Encargo ejecutado.** TERAB-IT Multi-Session Lab: viabilidad en Claude Code Cloud (MSL-T00) y, al resultar viable
   para construir y probar, documentación, motor, consola, integración, escalado, QA y paquete de entrega (T01–T07).
2. **Objetivo.** Consola web para operar hasta 15 sesiones de navegador reales e independientes, con emulación de
   dispositivos, sin usar la PC del cliente ni tocar ACERP.
3. **Resultado.** MVP funcional y probado dentro del contenedor: 52/52 pruebas, 17/18 criterios aprobados.
   **Bloqueado:** el Director no puede abrir la consola desde su navegador (CA-15): el entorno no expone puertos.
4. **Actividades ejecutadas.** Sondeo del entorno (15 puntos); PoC de dos sesiones; 3 experimentos dirigidos
   (redirecciones, fallo de renderizador, desplazamiento móvil); implementación servidor/consola; pruebas unitarias,
   de integración y E2E con 15 sesiones; bench de escalado 2→15 y de 4 topologías; documentación `docs/01–09`.
5. **Hallazgos técnicos.** (a) `route()` de Playwright no ve redirecciones → guardia CDP `Fetch`. (b) CDP `Page.crash`
   termina todo el navegador; un fallo realista de renderizador queda aislado en su contexto y se recupera conservando
   cookies. (c) En emulación móvil la rueda desplaza el viewport visual. (d) Red de salida con lista blanca: ACERP TEST
   y aplicaciones externas no son alcanzables sin que el Director permita su host. (e) 7 defectos encontrados y corregidos
   (`docs/05-testing/informe-pruebas.md`).
6. **Decisiones arquitectónicas.** ADR-001 stack mínimo (Node/TS, React/Vite, Playwright, `ws`); ADR-002 screencast CDP;
   ADR-003 estado visual desacoplado; ADR-004 5 contextos por navegador (medido); ADR-005 guardia `Fetch`; ADR-006 JSON
   sin base de datos; ADR-007 destino sintético local; ADR-008 token + cookie HttpOnly, escucha local.
7. **Archivos.** Repositorio independiente [gmera-autoc/ACERP-it-multi-session-lab](https://github.com/gmera-autoc/ACERP-it-multi-session-lab) (público): `server/src`, `shared`, `web/src`,
   `target-app`, `tests`, `scripts`, `fixtures/uploads`, `docs/01–09` y los documentos raíz exigidos.
   ACERP: sin cambios.
8. **Rama y SHA.** `main`. El SHA vigente es el último commit de `main` en GitHub (ver CHANGELOG). Historia: implementación
   `d70ab96`, traspaso `2f72104`, publicación (archivo faltante + documentación) en el commit siguiente.
9. **Evidencias verificables.** `docs/05-testing/evidence/`: `poc/poc-result.json` y capturas; `bench-20261220.json`;
   `test-run-20261220.txt`; `screens/01…06.png` (consola real con 15 sesiones contra el destino sintético).
10. **Pruebas ejecutadas.** Typecheck sin errores; unitarias 20/20; integración 19/19; E2E 13/13 (≈ 27 s en total).
    Repetidas 52/52 desde un clon limpio del repositorio publicado (`npm ci`), antes del push.
11. **Criterios de aceptación.** Aprobados: CA-01…CA-14, CA-16, CA-17, CA-18. No ejecutado: CA-15 (bloqueado en Claude Cloud;
    pendiente de instalación en el equipo de pruebas). Fallidos/parciales: ninguno.
    Todos validados contra el destino sintético; VAL-ACERP no ejecutada.
12. **CPU y memoria (15 sesiones, 3×5).** 2,9 GB RSS; 32 % de un núcleo con actividad (4 vCPU disponibles); latencia
    entrada→fotograma p50 51 ms / p95 67 ms; ≈ 415 KB/s de transmisión en modo general; conexión de las 15 en 0,6 s.
13. **Riesgos.** R-01 acceso bloqueado (ocurrido); R-02 ACERP TEST inalcanzable; R-03 ACERP real más pesado; R-04 pérdida
    de datos al cerrar la sesión; R-05 confundir emulación con dispositivos reales (`docs/09-governance/riesgos.md`).
14. **Incidentes.** Ninguno de seguridad. Técnicos: los 7 defectos citados, todos corregidos y cubiertos por pruebas.
    El sondeo de red tocó 4 hosts no permitidos (rechazados por el proxy); no se solicitó ampliar la red.
15. **Limitaciones.** Sin acceso del Director en Claude Cloud; sin validación con ACERP; emulación Chromium (no
    Android/iOS/Safari reales, sin cámara/sensores); una pestaña por sesión; persistencia temporal; TLS autofirmado (sin CA interna); sin roles en la consola.
16. **Dependencias.** Node ≥ 20; Playwright 1.63 con Chromium compatible; npm (`ws`, React, Vite, Vitest, lucide-react).
    Sin servicios externos.
17. **Decisiones del Director.** D-01 decidida: equipo de pruebas propio, con acceso del Director desde otro equipo de la red
    (preparación entregada en v0.2.0 y v0.3.0; instalación pendiente). D-03 resuelta: repositorio público. Pendientes: D-02 URL de ACERP TEST; D-04 cámara/geolocalización simuladas.
18. **Avance sustentado en criterios.** 17 de 18 CA aprobados (94 %). Uso interactivo del Director: pendiente de la instalación en el equipo de pruebas.
19. **Tiempo estimado.** Suma del tablero ≈ 60 h de desarrollo convencional para el MVP.
20. **Tiempo real.** ≈ 45 min de reloj en una sesión (19/12/2026, 22:15–23:00 aprox., America/Santo_Domingo).
21. **Tokens.** No disponibles en este entorno.
22. **Próximo paso recomendado.** Instalar en el equipo de pruebas (`docs/08-release/instalacion-equipo-pruebas.md`), que
    `npm run doctor` termine en LISTO, comprobar CA-15 y ejecutar VAL-ACERP contra ACERP TEST.

## Clasificación explícita
- **Ejecutado y demostrado:** todo lo marcado "Demostrado" en el tablero, incluidos CA-01…14 y 16…18.
- **Implementado sin prueba específica:** detener carga, desconectar, zoom visual, distribuciones 2 y 8, estados
  "inactiva"/"finalizada", dashboard técnico.
- **Simulado:** nada del laboratorio. Solo la aplicación de destino es sintética (declarado, ADR-007).
- **Pendiente:** VAL-ACERP, cámara/geolocalización simuladas.
- **Bloqueado por infraestructura:** acceso del Director a la consola dentro de Claude Cloud. Vía elegida: equipo de pruebas propio (instalación pendiente).
