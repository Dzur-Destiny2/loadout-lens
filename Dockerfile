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
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY --from=build /app/dist ./dist
COPY server ./server
COPY tsconfig.json ./
USER node
EXPOSE 8080
CMD ["npm", "start"]
