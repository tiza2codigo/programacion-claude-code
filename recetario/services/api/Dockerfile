# API del servidor de casa (D1, D4). Imagen: recetario/api:local.
# El catálogo se reconstruye en cada arranque desde /data (montado en solo lectura, R1) y la base
# de datos de la casa vive en el volumen /var/lib/recetario.

FROM python:3.12-slim AS build
RUN pip install --no-cache-dir "uv==0.13.15"
ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never \
    UV_PYTHON=/usr/local/bin/python3.12
WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev --no-install-project
COPY app ./app

FROM python:3.12-slim
RUN useradd --system --uid 10001 --no-create-home app \
    && mkdir -p /var/lib/recetario \
    && chown app /var/lib/recetario
COPY --from=build /app /app
ENV PATH=/app/.venv/bin:$PATH \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    RECETARIO_DATA_DIR=/data \
    RECETARIO_DB_PATH=/var/lib/recetario/recetario.db
WORKDIR /app
USER app
EXPOSE 8000
# Sin registro de accesos: la nevera viaja en la consulta de GET /api/recipes/{id} (D7, R5).
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--no-access-log"]
