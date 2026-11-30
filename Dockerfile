# syntax=docker/dockerfile:1
FROM node:22-bookworm-slim AS build
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-workspace.yaml ./
COPY packages/shared/package.json packages/shared/package.json
RUN pnpm install --no-frozen-lockfile
COPY . .
RUN pnpm build

FROM node:22-bookworm-slim
ENV NODE_ENV=production LOOP_HOST=0.0.0.0 LOOP_PORT=3000 LOOP_DB_PATH=/data/loop.sqlite LOOP_ARTIFACT_DIR=/data/artifacts
WORKDIR /app
RUN groupadd --system loop && useradd --system --gid loop --home /app loop && mkdir /data && chown loop:loop /data
COPY --from=build --chown=loop:loop /app/node_modules ./node_modules
COPY --from=build --chown=loop:loop /app/package.json ./package.json
COPY --from=build --chown=loop:loop /app/src ./src
COPY --from=build --chown=loop:loop /app/packages ./packages
COPY --from=build --chown=loop:loop /app/dist ./dist
USER loop
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 CMD node -e "fetch('http://127.0.0.1:3000/api/health').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"
CMD ["node", "--experimental-strip-types", "src/server.ts"]
