FROM node:20-alpine

WORKDIR /app

RUN corepack enable

COPY . .

RUN pnpm install --frozen-lockfile
RUN PORT=3000 BASE_PATH=/bv-os/ pnpm --filter @workspace/bv-os run build \
    && pnpm --filter @workspace/bv-os-api run build

ENV NODE_ENV=production
ENV PORT=3000

EXPOSE 3000

CMD ["sh", "-c", "pnpm --filter @workspace/db exec drizzle-kit push --config ./drizzle.config.ts && pnpm --filter @workspace/bv-os-api start"]
