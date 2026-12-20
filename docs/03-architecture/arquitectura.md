# Arquitectura

## Vista general

```
 Navegador del operador                    Servidor del laboratorio (Node.js + TypeScript)
 ┌───────────────────────────┐  HTTPS/WS   ┌──────────────────────────────────────────────────────┐
 │ Consola React (web/)      │◄──────────► │ index.ts  HTTP (REST, estáticos) + WebSocket /ws      │
 │  store.ts  estado visual  │  cookie     │  ├─ security/  LabAuth · UrlPolicy · sanitize         │
 │  Layout     modalidades   │  HttpOnly   │  ├─ engine/    SessionManager → LabSession ×15        │
 │  SessionTile  entrada →   │             │  │             BrowserPool (5 contextos/navegador)    │
 │             ← fotogramas  │             │  ├─ evidence/  EvidenceStore (PNG + índice + export)  │
 └───────────────────────────┘             │  └─ monitor/   EventLog · ProcessSampler (/proc)      │
                                           └───────────────┬──────────────────────────────────────┘
                                                           │ Playwright + CDP
                                     ┌─────────────────────┴───────────────────────┐
                                     │ Chromium: 3 procesos × 5 contextos aislados (15)  │
                                     └──────────────────────────────────────────────┘
```

## Separación de responsabilidades

| Área | Módulo | Contrato |
|---|---|---|
| Gestión de sesiones | `server/src/engine/sessionManager.ts` | Configuración persistente, operaciones masivas con concurrencia limitada |
| Motor de navegación | `server/src/engine/session.ts`, `browserPool.ts` | Ciclo de vida: conectar, recuperar, reiniciar, desconectar |
| Transmisión visual | `LabSession.setTier` + `TIER_PARAMS`; coalescencia en `index.ts` | Nivel por sesión: high/medium/low/thumb/hidden |
| Eventos de interacción | `LabSession.input` (cola propia por sesión) | `InputEvent` en `shared/protocol.ts` |
| Dispositivos | `shared/devices.ts` | Emulación; nunca SO móvil real |
| Configuración | `data/workspace.json` (servidor), `localStorage` (estado visual) | `WorkspaceConfig`, `UiState` |
| Seguridad | `server/src/security/` | Ver `SECURITY.md` |
| Evidencias | `server/src/evidence/evidenceStore.ts` | `EvidenceRecord` |
| Monitoreo | `server/src/monitor/` | `Metrics`, `LabEvent` |
| Interfaz | `web/src/` | Mensajes `ClientMsg`/`ServerMsg` |

## Desacoplamiento visual (requisito central)

El navegador de cada sesión vive en el servidor y no sabe cómo se muestra. La consola calcula, a partir de la
modalidad, qué sesiones están en el área central, en miniatura u ocultas (`computeTiers`) y envía solo ese mapa.
El servidor ajusta el screencast: cambiar de modalidad **nunca** recarga ni cierra páginas (CA-04, CA-09).
Con varias consolas abiertas se usa el nivel más alto pedido por cualquiera.

## Protocolo

JSON sobre WebSocket (`shared/protocol.ts`). Comandos con `rid` reciben `result`. Los fotogramas JPEG viajan en
base64; el servidor guarda solo el último por sesión y cliente y lo envía cuando el búfer del socket baja de 3 MB
(contrapresión sin acumular latencia). La entrada se serializa por sesión en una cola independiente de la cola de
navegación, para que una carga lenta no bloquee el teclado.

## Persistencia

| Dato | Dónde | Vida |
|---|---|---|
| Configuración del espacio y sesiones | `data/workspace.json` | Mientras exista el contenedor |
| Estado visual | `localStorage` del navegador del operador | En ese navegador |
| Evidencias y eventos | `data/evidence/`, `data/events.jsonl` | Mientras exista el contenedor; exportar antes de cerrar |
| Cookies/almacenamiento de las sesiones | Memoria del contexto Chromium | Hasta desconectar/reiniciar; se eliminan al cerrar el contexto |

`data/` está excluido de Git: no se versionan datos operativos ni capturas reales.
