# Arquitectura

Resumen: servidor Node.js/TypeScript que controla Chromium mediante Playwright y CDP (un `BrowserContext` aislado por
sesión, 5 contextos por proceso), transmite la pantalla por screencast CDP sobre WebSocket con calidad según la
visibilidad, y una consola React que solo gestiona el estado visual. Detalle y diagrama:
[docs/03-architecture/arquitectura.md](docs/03-architecture/arquitectura.md). Decisiones: [ADR-001…008](docs/04-decisions/).
