# syntax=docker/dockerfile:1.7
# One image: API + built configurator, panel and embed.js (served by the API).

FROM node:22-bookworm-slim AS build
ENV PNPM_HOME=/pnpm PATH=/pnpm:$PATH CI=1
RUN corepack enable
WORKDIR /src
COPY pnpm-lock.yaml pnpm-workspace.yaml package.json .npmrc ./
COPY apps/api/package.json apps/api/
COPY apps/configurator/package.json apps/configurator/
COPY apps/panel/package.json apps/panel/
COPY apps/site/package.json apps/site/
COPY packages/shared/package.json packages/shared/
COPY packages/pricing/package.json packages/pricing/
COPY packages/garage-model/package.json packages/garage-model/
COPY packages/embed/package.json packages/embed/
RUN --mount=type=cache,id=pnpm,target=/pnpm/store pnpm install --frozen-lockfile
COPY . .
RUN pnpm --filter @garage/api build \
 && pnpm --filter @garage/configurator build \
 && pnpm --filter @garage/panel build \
 && pnpm --filter @garage/site build \
 && pnpm --filter @garage/embed build
RUN --mount=type=cache,id=pnpm,target=/pnpm/store \
    pnpm --filter @garage/api deploy --legacy --prod /out \
 && mkdir -p /out/static \
 && cp -r apps/api/dist apps/api/drizzle /out/ \
 && cp -r apps/configurator/dist /out/static/configurator \
 && cp -r apps/panel/dist /out/static/panel \
 && cp -r apps/site/dist /out/static/site \
 && cp packages/embed/dist/embed.js /out/static/embed.js

FROM node:22-bookworm-slim
ENV NODE_ENV=production HOST=0.0.0.0 PORT=8710 STATIC_DIR=/app/static UPLOAD_DIR=/data/uploads
WORKDIR /app
COPY --from=build --chown=node:node /out /app
RUN mkdir -p /data/uploads && chown -R node:node /data
USER node
EXPOSE 8710
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8710/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["node", "--enable-source-maps", "dist/server.js"]
