FROM node:24-slim

WORKDIR /app
ENV NODE_ENV=production
ENV STUDIO_HOST=0.0.0.0
ENV STUDIO_LOCAL_ORIGIN=http://localhost:8767

COPY build.mjs build.mjs
COPY Lucide-LICENSE.txt Manrope-LICENSE.txt fflate-LICENSE.txt ./
COPY dist dist
COPY src src
COPY server server

EXPOSE 8767

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://localhost:8767/api/health',{headers:{Host:'localhost:8767'}}).then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))"

CMD ["node","server/main.mjs","8"]
