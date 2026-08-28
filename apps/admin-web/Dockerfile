FROM node:22-alpine
WORKDIR /workspace
RUN corepack enable
COPY . .
RUN pnpm install --frozen-lockfile
EXPOSE 3002
CMD ["pnpm", "--filter", "@agrisense/admin-web", "dev"]
