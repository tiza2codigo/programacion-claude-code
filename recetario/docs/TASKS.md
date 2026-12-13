# Recetario IA — Tareas de construcción

Basado en `docs/ARCHITECTURE.md` y en la especificación 1.2. Cada tarea la puede hacer un agente en su propia rama o worktree, tocando solo sus ficheros.

## Reglas para todos los agentes

- No se toca `data/` (R1).
- Los contratos (`contracts/*.json`, modelos Pydantic compartidos) solo cambian en T0. Si una tarea necesita un cambio, lo pide y espera; no lo hace por su cuenta.
- Cada test lleva en su nombre el id del criterio que cubre (`test_CA_03_5_...`, `it('CA-03.5: ...')`).
- Cada tarea termina con sus tests en verde y sin tocar ficheros de otras tareas. Ninguna tarea se da por terminada sin tests, tampoco las de infraestructura y documentación.
- No se hace commit con un test en rojo: antes de cada commit pasan todos los tests del repositorio. Un test no se marca como `skip` o `xfail` para poder hacer commit (arquitectura §6).
- Nombres en inglés: código, ficheros, rutas, ramas (`task/<id>-<tema>`, por ejemplo `task/b1-catalog`) y la parte descriptiva de los nombres de los tests (`test_CA_06_2_lemon_rounds_up_to_1`). Documentación y commits, en español (D20).
- Los textos de la interfaz van en español y en inglés, siempre a través de `packages/client/i18n` (R2, D19).
- Nada de datos reales: en tests y ejemplos, solo recetas e ingredientes de `data/`, correos `@example.com` y direcciones `localhost`; las imágenes se generan en el test (D21).

## Grafo de dependencias

```mermaid
flowchart LR
  T0["T0 Esqueleto y contratos"]
  subgraph F1["Fase 1 · en paralelo"]
    B1["B1 Catálogo, filtros, alergias, resolve"]
    B2["B2 Plan de la casa"]
    B3["B3 Lista de la compra"]
    B4["B4 Recetas con lo que hay"]
    V1["V1 Servicio de visión"]
    C1["C1 Cliente compartido"]
    I1["I1 Infra y documentación"]
  end
  subgraph F2["Fase 2 · en paralelo"]
    W1["W1 Web: catálogo y receta"]
    W2["W2 Web: plan"]
    W3["W3 Web: compra"]
    W4["W4 Web: nevera, ajustes, alergias"]
    M1["M1 Móvil: catálogo y receta"]
    M2["M2 Móvil: plan"]
    M3["M3 Móvil: compra"]
    M4["M4 Móvil: nevera, ajustes, alergias"]
  end
  T9["T9 Integración y e2e"]
  T0 --> B1 & B2 & B3 & B4 & V1 & C1 & I1
  C1 --> W1 & W2 & W3 & W4 & M1 & M2 & M3 & M4
  B1 & B2 & B3 & B4 & V1 & I1 --> T9
  W1 & W2 & W3 & W4 & M1 & M2 & M3 & M4 --> T9
```

Las pantallas (fase 2) solo dependen de C1: trabajan contra los mocks MSW generados del contrato, así que no esperan al backend. Las tareas B2, B3 y B4 usan `filters.eligible_recipes()` de B1 a través de la firma fijada en T0; hasta que B1 termine, T0 deja una versión mínima que aplica solo las alergias.

## Fase 0

