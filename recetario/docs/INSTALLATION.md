# Recetario IA — Instalación del servidor de casa

El servidor de casa es un ordenador de la red de casa con Docker. Arranca con un solo comando y no hace falta crear cuentas en ningún servicio (RNF-2, RNF-4).

## 1. Qué hace falta

- Docker Engine con el plugin Compose (`docker compose version`).
- Unos 8 GB de RAM libres y 3 GB de disco para el modelo de visión por defecto (`qwen3-vl:2b-instruct`).
- Opcional: una GPU NVIDIA con NVIDIA Container Toolkit instalado. Sin GPU funciona en CPU; una foto tarda unos 30–40 s (D13).

## 2. Arrancar

```sh
git clone <repositorio> recetario
cd recetario
docker compose up -d
```

La primera vez se construyen las imágenes de `web`, `api` y `vision`. Después se abre la web en `http://localhost:8080` (o en `http://<ip-del-servidor>:8080` desde otro dispositivo de la casa).

Comprobar que todo está en marcha:

```sh
docker compose ps                         # los cinco contenedores, «healthy»
curl http://localhost:8080/api/health     # {"status":"ok"}
curl http://localhost:8080/vision/health  # {"status":"ok","model":"qwen3-vl:2b-instruct"}
```

Si `/vision/health` devuelve `no-model`, falta el modelo (apartado 3). Todo lo demás funciona igual: catálogo, plan, compra y entrada manual de ingredientes (RNF-3).

## 3. El modelo de visión

Ollama corre en su propio contenedor, en una red interna sin salida a Internet y sin puertos publicados (RNF-5). Por eso no puede descargar el modelo por sí mismo. Hay dos formas de tenerlo:

**a) Descargarlo una vez en el volumen `ollama-models`:**

```sh
docker compose --profile setup run --rm ollama-pull
```

Es el único contenedor con salida a Internet, solo descarga el modelo y no arranca con `docker compose up`. Ollama ve el modelo nuevo sin reiniciar.

**b) Usar los modelos que ya tiene el Ollama del servidor.** En un fichero `.env` junto a `docker-compose.yml` (hay un ejemplo en `.env.example`):

```sh
OLLAMA_MODELS_DIR=/usr/share/ollama/.ollama/models
OLLAMA_MODELS_MODE=ro   # si la carpeta es de solo lectura para Docker
```

Después, `docker compose up -d`. El Ollama del servidor puede seguir instalado, pero la app no lo usa.

Para otro modelo, `VISION_MODEL=qwen2.5vl:7b` en `.env` (y descargarlo con `ollama-pull`, que usa la misma variable).

## 4. Opciones (`.env`)

| Variable | Por defecto | Para qué |
|---|---|---|
| `RECETARIO_PORT` | `8080` | Puerto de la red de casa |
| `VISION_MODEL` | `qwen3-vl:2b-instruct` | Modelo de visión de Ollama |
| `OLLAMA_MODELS_DIR` | volumen `ollama-models` | Dónde están los modelos (volumen con nombre o carpeta del servidor) |
| `OLLAMA_MODELS_MODE` | `rw` | `ro` si esa carpeta es de solo lectura |

## 5. GPU NVIDIA

Con NVIDIA Container Toolkit instalado:

```sh
docker compose -f docker-compose.yml -f compose.gpu.yml up -d
```

## 6. La app móvil

Se instala con un build local de Expo, sin cuentas (D18); ver `apps/mobile/README.md`. Al abrirla pide la dirección del servidor: `http://<ip-del-servidor>:8080`. La web no la pide, porque usa el servidor desde el que se abre (CA-08.1).

## 7. Cómo está montado

| Contenedor | Redes | Puertos | Notas |
|---|---|---|---|
| `proxy` (Caddy) | `app` | `8080` publicado | Única entrada: `/` → `web`, `/api` → `api`, `/vision` → `vision` |
| `web` (Caddy) | `app` | — | Web compilada de Vite |
| `api` (FastAPI) | `app` | — | `data/` en solo lectura; la casa en el volumen `api-db` |
| `vision` (FastAPI) | `app`, `ollama` | — | Sistema de ficheros de solo lectura: la foto solo está en memoria (CA-09.5) |
| `ollama` | `ollama` (interna) | — | Sin puertos ni salida; solo `vision` llega a él |

- El catálogo se reconstruye desde `data/` en cada arranque (R1). El plan, las preferencias y las alergias de la casa están en el volumen `api-db`.
- Ningún contenedor registra los accesos, así que la nevera y la foto no llegan a los logs (R4, R5).
- `docker compose down` para el servidor y conserva los datos de la casa y los modelos; `docker compose down -v` los borra.

## 8. Actualizar

```sh
git pull
docker compose up -d --build
```

## 9. Desarrollo

Con recarga en caliente de la API y la visión, y el servidor de Vite (con HMR) detrás del mismo proxy:

```sh
docker compose -f docker-compose.yml -f compose.dev.yml up -d --build
```

El servidor de Vite solo acepta `localhost` y direcciones IP; para entrar por un nombre de la red, añádelo a `server.allowedHosts` en `apps/web/vite.config.ts`.

No se llama `compose.override.yml` a propósito: Compose lo cargaría solo con `docker compose up` y el servidor de casa arrancaría en modo de desarrollo.

Tests de la infraestructura (sobre `docker compose config`, sin arrancar nada):

```sh
cd infra && uv run pytest
```
