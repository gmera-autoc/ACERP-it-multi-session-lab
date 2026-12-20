# ADR-002 — Transmisión visual con CDP Screencast por WebSocket

Estado: aceptada. Alternativas evaluadas: capturas periódicas (`page.screenshot`), screencast CDP, WebRTC.
- Capturas periódicas: costo fijo aunque nada cambie y latencia ≥ intervalo. Descartada como transmisión.
- WebRTC: menor ancho de banda, pero requiere codificación de video y señalización; excesivo para el MVP.
- **Screencast CDP**: Chromium entrega JPEG solo cuando la página cambia, con calidad y tamaño máximo por sesión.
Decisión: screencast CDP + WebSocket JSON (base64), con niveles por visibilidad (ADR-003) y limitación temporal
que siempre entrega el último fotograma. Medido: p50 51 ms entrada→fotograma con 15 sesiones; ≈ 420 KB/s en modo general activo.
Consecuencias: base64 añade ≈ 33 % de tráfico (aceptable en el MVP; binario es una mejora futura).
