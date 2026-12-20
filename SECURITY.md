# Seguridad

| Control (§14) | Implementación | Verificación |
|---|---|---|
| Aislamiento de contextos | Un `BrowserContext` por sesión; cookies, localStorage, sessionStorage, caché e historial propios | CA-01, bench (15 usuarios) |
| Protección de credenciales | El laboratorio no pide ni guarda contraseñas; el perfil funcional es una etiqueta. Las teclas no se registran | Integración: exportación sin clave ni token |
| Validación de URLs | Solo http/https, sin credenciales en la URL, host en lista blanca `MSL_ALLOWED_HOSTS` | `urlPolicy.test.ts` |
| Restricción de destinos / SSRF | Guardia CDP `Fetch` en cada solicitud; documentos solo a la lista blanca; subrecursos sin IP privadas, de enlace local, CGNAT, metadatos ni formas numéricas ofuscadas | Unitarias + integración |
| Validación de redirecciones | Cada salto pasa por la guardia (ADR-005) | Prueba de redirección |
| Cookies | Cookies de la aplicación quedan en su contexto; la cookie de la consola es `HttpOnly; SameSite=Strict` | Integración |
| Eventos de interacción | Solo por WebSocket autenticado y del mismo origen; tamaños y coordenadas acotados; cola por sesión | Integración CA-08 |
| Acceso al laboratorio | Token → cookie de 12 h, límite de 10 intentos/min, escucha en 127.0.0.1; en la red exige HTTPS/WSS y cookie `Secure`; `MSL_ALLOWED_CLIENTS` limita qué equipos llegan (403 y WebSocket rechazado) | Integración + E2E + `exposure.test.ts` + `scenarioB.test.ts` |
| Endpoints de control | Ninguno responde sin sesión; ganchos de prueba desactivados salvo `MSL_TEST_HOOKS=1` | Integración |
| Capturas y evidencias | En `data/` (fuera de Git), servidas solo con sesión, rutas validadas contra el índice; URL sin valores de parámetros; CSV sin fórmulas | Integración |
| Eliminación de sesiones temporales | Desconectar/reiniciar cierra el contexto y descarta su almacenamiento | Integración (reinicio) |
| Cabeceras | CSP estricta, `nosniff`, `no-referrer`, `frame-ancestors 'none'`, `no-store` | Revisión |
| Archivos de prueba | Solo los de `fixtures/uploads` (sintéticos) | Integración (rechazo de `../../package.json`) |
| Seguridad del navegador | No se desactiva ninguna protección de Chromium (sin `--disable-web-security`, sin omitir CSP) | Revisión |

Riesgos residuales: TLS opcional (obligatorio para escuchar en la red, salvo excepción explícita `MSL_ALLOW_INSECURE_NETWORK=1`); el certificado de `tls:create` es autofirmado y la confianza se instala a mano en el PC del Director (comparar huella); el filtro por IP no sustituye al firewall; la política no resuelve DNS; varios operadores comparten las
mismas sesiones si conocen el token; los datos tecleados viajan a Chromium en claro dentro del contenedor.
No publicar secretos: el token generado se guarda en `data/access-token.txt` (excluido de Git). Reportar incidentes al Director.
Modelo de amenazas: `docs/06-security/modelo-amenazas.md`.
