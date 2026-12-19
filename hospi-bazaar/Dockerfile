FROM node:22-bookworm-slim AS web
WORKDIR /build
COPY client/package*.json ./
RUN npm ci --no-audit --no-fund
COPY client/ ./
RUN npm run build

FROM node:22-bookworm-slim
WORKDIR /app
COPY package*.json ./
COPY server/package*.json ./server/
RUN npm ci --omit=dev --no-audit --no-fund && npm --prefix server ci --omit=dev --no-audit --no-fund
COPY db/migrate.js ./db/
COPY db/migrations/ ./db/migrations/
COPY server/src/ ./server/src/
COPY --from=web /build/dist/ ./client/dist/
ENV NODE_ENV=staging
USER node
EXPOSE 8080
CMD ["sh", "-c", "node -e \"require('./server/src/config')\" && node db/migrate.js && exec node server/src/index.js"]
