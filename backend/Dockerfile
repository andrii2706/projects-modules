FROM node:22-alpine AS build
WORKDIR /app
COPY package*.json ./
# the asn1.js of the KEP check (the fork jkurwa needs) — a tarball in the repository, no git at install time
COPY vendor ./vendor
RUN npm ci --legacy-peer-deps
COPY . .
RUN npm run build && npm prune --omit=dev --legacy-peer-deps

FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
# the font of the PDF reports (Cyrillic)
COPY --from=build /app/assets ./assets
COPY package.json ./
USER node
EXPOSE 3000
# Migrations: locally/docker compose — at startup (DB_MIGRATIONS_RUN=true); in production — a job before the deployment
CMD ["node", "dist/main.js"]
