# huddle-add: saves one song from a link into the music library. Build from the REPO ROOT:
#   docker build -f link-service/Dockerfile -t huddle-add .
FROM node:22.23.5-alpine3.23 AS build
WORKDIR /build
COPY src/library/subsonic.ts src/library/md5.ts src/library/
COPY src/sync/api.ts src/sync/
COPY src/add/api.ts src/add/
COPY link-service/package.json link-service/package-lock.json link-service/
RUN cd link-service && npm ci
COPY link-service/ link-service/
RUN cd link-service && npm run build

FROM node:22.23.5-alpine3.23
# Sites change often. When downloads start failing, raise this version and rebuild.
ARG YTDLP_VERSION=2026.11.23
RUN apk add --no-cache ffmpeg python3 py3-pip \
  && pip install --no-cache-dir --break-system-packages "yt-dlp[default]==${YTDLP_VERSION}"
ENV NODE_ENV=production MUSIC_DIR=/music
WORKDIR /app
COPY --from=build /build/link-service/dist ./dist
RUN mkdir -p /music && chown node:node /music
USER node
EXPOSE 4535
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4535)+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "dist/link-service/src/index.js"]
