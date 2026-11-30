# Multi-stage Dockerfile para el backend NestJS (contexto: raíz del monorepo)
FROM node:24-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/backend/package.json apps/backend/
COPY apps/frontend/package.json apps/frontend/
COPY apps/frontend/ovenbird-react-1.0.0.tgz apps/frontend/

RUN npm ci --workspace=backend --include-workspace-root

COPY apps/backend apps/backend
RUN npm run build --workspace=backend

FROM node:24-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV PORT=3001

COPY package.json package-lock.json ./
COPY apps/backend/package.json apps/backend/
COPY apps/frontend/package.json apps/frontend/
COPY apps/frontend/ovenbird-react-1.0.0.tgz apps/frontend/

RUN npm ci --omit=dev --workspace=backend --include-workspace-root

COPY --from=builder /app/apps/backend/dist apps/backend/dist

WORKDIR /app/apps/backend
EXPOSE 3001

CMD ["node", "dist/main.js"]