### T0 · Esqueleto y contratos (un agente; bloquea al resto)
- Monorepo: `services/api`, `services/vision`, `infra/tests` (Python 3.12, uv, ruff, pytest), `packages/client`, `apps/web`, `apps/mobile` (pnpm workspaces, TypeScript estricto).
- `docker-compose.yml` con `proxy`, `web`, `api`, `vision` y `ollama`, redes `app` y `ollama` (internal), volúmenes y healthchecks; `infra/Caddyfile`.
- Esquema SQLite (catálogo + casa), cargador desde `data/` y test de integridad (todo `ingredient_id` existe, 120 recetas, 68 ingredientes).
- Modelos Pydantic y todas las rutas de la sección 4 de la arquitectura, respondiendo `501`; exportación a `contracts/` y test de CI de que el contrato coincide.
- Firmas de los módulos de dominio (`filters`, `planner`, `shopping`, `matcher`, `resolve`) con `NotImplementedError`, y versión mínima de `eligible_recipes()`.
- `packages/client`: tipos generados, mocks MSW y `i18n/es.json` e `i18n/en.json` con los textos de la navegación. Apps web y Expo vacías con la navegación (Catálogo, Plan, Compra, Nevera, Ajustes / Catalog, Plan, Shopping, Fridge, Settings).
- `scripts/traceability.py`, sin `--strict` hasta T9 (arquitectura §6).
- **Tests de T0:** integridad de `data/` y que la carga no lo modifica (R1), contrato igual al de `contracts/`, todas las rutas responden `501`, la versión mínima de `eligible_recipes()` quita las recetas con alérgenos, la navegación se muestra en los dos idiomas y `traceability.py` encuentra los ids en un test de ejemplo. No hay tests de los módulos con `NotImplementedError`.
- **Criterios:** R1; base de todos los demás.

## Fase 1 · backend, cliente compartido e infraestructura

| Tarea | Ficheros | Depende de | Criterios |
|---|---|---|---|
| **B1** Catálogo, filtros, alergias y resolución de nombres | `catalog.py`, `filters.py`, `allergies.py`, `resolve.py`, rutas `/recipes`, `/ingredients`, `/allergies` | T0 | CA-01.1–01.4, CA-02.1–02.4, CA-09.2–09.4, CA-10.2, CA-10.3, CA-11.7 (ausentes en la receta), CA-12.1, CA-12.3, CA-12.5 |
| **B2** Plan de la casa | `planner.py`, `plan_store.py`, rutas `/plan` | T0 (y la firma de B1) | CA-03.1–03.7, CA-04.1–04.4, CA-05.1, CA-05.2, CA-05.4, CA-06.7 (raciones), CA-12.2 |
| **B3** Lista de la compra | `shopping.py`, ruta `/shopping-list` | T0 | CA-06.1–06.7, CA-07.1–07.3 |
| **B4** Recetas con lo que hay | `matcher.py`, ruta `/matches` | T0 (y la firma de B1) | CA-11.1–11.6, CA-12.4 |
| **V1** Servicio de visión | `services/vision/*` | T0 | CA-08.2 (`/vision/health`), CA-09.5 (servidor), CA-09.6 (504 por tiempo límite), RNF-1 (lado servidor) |
| **C1** Cliente compartido | `packages/client/*`: hooks, i18n en español e inglés, formato, store de sesión (nevera), almacenamiento local (dirección, idioma, último plan, última lista), detección de sin conexión | T0 | R2, R3, R5, CA-05.3 y CA-06.8 (lógica de caché), CA-08.3, CA-10.4, CA-13.1, CA-13.3 (formato), CA-13.4 (lógica), CA-13.5 |
| **I1** Infraestructura y documentación | `docker-compose.yml`, `compose.dev.yml` (antes `compose.override.yml`, ver D18), `compose.gpu.yml`, `infra/*`, Dockerfiles, `docs/INSTALLATION.md`, `README.md` | T0 | RNF-2, RNF-4, RNF-5, D11, D16, D18 |

Notas:
- **B1** incluye que la búsqueda ignore tildes y mayúsculas («arroz» encuentra «Arroz…»), que las etiquetas se combinen con «y» y la regla de que una alergia pesa más que un básico.
- **B2** guarda el plan y la semilla en SQLite y aplica «gana el último cambio». También devuelve 409 si se genera un plan con otro ya existente sin `replace`, y marca las comidas con alérgenos (pendiente de confirmar, arquitectura §7).
- **B3** usa el plan guardado y la nevera que llega en la petición, y nunca la guarda.
- **V1** prueba con un Ollama simulado (respx, en `http://localhost:11434`) y una imagen generada en el test que la imagen no se escribe en disco ni en los logs y que la única salida va a Ollama.
- **I1** termina con tests en `infra/tests` sobre `docker compose config`: solo `proxy` publica un puerto, `ollama` está solo en la red `internal` y sin puertos, `api` no depende de `vision` y `data/` se monta en solo lectura. `docs/INSTALLATION.md` y `README.md` usan solo direcciones `localhost` en los ejemplos.

