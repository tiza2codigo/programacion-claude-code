# Tablero

Tablero de tareas con tres columnas (Por hacer, En curso, Hecho).

- `web/`: Vite + React + Tailwind CSS
- `api/`: FastAPI + SQLModel (SQLite) + Alembic, gestionado con uv
- `tasks.json` y `users.json`: datos de prueba

Requisitos: Node 22+, [uv](https://docs.astral.sh/uv/).

## Arrancar

```sh
# API (puerto 8000)
cd api
uv sync
uv run python -m api.seed        # migraciones + datos de prueba (añade --new para empezar de cero)
uv run fastapi dev src/api/main.py

# Web (puerto 5173), en otra terminal
cd web
npm install
npm run dev
```

Abre http://localhost:5173 y entra con `leo`, `ana`, `noa` o `biel` (contraseña `cambiame123`),
o crea una cuenta nueva. La web llama a la API a través del proxy de Vite (`/api` → `:8000`).

Solo para migrar sin cargar datos: `uv run alembic upgrade head`.
La base de datos es `api/tablero.db` (se puede cambiar con `DATABASE_URL`).

## Tiempo real

Las tarjetas se arrastran entre columnas y dentro de ellas (el botón «→» sigue
sirviendo con teclado). Cada navegador abre un WebSocket en `/ws` (`/api/ws` a través
del proxy) y la API avisa a todos cuando una tarea se crea, se mueve o se borra:

- `{"type": "tasks.upserted", "tasks": [...]}`: tareas nuevas o que han cambiado de
  columna o de posición.
- `{"type": "task.deleted", "id": 12, "version": 3}`

Cada tarea tiene una `version` que sube con cada cambio, y las escrituras se aplican de
una en una. Si dos personas mueven la misma tarjeta a la vez, gana el último movimiento
que aplica el servidor: los navegadores se quedan siempre con la versión más alta, así
que todos acaban viendo lo mismo que hay en la base de datos aunque los eventos lleguen
desordenados. Al reconectarse, la web vuelve a pedir la lista completa.

El WebSocket exige la cookie de sesión y que el `Origin` coincida con el host. Las
conexiones se guardan en memoria, así que la API tiene que correr en **un solo
proceso** (como con `fastapi dev` y `fastapi run` por defecto).

## Pruebas

```sh
# API
cd api
uv run pytest

# Extremo a extremo (Chromium)
cd web
npx playwright install --with-deps chromium   # solo la primera vez
npm run test:e2e
```

Playwright arranca por su cuenta la API (puerto 8001, con una base de datos de pruebas nueva
en el directorio temporal) y la web (puerto 5174), así que no hace falta tener nada abierto.
