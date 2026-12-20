# ADR-006 — Persistencia ligera en JSON, sin base de datos

Estado: aceptada. Se evaluó SQLite: los datos son una configuración pequeña, un índice de evidencias y un registro
en anexado. JSON (`workspace.json`, `evidence/index.json`) y JSONL (`events.jsonl`) bastan, sin dependencias nativas.
La persistencia es temporal en Claude Cloud: exportar evidencias antes de cerrar. Revisar si se exigen consultas o
varios operadores concurrentes escribiendo.
