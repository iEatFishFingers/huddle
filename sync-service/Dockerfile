# huddle-sync: mirrors family members' Spotify playlists into Navidrome.
# Build from the REPO ROOT (the service shares code with the app):
#   docker build -f sync-service/Dockerfile -t huddle-sync .

# ---- build: install dev tools, compile TypeScript ----
FROM node:22.23.5-alpine3.23 AS build
WORKDIR /build

# The service imports these three files from the app, so they keep their paths relative to sync-service/.
COPY src/library/subsonic.ts src/library/md5.ts src/library/
COPY src/sync/api.ts src/sync/

COPY sync-service/package.json sync-service/package-lock.json sync-service/
RUN cd sync-service && npm ci

COPY sync-service/ sync-service/
RUN cd sync-service && npm run build

# ---- runtime: compiled JavaScript only. The service has no runtime dependencies, so nothing is installed. ----
FROM node:22.23.5-alpine3.23
ENV NODE_ENV=production \
    DATA_DIR=/data
WORKDIR /app

COPY --from=build /build/sync-service/dist ./dist
COPY sync-service/package.json ./

# The state file lives here: mount a volume so it survives updates. Owned by the unprivileged `node` user (uid 1000).
RUN mkdir -p /data && chown node:node /data
VOLUME /data
USER node

EXPOSE 4534
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4534)+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"

CMD ["node", "dist/sync-service/src/index.js"]
