# ADR-003 — Estado visual desacoplado del ciclo de vida del navegador

Estado: aceptada. La consola solo envía `view: {sesión: nivel}`; el servidor nunca abre, cierra ni recarga por un
cambio de modalidad. Niveles: high (principal/pantalla completa), medium (cuatro), low (general), thumb
(miniaturas, ≤ 1,4 fotogramas/s), hidden (transmisión suspendida, navegador vivo). La pestaña de la consola oculta
suspende todo. Verificado por `viewTiers.test.ts`, integración y E2E (CA-04, CA-09).
