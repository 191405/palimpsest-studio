# Multi-stage production Dockerfile for PALIMPSEST Writing Studio (Node 22 + built-in SQLite)
FROM node:22-alpine AS web-builder
WORKDIR /app/web
COPY web/package*.json ./
RUN npm ci
COPY web/ ./
RUN npm run build

FROM node:22-alpine AS runtime
WORKDIR /app
ENV NODE_ENV=production
ENV HOST=0.0.0.0
ENV PORT=3000
ENV PALIMPSEST_DB=/data/palimpsest.sqlite

COPY package*.json ./
COPY server.js ./
COPY src/ ./src/
COPY --from=web-builder /app/web/dist ./web/dist

RUN mkdir -p /data && chown -R node:node /app /data
USER node

EXPOSE 3000
VOLUME ["/data"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3000/api/health || exit 1

CMD ["node", "server.js"]
