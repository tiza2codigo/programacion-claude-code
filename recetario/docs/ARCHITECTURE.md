# Recetario IA — Arquitectura

Versión 1.2 · diciembre de 2026 · basada en la especificación 1.4 (`docs/SPECIFICATION.md`)

## 1. Resumen

La app tiene dos partes:

- **El servidor de casa**, en el ordenador que ya tiene Ollama. Lo arranca Docker Compose y tiene cinco contenedores:
  - **api** (FastAPI): toda la lógica y los datos de la casa en SQLite.
  - **vision** (FastAPI): el único que habla con Ollama.
  - **ollama**: el modelo de visión.
  - **web**: la web compilada de React + Vite.
  - **proxy** (Caddy): la única puerta hacia la red de casa.
- **Los clientes**: la web (React + Vite) y el móvil (Expo). Son clientes finos que comparten un paquete TypeScript con el cliente de la API, las traducciones (español e inglés), el formato de cantidades y la caché sin conexión.

## 2. Diagrama

```mermaid
flowchart TB
  subgraph Clientes["Dispositivos de la casa"]
    Web["Web · React + Vite"]
    Mob["Móvil · Expo<br/>cámara y galería"]
    Shared["packages/client (TypeScript)<br/>cliente OpenAPI generado · i18n es/en · formato «523,3 g» / «523.3 g»<br/>sesión: nevera confirmada (R5)<br/>dispositivo: dirección del servidor, idioma, último plan y última lista (R6)"]
    Web --- Shared
    Mob --- Shared
  end

  subgraph Casa["Servidor de casa · Docker Compose"]
    Proxy["proxy · Caddy :8080<br/>único puerto publicado en la LAN<br/>/ → web · /api → api · /vision → vision"]
    WebC["web<br/>estáticos de Vite"]
    subgraph RedApp["red: app"]
      API["api · FastAPI<br/>catálogo · filtros y alergias · plan de la casa<br/>lista de la compra · recetas con lo que hay<br/>nombres detectados → ingredientes"]
      Vis["vision · FastAPI<br/>foto en memoria → Ollama → nombres"]
    end
    DB[("SQLite (volumen)<br/>catálogo: se reconstruye desde data/<br/>casa: plan, preferencias, alergias")]
    Data[["data/*.json<br/>montado en solo lectura"]]
    subgraph RedOllama["red: ollama (internal, sin puertos publicados)"]
      Oll["ollama<br/>modelo de visión"]
    end
  end

  Shared -- "HTTP en la red de casa" --> Proxy
  Proxy --> WebC
  Proxy --> API
  Proxy --> Vis
  Data --> API
  API --> DB
  Vis -- "POST /api/chat" --> Oll
```

Flujo de la foto (HU-09 y HU-10):

```mermaid
sequenceDiagram
  participant C as Cliente
  participant V as vision
  participant O as ollama
  participant A as api
  C->>V: POST /vision/detect (imagen, multipart)
  V->>O: POST /api/chat (imagen en base64, en memoria)
  O-->>V: nombres en bruto (JSON)
  V-->>C: {names: [...]} · la imagen se descarta
  C->>A: POST /api/ingredients/resolve {names}
  A-->>C: ingredientes del catálogo, sin básicos ni repetidos
  Note over C: pantalla de corrección → nevera confirmada (solo en la sesión)
```

## 3. Estructura del repositorio

```
docker-compose.yml      el servidor de casa; compose.dev.yml (desarrollo) y compose.gpu.yml (GPU NVIDIA)
infra/Caddyfile         proxy; infra/web.Caddyfile sirve la web compilada
contracts/              openapi-api.json, openapi-vision.json (contrato entre equipos)
services/api/           FastAPI · app/{db,loader,catalog,filters,allergies,planner,plan_store,shopping,matcher,resolve}.py · tests/ · Dockerfile.render (D22)
services/vision/        FastAPI · app/{ollama_client,routes}.py · tests/ (Ollama simulado)
packages/client/        TS · tipos generados, hooks (TanStack Query), i18n/{es,en}.json, format, stores, caché sin conexión, mocks MSW
apps/web/               React + Vite + React Router
apps/mobile/            Expo + Expo Router
e2e/                    Playwright contra la web servida por Compose
infra/tests/            pytest sobre `docker compose config` (puertos, redes, montajes)
scripts/                traceability.py
data/                   intocable (R1)
docs/                   SPECIFICATION.md, ARCHITECTURE.md, TASKS.md, INSTALLATION.md
```

