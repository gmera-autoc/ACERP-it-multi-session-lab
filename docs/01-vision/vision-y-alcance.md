# Visión y alcance

**Visión.** Reproducir desde una sola consola el trabajo simultáneo de hasta 15 usuarios (recepción, supervisión,
técnicos, almacén, cotización, calidad, administración, entrega, gerencia) sobre una aplicación web autorizada, sin
disponer de 15 dispositivos físicos. Primer uso: ACERP. El laboratorio es independiente de ACERP y sirve para
cualquier aplicación web autorizada.

**Problema.** Los errores de concurrencia, permisos por perfil y flujos entre puestos solo aparecen con varios
usuarios reales a la vez. Coordinar personas y equipos para cada prueba es lento y poco repetible.

**Alcance del MVP (entregado).** Conexión a URL autorizada; 1–15 sesiones aisladas; autenticación manual
independiente; interacción real (ratón, teclado, rueda, toque simulado, archivos de prueba); emulación de
dispositivos; modos individual, cuatro, general, pantalla completa y personalizados; refresco individual, selectivo,
general y automático; estados y recuperación individual; evidencias y exportación; métricas medidas; documentación y
pruebas automatizadas.

**Fuera de alcance.** IA integrada, grabación de video, automatización de escenarios, Android/iOS reales, granjas de
navegadores externas, Cloudflare, publicación permanente, acceso a la base de datos de ACERP.

**Emulación, no dispositivos reales.** Los perfiles móviles ajustan viewport, densidad, agente de usuario y toque en
Chromium. No ejecutan Android ni iOS, no son Safari, y no sustituyen pruebas físicas de cámara, sensores o
comportamiento nativo.
