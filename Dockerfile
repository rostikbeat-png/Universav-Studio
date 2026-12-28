FROM node:24-slim AS compiler
WORKDIR /build
COPY package.json package-lock.json ./
RUN npm ci --ignore-scripts --no-audit --no-fund
COPY tsconfig.json tsconfig.server.json ./
COPY src/mix-plan.mjs src/
COPY src/core/*.ts src/core/
COPY server server
RUN node node_modules/typescript/bin/tsc -p tsconfig.server.json

FROM node:24-slim

WORKDIR /app
ENV NODE_ENV=production
ENV STUDIO_HOST=0.0.0.0
ENV STUDIO_DB_PATH=/data/studio-local.sqlite
ENV STUDIO_LOCAL_ORIGIN=http://localhost:8767

# The server reads dist/Studio.html at start and imports src/mix-plan.mjs and modules of src/core. All are required.
COPY dist/Studio.html dist/
COPY package.json ./
# tsc emits only the modules of src/core that the server imports.
COPY --from=compiler /build/.server-build/src/ src/
COPY --from=compiler /build/.server-build/server/ server/
COPY server/render_vst.py server/

RUN mkdir /data && chown node:node /data
USER node

EXPOSE 8767

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:8767/api/health').then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"

CMD ["node","server/main.js","8"]
