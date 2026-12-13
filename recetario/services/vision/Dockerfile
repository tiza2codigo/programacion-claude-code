# Servicio de visión (D10, D12). Imagen: recetario/vision:local.
# La foto se lee en memoria y solo sale hacia Ollama; en Compose el contenedor es de solo lectura,
# así que no hay dónde escribirla (CA-09.5).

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
RUN useradd --system --uid 10001 --no-create-home app
COPY --from=build /app /app
ENV PATH=/app/.venv/bin:$PATH \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    OLLAMA_URL=http://ollama:11434
WORKDIR /app
USER app
EXPOSE 8001
# Sin registro de accesos: los cuerpos nunca se registran y las rutas no aportan nada (D12).
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8001", "--no-access-log"]
