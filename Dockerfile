# syntax=docker/dockerfile:1.7
# Multi-target build for the monorepo:
#   docker build --target web     → Next.js standalone server
#   docker build --target migrate → one-shot SQL migrations + app role

FROM node:24-alpine AS base
RUN corepack enable
WORKDIR /repo

FROM base AS deps
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY apps/web/package.json apps/web/
COPY packages/db/package.json packages/db/
RUN --mount=type=cache,id=pnpm,target=/root/.local/share/pnpm/store pnpm install --frozen-lockfile

FROM deps AS build
COPY . .
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm --filter web build

FROM node:24-alpine AS web
WORKDIR /app
RUN apk upgrade --no-cache
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 PORT=3000 HOSTNAME=0.0.0.0 DATA_DIR=/data
RUN addgroup -S chain && adduser -S chain -G chain && mkdir -p /data && chown chain:chain /data
COPY --from=build --chown=chain:chain /repo/apps/web/.next/standalone ./
COPY --from=build --chown=chain:chain /repo/apps/web/.next/static ./apps/web/.next/static
COPY --from=build --chown=chain:chain /repo/apps/web/public ./apps/web/public
USER chain
EXPOSE 3000
CMD ["node", "apps/web/server.js"]

FROM node:24-alpine AS migrate
WORKDIR /app
RUN apk upgrade --no-cache && npm init -y >/dev/null && npm install --omit=dev --no-audit --no-fund pg@8.23.1 >/dev/null
USER node
COPY packages/db/migrations ./migrations
COPY packages/db/scripts ./scripts
ENV MIGRATIONS_DIR=/app/migrations
CMD ["node", "scripts/migrate.mjs"]
