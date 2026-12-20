# ADR-007 — Destino sintético local para pruebas

Estado: aceptada. ACERP TEST no es alcanzable (URL no entregada; host no permitido por la red del entorno) y no se
debe usar producción ni modificar ACERP. `target-app/server.mjs` es una aplicación HTTP real, mínima y ficticia
(login con cookie HttpOnly, localStorage/sessionStorage, formulario, carga de archivo, redirecciones, errores).
No simula el laboratorio: las sesiones navegan e interactúan de verdad con ella. Sus usuarios y clave "demo" son
ficticios y solo existen en ese servidor local.
