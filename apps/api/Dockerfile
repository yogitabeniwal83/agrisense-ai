FROM node:22-alpine
WORKDIR /workspace
RUN corepack enable
COPY . .
RUN pnpm install --frozen-lockfile
RUN pnpm --filter @agrisense/api prisma:generate
EXPOSE 4000
CMD ["pnpm", "--filter", "@agrisense/api", "dev"]
