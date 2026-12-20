# Modelo de amenazas (resumen)

| Amenaza | Vector | Mitigación | Estado |
|---|---|---|---|
| Uso no autorizado de la consola | Acceso al puerto | Escucha local, token, cookie HttpOnly, límite de intentos | Mitigado |
| Secuestro de WebSocket entre sitios | Página maliciosa abre `/ws` | `Origin` debe coincidir + `SameSite=Strict` | Mitigado |
| SSRF hacia red interna o metadatos | URL del operador, redirección, subrecurso, ventana emergente, service worker | Lista blanca + guardia `Fetch` + SW bloqueados | Mitigado (sin resolución DNS) |
| Fuga de credenciales en registros/evidencias | Registro de teclas, URL con tokens | No se registra entrada; URL saneadas; capturas fuera de Git | Mitigado |
| Credenciales visibles en capturas | Captura con campo de clave visible | Los campos de clave se muestran enmascarados por la aplicación; el operador decide cuándo capturar | Residual |
| Inyección de fórmulas en CSV | Títulos/URL maliciosos | Prefijo `'` en celdas peligrosas | Mitigado |
| Recorrido de rutas | `/api/evidence/file/../..` | Solo archivos del índice dentro del directorio | Mitigado |
| Agotamiento de recursos | 15 sesiones + refrescos masivos | Concurrencia limitada (conexión 3, refresco configurable), suspensión de ocultas | Mitigado |
| Persistencia accidental de datos | Contenedor reutilizado | `data/` temporal; desconectar elimina contextos | Mitigado |