## 4. Contrato de la API

La API aplica siempre las **alergias guardadas de la casa**; el cliente no las envía. La nevera **no** se guarda en el servidor (R5): el cliente la envía en las peticiones que la necesitan.

| Método y ruta | Qué hace | Criterios |
|---|---|---|
| `GET /api/recipes?q&tags&max_minutes` | Catálogo filtrado (búsqueda sin tildes ni mayúsculas, etiquetas con «y», alergias) | CA-01, CA-12.1, CA-12.3 |
| `GET /api/recipes/{id}?servings&fridge` | Receta escalada, básicos y ausentes marcados | CA-02, CA-11.7 |
| `GET /api/ingredients?q` | Autocompletar ingredientes del catálogo | CA-10.2 |
| `POST /api/ingredients/resolve` `{names}` | Nombres del modelo → ids del catálogo, sin básicos ni repetidos | CA-09.2–09.4 |
| `GET /api/plan` | Plan de la casa (o 404) con `updated_at` | CA-05.1, CA-05.4 |
| `POST /api/plan` `{prefs, servings, seed?, replace}` | Genera el plan; 409 si ya hay uno y `replace` es falso; 422 `{available, needed: 14}` | CA-03, CA-12.2 |
| `PATCH /api/plan` `{servings}` | Cambia las raciones | CA-06.7 |
| `POST /api/plan/example` | Carga `data/meal_plan.json` como plan de la casa | CA-05.2 |
| `GET /api/plan/meals/{day}/{slot}/candidates` | Recetas válidas para un hueco | CA-04.3 |
| `POST /api/plan/meals/{day}/{slot}/swap` `{recipe_id?, seed?}` | Cambia una comida; 409 si no quedan recetas | CA-04, CA-12.2 |
| `GET /api/allergies` · `PUT /api/allergies` | Alergias de la casa | CA-12.5 |
| `POST /api/shopping-list` `{fridge}` | Lista del plan de la casa por pasillos + `removed_by_fridge` | CA-06, CA-07 |
| `POST /api/matches` `{fridge, tags, max_minutes}` | `{possible, almost}` con `missing` por receta | CA-11, CA-12.4 |
| `GET /api/health` | Estado de la API | CA-08.2 |
| `GET /vision/health` | `ok`, `no-model` u `ollama-down` | CA-08.2 |
| `POST /vision/detect` | Imagen → `{names}` | CA-09.1, CA-09.5, CA-09.6 |

## 5. Decisiones y porqués

### Reparto de responsabilidades

**D1. Toda la lógica en la API, en Python.** *Por qué:* se escribe y se prueba una sola vez; la web y el móvil solo la llaman y muestran resultados. Casi todos los criterios son cálculos deterministas que se prueban bien con pytest. Cada test lleva el id de su criterio y el resto del nombre en inglés (`test_CA_06_2_lemon_rounds_up_to_1`).

**D2. Los clientes comparten `packages/client`.** *Por qué:* lo que tienen que hacer los clientes es poco pero hay que hacerlo igual en los dos: traducciones de R2 en los dos idiomas, formato de R3, idioma del dispositivo, nevera de sesión, dirección del servidor y caché sin conexión. Los componentes de pantalla no se comparten (React DOM y React Native son distintos), pero sí los hooks de datos.

**D3. Contrato primero, con OpenAPI.** *Por qué:* FastAPI genera `openapi.json`, se guarda en `contracts/` y de él salen los tipos TypeScript (`openapi-typescript`) y los mocks (MSW). Así el servidor, la web y el móvil avanzan a la vez sin esperarse. Un test de CI falla si el `openapi.json` generado no coincide con el de `contracts/`.

### Datos

