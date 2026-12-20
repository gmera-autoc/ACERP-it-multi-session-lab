# MSL-T00 — Informe de viabilidad en Claude Code Cloud

Fecha: 19/12/2026 (America/Santo_Domingo). Entorno: contenedor en la nube de Claude Code, sesión única.
Todas las comprobaciones se ejecutaron en el contenedor; ninguna usó la PC del cliente, WSL, Docker local ni ACERP.

## Resultado

**Viable para construir, ejecutar y probar el laboratorio dentro del entorno. Bloqueado el acceso interactivo
del Director desde su navegador (CA-15)**: el entorno no ofrece un mecanismo autorizado para exponer un puerto.

| # | Capacidad | Resultado | Evidencia |
|---|---|---|---|
| 1 | Node.js | Disponible: v22.23.5, npm 10.9.9 | `node -v` |
| 2 | Chromium | Preinstalado en `/opt/pw-browsers` (build 1243: headless shell y Chromium completo) | listado del directorio |
| 3 | Playwright | Instalable desde npm (1.63.0, coincide con los navegadores preinstalados) | `package.json` |
| 4 | Procesos de navegación | Funcionan (lanzamiento ≈ 0,1–0,7 s) | `evidence/poc/poc-result.json` |
| 5 | Contextos independientes | 15 contextos simultáneos con 15 usuarios distintos, aislamiento verificado | `evidence/bench-20261220.json` |
| 6 | HTTPS a aplicaciones externas | **Restringido**: el proxy de salida solo permite una lista de hosts (registros de paquetes, GitHub…). `example.com`, `*.pages.dev`, `workers.dev` → HTTP 403 del proxy | sondeo con `curl` |
| 7 | Servidor web temporal | Funciona en `127.0.0.1:4700` | pruebas de integración |
| 8 | Acceso desde el navegador del Director | **No disponible**: no hay reenvío de puertos, vista previa ni ingreso público; los artefactos de claude.ai no alcanzan el contenedor | revisión del entorno y su documentación |
| 9 | WebSocket | Funciona (local) | pruebas de integración/E2E |
| 10 | Duración máxima | No documentada con un valor fijo; el contenedor se recupera tras inactividad o al terminar la sesión. No se garantiza continuidad | documentación del entorno |
| 11 | CPU y memoria | 4 vCPU, 16 GB RAM, sin swap; disco con asignación por sesión | `nproc`, `free -m` |
| 12 | Restricciones de red | Salida por proxy con lista blanca; sin ingreso | sondeo |
| 13 | Persistencia de archivos | Solo durante la vida del contenedor; lo que no se sube a Git se pierde | documentación del entorno |
| 14 | Al cerrar la sesión de Claude | El contenedor se recupera: navegadores, sesiones y `data/` desaparecen | documentación del entorno |
| 15 | Vista previa interactiva oficial | No encontrada para puertos arbitrarios | idem 8 |

## Prueba de concepto de dos sesiones

| Requisito de la PoC | Resultado | Cómo se demostró |
|---|---|---|
| Navegación real | Aprobado | Chromium real contra un servidor HTTP real (destino sintético local) |
| Autenticaciones independientes | Aprobado | `recepcion` y `supervisor` con cookies, localStorage y sesión distintos |
| Teclado y ratón | Aprobado | Eventos CDP (`Input.dispatchMouseEvent`) y teclado de Playwright |
| Refresco independiente | Aprobado | Se recargó la sesión 2; la 1 conservó su borrador y su identificador de carga |
| Visualización remota | Aprobado **dentro del contenedor** | Screencast CDP concurrente en ambas páginas, visto desde un navegador operador del propio contenedor |
| Cambio de distribución sin perder sesiones | Aprobado | Prueba E2E: individual → cuatro → general → pantalla completa → personalizada sin recargas |

Evidencias: `docs/05-testing/evidence/poc/` (resultado JSON y capturas).

## Hallazgos técnicos que cambiaron el diseño

1. `route()` de Playwright **no intercepta saltos de redirección**; una redirección podía llevar a un destino no autorizado.
   La interceptación CDP `Fetch` sí ve cada salto → guardia de red basada en `Fetch` (ADR-005).
2. CDP `Page.crash` **termina el proceso completo del navegador** en este entorno (no solo una pestaña).
   Un fallo realista de renderizador (`chrome://kill`) queda aislado en su contexto y la página se recupera en el
   mismo contexto conservando cookies. El gancho de pruebas usa `chrome://kill`.
3. En emulación móvil, una página más ancha que la pantalla agranda el viewport de diseño y la rueda desplaza el
   viewport visual (como en un teléfono). Se mide con `visualViewport`, no con `scrollX/Y`.
4. `everyNthFrame` del screencast puede descartar el único fotograma de una página estática (miniatura vacía).
   Se reemplazó por limitación temporal que siempre entrega el último fotograma.

## Bloqueo presentado (no oculto)

CA-15 no puede cumplirse con los mecanismos autorizados del entorno. No se usaron túneles ni servicios de terceros.
La implementación que depende de esa capacidad es solo el acceso remoto; el resto del laboratorio se construyó y probó
porque es portable. Opciones para el Director en `docs/09-governance/decisiones-pendientes.md`.
