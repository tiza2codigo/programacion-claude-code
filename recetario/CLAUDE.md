# Recetario IA

App web (React + Vite) y móvil (Expo) que llama a un servidor de casa (Docker Compose: FastAPI `api` + FastAPI `vision` + Ollama + Caddy). Toda la lógica vive en `services/api`.

## Documentos que mandan
- `docs/SPECIFICATION.md`: qué hace la app (HU-xx, CA-xx.y, reglas R1–R6, RNF). Si algo del código choca con ella, se para y se pregunta; si cambia, se anota en su sección 9.
- `docs/ARCHITECTURE.md`: cómo está hecha y por qué (decisiones D1–D18).
- `docs/TASKS.md`: tareas, dependencias y criterios de cada una.

## Reglas
- `data/*.json` no se modifica nunca (R1). SQLite se reconstruye desde ahí.
- La lógica de negocio va solo en `services/api`; los clientes no recalculan nada salvo formato y traducción (`packages/client`).
- Las alergias se aplican solo a través de `filters.eligible_recipes()`.
- La nevera no se guarda en el servidor ni en disco (R5). La foto no se escribe en disco ni en logs (R4, CA-09.5).
- Ninguna petición sale a Internet. Ollama solo es accesible desde `vision`.
- Los contratos (`contracts/*.json`) solo cambian a propósito y regenerando los tipos del cliente.
- Cada test lleva el id del criterio que cubre (`test_CA_06_2_...`, `it('CA-06.2: ...')`).
- Documentación y commits en español.

## Reglas de Ana (para todos los agentes)
- Cada tarea termina con sus tests en verde. No se hace commit con un test en rojo, ni se da por terminada una tarea sin tests.
- Nombres en inglés (código, ficheros, rutas y ramas). Los textos de la interfaz, en dos idiomas: español e inglés.
- Nada de datos reales: en tests y ejemplos, solo recetas e ingredientes de `data/`, correos `@example.com` y direcciones `localhost`.

## Comandos (cuando exista el código)
- Servidor: `docker compose up -d` · tests: `cd services/api && uv run pytest`
- Clientes: `pnpm -r test` · e2e: `pnpm --filter e2e exec playwright test`
- Trazabilidad: `uv run scripts/traceability.py`
