# ADR-005 — Guardia de red con CDP Fetch (incluye redirecciones)

Estado: aceptada. Hallazgo T00: `context.route()` de Playwright no se invoca para los saltos de redirección, por lo que
una redirección del destino podía alcanzar un host no autorizado (SSRF). `Fetch.enable` con patrón `*` sí pausa cada
salto. Decisión: cada página habilita `Fetch` y `UrlPolicy.checkRequest` decide: documentos solo hacia la lista
blanca; subrecursos a la lista blanca (por defecto) o a hosts públicos no privados (`MSL_SUBRESOURCES=public`).
Service workers bloqueados para que ninguna solicitud eluda la guardia. Ventanas emergentes se abren en la misma
pestaña y pasan por la validación. Verificado por la prueba de redirección a `127.0.0.2`.
Limitación: no resuelve DNS; un host autorizado que resuelva a una IP privada se considera autorizado por el administrador.
