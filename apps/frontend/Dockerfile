# Multi-stage Dockerfile para el frontend Next.js (contexto: raíz del monorepo)
FROM node:24-alpine AS builder
WORKDIR /app

COPY package.json package-lock.json ./
COPY apps/backend/package.json apps/backend/
COPY apps/frontend/package.json apps/frontend/
COPY apps/frontend/ovenbird-react-1.0.0.tgz apps/frontend/

RUN npm ci --workspace=frontend --include-workspace-root

ARG NEXT_PUBLIC_OVENBIRD_URL=https://iotplatform.ovenbirdconsulting.com.ar
ARG NEXT_PUBLIC_PAIRING_CODES_PATH=/pairing-codes
ARG NEXT_PUBLIC_MOCK_MODE=false
ENV NEXT_PUBLIC_OVENBIRD_URL=$NEXT_PUBLIC_OVENBIRD_URL
ENV NEXT_PUBLIC_PAIRING_CODES_PATH=$NEXT_PUBLIC_PAIRING_CODES_PATH
ENV NEXT_PUBLIC_MOCK_MODE=$NEXT_PUBLIC_MOCK_MODE
ENV NEXT_TELEMETRY_DISABLED=1
ENV NEXT_IGNORE_INCORRECT_LOCKFILE=1

COPY apps/frontend apps/frontend
RUN npm run build --workspace=frontend

FROM node:24-alpine AS runner
WORKDIR /app

ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 nextjs

COPY --from=builder --chown=nextjs:nodejs /app/apps/frontend/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/apps/frontend/.next/static ./apps/frontend/.next/static
COPY --from=builder --chown=nextjs:nodejs /app/apps/frontend/public ./apps/frontend/public

USER nextjs

EXPOSE 3000

CMD ["node", "apps/frontend/server.js"]
