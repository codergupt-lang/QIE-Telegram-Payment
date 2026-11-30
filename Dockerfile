# One image runs the bot, the Mini App API, the event listener and serves the Mini App.
FROM node:22-slim AS build
WORKDIR /app
ENV NEXT_TELEMETRY_DISABLED=1
RUN corepack enable && corepack prepare pnpm@10.28.0 --activate

COPY pnpm-lock.yaml pnpm-workspace.yaml package.json ./
COPY packages/shared/package.json packages/shared/
COPY apps/server/package.json apps/server/
COPY apps/miniapp/package.json apps/miniapp/
# The contracts package (Hardhat) isn't needed at runtime; its ABIs are committed in packages/shared.
RUN pnpm install --frozen-lockfile --filter "@qiepay/server..." --filter "@qiepay/miniapp..."

COPY packages/shared packages/shared
COPY apps/server apps/server
COPY apps/miniapp apps/miniapp
RUN pnpm --filter @qiepay/shared build \
 && pnpm --filter @qiepay/miniapp build \
 && pnpm --filter @qiepay/server build

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build /app /app
WORKDIR /app/apps/server
EXPOSE 3000
CMD ["node", "dist/index.js"]