**D4. SQLite con dos partes: catálogo derivado y estado de la casa.** *Por qué:* el catálogo se reconstruye desde `data/` (montado en solo lectura) en cada arranque, así R1 se cumple por construcción y la base se puede regenerar sin perder nada. El plan, las preferencias, la semilla y las alergias viven en tablas aparte que la recarga no toca. Va en un volumen de Docker. SQLite basta para un hogar y no necesita otro servidor.

**D5. Un único plan de la casa; gana el último cambio.** *Por qué:* lo decide la especificación 1.1 (R6, decisión 9). Una sola fila de plan y sus 14 huecos, con `updated_at`. Para un hogar no merece la pena resolver conflictos. Los clientes recargan el plan al abrir la app y al volver a ella (CA-05.4).

**D6. Las alergias se aplican en un único sitio del servidor.** *Por qué:* deben afectar al catálogo, al plan, al cambio de comida y a la nevera, y pesan más que los básicos (CA-12.x). Todas las consultas de recetas pasan por `filters.eligible_recipes()`, que las aplica. Si cada módulo filtrara por su cuenta, alguno se olvidaría.

**D7. La nevera no llega a guardarse en el servidor.** *Por qué:* R5. Vive en un store de memoria del cliente y viaja en el cuerpo de `/shopping-list`, `/matches` y `/recipes/{id}`. La API no la registra en logs.

### Cálculo

**D8. Cálculo exacto en la API, formato en el cliente.** *Por qué:* R3 y CA-06.2. La API suma el total semanal sin redondear, aplica `ceil` solo a `unit` sobre ese total y devuelve números exactos. El cliente los muestra con `Intl.NumberFormat(locale, {maximumFractionDigits: 1})`, con `locale` igual a `es-ES` o `en` según el idioma de la interfaz (R3). La API no devuelve textos de interfaz: devuelve ids y códigos (`vegan`, `tbsp`, `monday`, `{available, needed}`) y el cliente los traduce. En los datos, la unidad de cada ingrediente de receta coincide siempre con la del catálogo, así que no hace falta convertir unidades.

**D9. Generador reproducible.** *Por qué:* CA-03.7. Usa `random.Random(seed)`, nunca el aleatorio global. Filtra las aptas; si hay menos de 14, devuelve 422 con el número. Si no, baraja y asigna. La semilla se guarda con el plan.

### Visión

**D10. La visión es un servicio aparte y no conoce el catálogo.** *Por qué:* si se cae o tarda, la API no se entera (RNF-3). Devuelve nombres en bruto, y la normalización contra el catálogo la hace la API (`/ingredients/resolve`) para no duplicar lógica ni datos. `api` no depende de `vision` en Compose.

**D11. Ollama dentro de Compose, en una red `internal`.** *Por qué:* RNF-5. Sin puertos publicados y sin salida; solo `vision` está en esa red. Los modelos van en un volumen con nombre o, con `OLLAMA_MODELS_DIR`, en la carpeta de modelos de un Ollama que ya tenga el servidor. Como Ollama no tiene salida, el modelo se descarga una vez con un contenedor aparte (`ollama-pull`, perfil `setup`), el único con salida a Internet y que no arranca con `up`. Para la GPU hace falta NVIDIA Container Toolkit y `compose.gpu.yml` (en `docs/INSTALLATION.md`). Modelo por defecto `qwen3-vl:2b-instruct` (el del servidor de casa de Ana y Leo; antes `qwen2.5vl:7b`), configurable con `VISION_MODEL`. La dirección de Ollama se toma de `OLLAMA_URL` o, si no está, de `OLLAMA_HOST`.

**D12. La foto no toca disco en ningún sitio.** *Por qué:* R4 y CA-09.5. En `vision` se lee en memoria, con un tamaño máximo (por ejemplo 10 MB) por debajo del umbral a partir del cual se volcaría a disco. Se envía a Ollama en base64 y se descarta en un `finally`. Los cuerpos de las peticiones no se registran en los logs. Ollama no guarda las imágenes de `/api/chat`. En el móvil, el fichero temporal del picker se borra al terminar, haya éxito o error.

