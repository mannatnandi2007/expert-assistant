# ---------- Expert Assistant web image (Next.js, multi-stage) ----------
# Stage 1 installs deps, stage 2 builds, stage 3 ships only the standalone
# server. Node dev dependencies and source never reach production.

FROM node:22-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

FROM node:22-alpine AS build
WORKDIR /app
COPY --from=deps /app/node_modules ./node_modules
COPY . .
# The API URL is baked into the build (next.config.ts rewrites /api/* to it).
ARG BACKEND_URL=http://localhost:8000
ENV BACKEND_URL=${BACKEND_URL} \
    NEXT_TELEMETRY_DISABLED=1
RUN npm run build

FROM node:22-alpine AS run
WORKDIR /app
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    PORT=8080 \
    HOSTNAME=0.0.0.0
COPY --from=build --chown=node:node /app/public ./public
COPY --from=build --chown=node:node /app/.next/standalone ./
COPY --from=build --chown=node:node /app/.next/static ./.next/static
# Never run as root
USER node
EXPOSE 8080
CMD ["node", "server.js"]
