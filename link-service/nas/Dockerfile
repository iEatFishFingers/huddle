# Put this file, named Dockerfile, in the UGOS project folder next to the compose YAML.
# To update the app code or yt-dlp, rebuild without cache.
FROM node:22.23.5-alpine3.23 AS build
ADD https://github.com/iEatFishFingers/huddle/archive/refs/heads/feature/add-from-link.tar.gz /tmp/src.tar.gz
RUN mkdir /build && tar -xzf /tmp/src.tar.gz -C /build --strip-components=1
WORKDIR /build/link-service
RUN npm ci && npm run build

FROM node:22.23.5-alpine3.23
RUN apk add --no-cache ffmpeg python3 py3-pip && pip install --no-cache-dir --break-system-packages "yt-dlp[default]==2026.11.23"
ENV NODE_ENV=production MUSIC_DIR=/music
WORKDIR /app
COPY --from=build /build/link-service/dist ./dist
RUN mkdir -p /music && chown node:node /music
USER node
CMD ["node", "dist/link-service/src/index.js"]