## Fase 2 · pantallas

Cada área tiene una tarea web y otra móvil, que se pueden hacer a la vez. Todas dependen de **C1** (y de los mocks de T0). Cada pantalla saca sus textos de `packages/client/i18n` y sus tests comprueban los mensajes principales en español y en inglés.

| Área | Web | Móvil | Criterios de pantalla |
|---|---|---|---|
| Catálogo y receta | **W1** | **M1** | CA-01.1 (título, tiempo, dificultad y etiquetas en español), CA-01.5 (mensaje y quitar filtros), CA-02.2–02.4, CA-11.7, CA-12.1 |
| Plan | **W2** | **M2** | CA-03.1, CA-03.5 (mensaje 6/14 y relajar preferencias), CA-03.6 (confirmación), CA-04.3 (propuesta o lista), CA-04.4 (mensaje), CA-05.1, CA-05.3 (solo lectura sin conexión), CA-05.4 (recarga al volver), CA-06.7 (cambiar raciones) |
| Compra | **W3** | **M3** | CA-06.5 (grupos y orden), CA-06.6 (se recalcula), CA-07.3 (contador), CA-06.8 (última lista sin conexión) |
| Nevera, ajustes y alergias | **W4** | **M4** | CA-08.1 (móvil: dirección obligatoria; web: no se pide), CA-08.2 (tres mensajes), CA-09.1 (subir o hacer foto, progreso), CA-09.6 (Reintentar / A mano), CA-09.7, CA-10.1–10.5, CA-11.3 (apartados y qué falta), CA-11.6, CA-12.5 (selector de alergias), CA-13.2 y CA-13.4 (selector de idioma en Ajustes) |

Notas para **M4**: cámara y galería con `expo-image-picker`; borrar el fichero temporal en un `finally` (CA-09.5, lado móvil); permitir http solo hacia la red local (D16).

## Fase 3

### T9 · Integración y pruebas de extremo a extremo (un agente)
- **Depende de:** todas las anteriores.
- `docker compose up` desde cero, con el catálogo cargado y el modelo descargado.
- Playwright sobre la web:
  - Flujos principales: catálogo → receta; generar plan → cambiar una comida → lista de la compra; foto → corrección → recetas → lista sin lo que hay en la nevera.
  - Dos navegadores comparten el plan y las alergias: CA-05.1, CA-05.4, CA-12.5.
  - **RNF-1**: durante el análisis, la única petición sale hacia el servidor de casa (`http://localhost:8080`).
  - **RNF-3**: con `docker compose stop vision`, siguen funcionando el catálogo, el plan, la compra y la entrada manual.
  - **RNF-5**: `localhost:11434` no responde desde el ordenador del servidor.
  - **CA-09.5**: ningún fichero nuevo en los volúmenes ni en el sistema de ficheros del contenedor de `vision` tras analizar una foto.
- `scripts/traceability.py --strict` sin criterios pendientes, y la CI pasa a ejecutarlo con `--strict`.

## Cobertura por criterio

| Historia | Lógica (servidor) | Pantalla | Extremo a extremo |
|---|---|---|---|
| HU-01 | B1 | W1, M1 | T9 |
| HU-02 | B1 | W1, M1 | — |
| HU-03 | B2 | W2, M2 | T9 |
| HU-04 | B2 | W2, M2 | T9 |
| HU-05 | B2, C1 | W2, M2 | T9 |
| HU-06 | B3, C1 | W3, M3 | T9 |
| HU-07 | B3 | W3, M3 | T9 |
| HU-08 | V1, C1 | W4, M4 | — |
| HU-09 | B1, V1 | W4, M4 | T9 |
| HU-10 | B1, C1 | W4, M4 | T9 |
| HU-11 | B4, B1 | W4, M4, W1, M1 | T9 |
| HU-12 | B1, B2, B4 | W1, W4, M1, M4 | T9 |
| HU-13 | C1 | W4, M4 (y todas las pantallas) | — |
| HU-14 | C1 (`shoppingListText`) | M3 | — |
| R1–R6 | T0 (R1), C1 (R2, R3, R5), B2 (R6) | todas | — |
| RNF-1…5 | V1, I1 | M4 | T9 |
