# Builds the web app. There is deliberately no runtime stage: in production
# Caddy serves the files directly — deploy/docker-compose.prod.yml runs this
# image's `build` stage, copies /app/dist into a volume and exits — and local
# development uses the Vite dev server. Nothing serves the app from a container.
FROM node:22-alpine AS build
WORKDIR /app

# Dependencies first, so editing a component doesn't reinstall them.
COPY package.json package-lock.json ./
RUN npm ci

COPY . ./
# `npm run build` is `tsc -b && vite build`, so a type error fails the deploy
# instead of shipping. It type-checks the e2e project too, which is why
# .dockerignore keeps e2e/ in the build context.
RUN npm run build