**D13. Tiempos límite en cascada.** *Por qué:* CA-09.6. El cliente espera como máximo 60 s y `vision` espera a Ollama 50 s. Así el error llega antes como respuesta clara (504) que como corte. Con cualquier fallo el cliente muestra «Reintentar» y «Escribir ingredientes a mano». Para que el modelo no agote ese tiempo repitiendo un nombre sin fin (le pasaba a `qwen3-vl:2b` con temperatura 0), `vision` pide como mucho 25 nombres en el esquema JSON, 300 tokens y una penalización por repetición de 1,3. En CPU, una foto nueva tarda unos 30–40 s, sobre todo en procesar la imagen.

### Red y despliegue

**D14. Una sola entrada: Caddy.** *Por qué:* un puerto, una dirección y un mismo origen, sin CORS. La web se sirve desde el mismo origen y no necesita configurar nada (CA-08.1). El móvil configura una sola dirección.

**D15. La red solo va hacia casa.** *Por qué:* R4 y RNF-1. El cliente solo conoce la dirección del proxy; no hay analítica, CDN ni fuentes remotas. En el servidor, `api` y `vision` no necesitan salida a Internet. RNF-1 se prueba en dos sitios:
- en Playwright: durante el análisis, la única petición va a `<servidor>/vision/detect`;
- en los tests de `vision`: la única salida va a `ollama`.

**D16. El móvil habla http con la red local.** *Por qué:* el servidor de casa no tiene certificado público. Se permite tráfico sin cifrar solo hacia direcciones locales (Android `usesCleartextTraffic` con `network_security_config`, iOS `NSAllowsLocalNetworking`).

**D17. Copia sin conexión en el dispositivo.** *Por qué:* CA-05.3 y CA-06.8, para el súper. El cliente guarda la última respuesta de `GET /api/plan` y de `/shopping-list` (AsyncStorage en el móvil, localStorage en la web). Sin conexión las muestra en solo lectura, con un aviso.

**D18. Compose para el servidor; el móvil se instala aparte.** *Por qué:* RNF-4. `docker compose up -d` levanta los cinco contenedores. La app móvil se instala con un build local de Expo, sin cuentas. Para desarrollo hay un `compose.dev.yml` con recarga en caliente de la API y la visión y el servidor de Vite, que se pide con `-f`. No se llama `compose.override.yml` porque Compose lo fusionaría solo con `docker compose up` y el servidor de casa arrancaría en modo de desarrollo. `vision` corre con el sistema de ficheros de solo lectura y sin volúmenes, así que la foto no tiene dónde escribirse (D12); `api`, `web` y `proxy` también son de solo lectura, salvo el volumen de la base y un `tmpfs`.

**D22. Versión publicada: web en GitHub Pages y API en Render, sin visión.** *Por qué:* para probar la app sin instalar nada (especificación 1.4). Es la misma API y la misma web, cambiando solo cómo se construyen:
- **API** (`services/api/Dockerfile.render`, contexto en la raíz de `recetario/`): lleva `data/` dentro, de root y de solo lectura (R1), y fija `RECETARIO_CORS_ORIGINS=https://tiza2codigo.github.io`. Con esa variable la API añade CORS solo para ese origen, sin credenciales; sin ella (el servidor de casa) no hay CORS (D14). Escucha en `$PORT`. La base va en el disco del contenedor, que en el plan gratuito no se conserva.
- **Web** (`vite build --mode pages`): `base: "./"` para servirse en `/programacion-claude-code/recetario/`, rutas con `#` porque GitHub Pages no devuelve `index.html` en las rutas de una subcarpeta, la API en `VITE_API_URL` (que sale de la variable del repositorio `RECETARIO_API_URL`) y sin servicio de visión: no se ofrece la foto y no se llama a `/vision` (`src/deployment.ts`).
- **Sin visión**, porque necesita Ollama con el modelo en local y no hay plan B en la nube (RNF-2).

### Idioma, nombres y datos de prueba

**D19. Dos catálogos de textos y nada de textos sueltos.** *Por qué:* R2 y HU-13. Todos los textos de pantalla salen de `packages/client/i18n/es.json` y `en.json`, con las mismas claves; ningún componente escribe un texto literal. Un test compara las claves de los dos ficheros (CA-13.5). El contenido del catálogo no pasa por i18n: se muestra tal como llega de `data/` (R1). El idioma se guarda en el dispositivo junto a la dirección del servidor (AsyncStorage o localStorage); por defecto se toma del sistema (`expo-localization` en el móvil, `navigator.language` en la web).

