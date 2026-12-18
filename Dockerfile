#
# Lumen LDAP Console — multi-arch image (linux/amd64, linux/arm64).
# No LDAP connection information is baked into the image: the login page starts
# blank and targets are entered manually. Optional defaults can be supplied at
# runtime via LDAP_* environment variables (see README / docker-compose.yml).
#
# Build (public network):
#   docker buildx build --platform linux/amd64,linux/arm64 -t lumen-ldap-console:latest .
# Behind a mirror, override NODE_IMAGE (e.g. --build-arg NODE_IMAGE=docker.m.daocloud.io/library/node:24-bookworm-slim).

ARG NODE_IMAGE=node:24-bookworm-slim

# ---- build stage: runs natively on the build host ($BUILDPLATFORM), not emulated ----
FROM --platform=$BUILDPLATFORM ${NODE_IMAGE} AS build
WORKDIR /build
ENV CI=true

COPY server/package.json server/package-lock.json ./server/
COPY web/package.json web/package-lock.json ./web/
RUN cd server && npm ci --no-audit --no-fund \
 && cd ../web && npm ci --no-audit --no-fund

COPY server/tsconfig.json ./server/tsconfig.json
COPY server/src ./server/src
COPY web/tsconfig.json web/vite.config.ts web/index.html ./web/
COPY web/src ./web/src
COPY web/public ./web/public

RUN cd server && npm run build && npm prune --omit=dev
RUN cd web && npm run build

# ---- runtime stage: per target architecture ----
FROM ${NODE_IMAGE} AS runtime
ARG APP_VERSION=1.2.4
LABEL org.opencontainers.image.title="Lumen LDAP Console" \
      org.opencontainers.image.description="Modern web console for manually connecting to and managing LDAP directories" \
      org.opencontainers.image.version="${APP_VERSION}"

ENV NODE_ENV=production \
    PORT=18080 \
    HOST=0.0.0.0 \
    AUDIT_FILE=/app/data/audit.jsonl \
    WEB_DIST=/app/web/dist

WORKDIR /app
COPY --from=build /build/server/package.json /build/server/package-lock.json ./server/
COPY --from=build /build/server/node_modules ./server/node_modules
COPY --from=build /build/server/dist ./server/dist
COPY --from=build /build/web/dist ./web/dist

RUN mkdir -p /app/data && chown -R node:node /app
USER node
EXPOSE 18080
VOLUME ["/app/data"]

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:' + (process.env.PORT || 18080) + '/api/health').then((r) => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"

CMD ["node", "server/dist/index.js"]
