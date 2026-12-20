FROM node:22-bookworm-slim AS dependencies
WORKDIR /app
RUN corepack enable
COPY package.json pnpm-lock.yaml ./

FROM dependencies AS build
RUN pnpm install --frozen-lockfile
COPY client/ client/
COPY shared/ shared/
RUN pnpm build

FROM dependencies AS production-dependencies
RUN pnpm install --frozen-lockfile --prod

FROM node:22-bookworm-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=production-dependencies /app/node_modules/ node_modules/
COPY --from=build /app/client/dist/ client/dist/
COPY server/ server/
COPY shared/ shared/
COPY db/ db/
USER node
EXPOSE 3000
CMD ["sh", "-c", "node server/scripts/migrate.js && exec node server/src/index.js"]