**D20. Nombres en inglés.** *Por qué:* regla de `CLAUDE.md`. Código, ficheros, rutas, tablas de SQLite, claves de i18n y ramas van en inglés; la documentación y los commits, en español. Las ramas siguen `task/<id>-<tema>` (`task/b1-catalog`, `task/w2-plan`). Los ids de la especificación (`HU-xx`, `CA-xx.y`) se mantienen tal cual en los nombres de los tests.

**D21. Datos de prueba sintéticos.** *Por qué:* regla de `CLAUDE.md`. Los tests y ejemplos solo usan recetas e ingredientes de `data/`, correos `@example.com` y direcciones `localhost`. Por eso:
- la dirección del servidor en los tests de los clientes es `http://localhost:8080`, y «No se encuentra el servidor» se prueba con un puerto cerrado de `localhost`;
- en los tests de `vision`, `OLLAMA_URL` apunta a `http://localhost:11434` y respx simula Ollama ahí;
- las imágenes de los tests se generan en el propio test (por ejemplo, unos bytes PNG creados en memoria); no hay fotos reales de neveras en el repositorio;
- las respuestas simuladas del modelo usan nombres de ingredientes de `data/ingredients.json`.

## 6. Pruebas

| Nivel | Herramienta | Qué cubre |
|---|---|---|
| Lógica | pytest en `services/api` | Todos los criterios de cálculo, con los ejemplos de la especificación como casos dorados |
| Visión | pytest + respx en `services/vision` | Salud, tiempos límite, que la imagen no se escribe, que solo se llama a Ollama |
| Infraestructura | pytest en `infra/tests` sobre `docker compose config` | Solo `proxy` publica puertos, `ollama` en una red `internal` y sin puertos, `data/` montado en solo lectura (RNF-4, RNF-5, D11) |
| Cliente | Vitest en `packages/client` | Formato en los dos idiomas, traducciones y paridad de claves es/en, idioma por defecto, stores, caché sin conexión |
| Pantallas | Vitest + Testing Library (web), Jest + RNTL (móvil) | Mensajes, confirmaciones y flujos de cada pantalla, con MSW, en español y en inglés |
| Extremo a extremo | Playwright contra Compose | Flujos principales, RNF-1, RNF-3 (parando `vision`), RNF-5 |

Un script (`scripts/traceability.py`) lista los `CA-xx.y` de la especificación que no aparecen en ningún test. Sin opciones, solo informa y termina bien; con `--strict`, falla si queda alguno. Mientras se construye (fases 0 a 2) se usa sin opciones, porque los criterios se van cubriendo tarea a tarea y no se hace commit con un test en rojo; desde T9 la CI lo ejecuta con `--strict`.

Antes de cada commit pasan todos los tests del repositorio (`uv run pytest` en `services/api`, `services/vision` e `infra`, y `pnpm -r test`). Un test no se marca como `skip` o `xfail` para poder hacer commit, y los stubs de T0 (`NotImplementedError`, `501`) no tienen tests que esperen el comportamiento final: esos tests llegan con la tarea que lo implementa.

## 7. Pendiente de confirmar

- **Nombres que no son del catálogo en los tests de CA-09.2.** Para probar que «lo que no corresponde a ningún ingrediente del catálogo se descarta», el modelo simulado tiene que devolver algún nombre que no esté en `data/`. La regla de datos de prueba no lo permite tal cual. Propuesta: permitir solo para eso un texto inventado que no sea un alimento (`not-an-ingredient`). Hasta que se confirme, B1 y V1 no escriben ese caso con textos inventados; `test_resolve.py` lo cubre con títulos de recetas de `data/` («Tortilla de patata»), que no son ingredientes.
- **Alergias añadidas con un plan ya hecho.** La especificación no dice qué pasa. Propuesta: el plan no cambia solo; la API marca las comidas que llevan un alérgeno y la pantalla propone cambiarlas.
