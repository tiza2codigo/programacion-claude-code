# Web compilada de React + Vite (D14). Imagen: recetario/web:local.
# Se construye desde la raíz del repositorio porque usa el paquete compartido packages/client.
#   docker build -f apps/web/Dockerfile .

FROM node:22-alpine AS build
RUN corepack enable
WORKDIR /repo
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages/client/package.json packages/client/
COPY apps/web/package.json apps/web/
# El móvil está en el lockfile; basta su package.json para que pnpm lo reconozca sin instalarlo.
COPY apps/mobile/package.json apps/mobile/
RUN pnpm install --frozen-lockfile --filter "@recetario/web..."
# Los mocks de packages/client leen data/ y entran en la comprobación de tipos; no llegan a dist.
COPY data data
COPY packages/client packages/client
COPY apps/web apps/web
RUN pnpm --filter @recetario/web build

FROM caddy:2-alpine
COPY infra/web.Caddyfile /etc/caddy/Caddyfile
COPY --from=build /repo/apps/web/dist /srv
EXPOSE 8080
