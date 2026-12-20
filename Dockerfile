# Loadout Lens: production image. Settings come from the host's environment variables (see DEPLOY.md).
FROM node:24-slim AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run check && npm run build

FROM node:24-slim
WORKDIR /app
ENV NODE_ENV=production
# Reading Bungie's item data needs room: the first start after a game patch rebuilds it.
ENV NODE_OPTIONS=--max-old-space-size=1536
# Saved files (game data, Clarity copy, sign-ins) go here. Mount the host's persistent disk at /data.
ENV DATA_DIR=/data
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
COPY server ./server
COPY tsconfig.json ./
COPY docker-start.sh /usr/local/bin/loadout-start
RUN chmod 755 /usr/local/bin/loadout-start && mkdir -p /data && chown node:node /data
USER node
EXPOSE 8080
# Runs the app as "node" even when the host starts the container as root (see docker-start.sh).
ENTRYPOINT ["loadout-start"]
CMD ["npm", "start"]
