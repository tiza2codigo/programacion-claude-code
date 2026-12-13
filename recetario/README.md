# Recetario IA

Una app web y móvil que lee una foto de la nevera con un modelo de visión local, propone recetas, planifica la semana y genera la lista de la compra.

Datos de ejemplo (sintéticos) en `data/`: recetas, ingredientes con su pasillo del súper y un plan semanal.

## Arrancar el servidor de casa

```sh
docker compose up -d
```

Levanta la web, la API con su base de datos, el servicio de visión y Ollama, y se abre en `http://localhost:8080`. El modelo de visión se descarga una vez con `docker compose --profile setup run --rm ollama-pull` o se toma de la carpeta de modelos de un Ollama que ya tengas. Todo, en [`docs/INSTALLATION.md`](docs/INSTALLATION.md).

## Documentación

- [`docs/SPECIFICATION.md`](docs/SPECIFICATION.md): qué hace la app.
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): cómo está hecha y por qué.
- [`docs/TASKS.md`](docs/TASKS.md): tareas y criterios.
- [`docs/INSTALLATION.md`](docs/INSTALLATION.md): instalación del servidor de casa.
