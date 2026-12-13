# Recetario IA

Una app web y móvil que lee una foto de la nevera con un modelo de visión local, propone recetas, planifica la semana y genera la lista de la compra. Se instala en un servidor de casa; también hay una [versión publicada](#versión-publicada) para probarla, sin la foto.

Datos de ejemplo (sintéticos) en `data/`: recetas, ingredientes con su pasillo del súper y un plan semanal.

## Arrancar el servidor de casa

```sh
docker compose up -d
```

Levanta la web, la API con su base de datos, el servicio de visión y Ollama, y se abre en `http://localhost:8080`. El modelo de visión se descarga una vez con `docker compose --profile setup run --rm ollama-pull` o se toma de la carpeta de modelos de un Ollama que ya tengas. Todo, en [`docs/INSTALLATION.md`](docs/INSTALLATION.md).

## Versión publicada

Además del servidor de casa hay una versión publicada para probar la app sin instalar nada:

- **La web**, en GitHub Pages: `https://tiza2codigo.github.io/programacion-claude-code/recetario/`. La construye `.github/workflows/pages.yml` con `pnpm --filter @recetario/web build:pages`, junto a la web personal.
- **La API**, en Render (plan gratuito), con la imagen `services/api/Dockerfile.render`.

### Qué cambia respecto al servidor de casa

- **No hay foto de la nevera.** El servicio de visión necesita Ollama con el modelo en local, y eso no cabe en un servicio gratuito (ni se quiere una API de visión en la nube, RNF-2). La web publicada no ofrece la foto ni llama nunca a `/vision`: en la pantalla de la nevera se escriben los ingredientes a mano, con el mismo buscador del catálogo, y lo demás funciona igual (RNF-3).
- **Es pública y sin cuentas.** Cualquiera puede usar la API, y el plan y las alergias «de la casa» son los mismos para todo el que la abra: si alguien marca una alergia o cambia el plan, lo ven los demás (gana el último cambio, R6). Solo hay datos de ejemplo de `data/`; la nevera sigue sin guardarse (R5) y la API no registra las peticiones.
- **Se borra sola.** En el plan gratuito de Render el disco no se conserva: al reiniciar o desplegar, el catálogo se reconstruye desde `data/` y el plan y las alergias empiezan vacíos. Además, el servicio se duerme si no se usa y la primera petición tarda alrededor de un minuto.
- **CORS.** La API solo deja leer sus respuestas al navegador desde `https://tiza2codigo.github.io` (`RECETARIO_CORS_ORIGINS`, fijado en la imagen). Es una protección del navegador: no impide llamarla con `curl` ni desde otro programa. El servidor de casa no lo necesita, porque la web y la API comparten origen (D14).
- **Rutas con `#`.** La web publicada usa `…/recetario/#/plan`, porque GitHub Pages no sabe devolver `index.html` en las rutas de una subcarpeta.

### Crear el servicio en Render

1. *New → Web Service*, con este repositorio y la rama `main`.
2. *Language*: Docker. *Root Directory*: `recetario`. Dentro de ella, *Docker Build Context Directory*: `.` y *Dockerfile Path*: `services/api/Dockerfile.render`.
3. *Instance Type*: Free. *Health Check Path*: `/api/health`.
4. No hace falta ninguna variable de entorno: Render pone `PORT` y el resto va en la imagen.

Cuando Render dé la dirección del servicio (`https://<nombre>.onrender.com`), se guarda en GitHub en *Settings → Secrets and variables → Actions → Variables* como `RECETARIO_API_URL` (con `https://` y sin ruta) y se vuelve a lanzar el flujo `pages`. Mientras no exista la variable, el sitio se publica sin `/recetario/` y el flujo lo avisa.

Para construirla y probarla en local:

```sh
docker build -f services/api/Dockerfile.render -t recetario/api:render .
docker run --rm -p 8000:8000 recetario/api:render   # http://localhost:8000/api/health
```

## Integración continua

`.github/workflows/recetario.yml`, solo con cambios en `recetario/`: lint y tests de la API, de la visión y de la infraestructura; tipos y tests del cliente compartido, de la web y del móvil; build de la web (las dos versiones); empaquetado del móvil (`expo export`), que queda como artefacto; y la imagen de Render construida y arrancada, comprobando el catálogo, el CORS y que no puede escribir en `data/`.

## Documentación

- [`docs/SPECIFICATION.md`](docs/SPECIFICATION.md): qué hace la app.
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): cómo está hecha y por qué.
- [`docs/TASKS.md`](docs/TASKS.md): tareas y criterios.
- [`docs/INSTALLATION.md`](docs/INSTALLATION.md): instalación del servidor de casa.
