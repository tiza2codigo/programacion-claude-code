FROM ghcr.io/astral-sh/uv:python3.14-bookworm-slim

WORKDIR /app
ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=0

# Dependencias primero, para aprovechar la caché de capas
COPY pyproject.toml uv.lock .python-version ./
RUN uv sync --locked --no-dev --no-install-project

COPY . .
RUN uv sync --locked --no-dev

RUN useradd --system --uid 1000 tablero \
    && mkdir /app/data \
    && chown tablero /app/data
USER tablero

ENV PATH="/app/.venv/bin:$PATH" \
    DATABASE_URL=sqlite:////app/data/tablero.db
VOLUME /app/data
EXPOSE 8000

# Un solo proceso: las conexiones WebSocket se guardan en memoria
CMD ["sh", "-c", "alembic upgrade head && exec fastapi run src/api/main.py --port 8000"]
