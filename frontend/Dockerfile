# Builds the web app. There is deliberately no runtime stage: in production
# Caddy serves the files directly — deploy/docker-compose.prod.yml runs this
# image's `publish` stage, copies /app/dist into a volume and exits — and local
# development uses the Vite dev server. Nothing serves the app from a container.
FROM node:26-alpine@sha256:6bd9ab43c0ec0190ca7b2d193906cb8b7edf6e7f4afa43ddeccd6452710bffb5 AS build
WORKDIR /app

# Dependencies first, so editing a component doesn't reinstall them.
COPY package.json package-lock.json ./
RUN npm ci

COPY . ./
# `npm run build` is `tsc -b && vite build`, so a type error fails the deploy
# instead of shipping. It type-checks the e2e project too, which is why
# .dockerignore keeps e2e/ in the build context.
RUN npm run build

# What the server keeps: the finished site and nothing else. Without this it would
# hold 1.2 GB of Node and node_modules to publish about 4 MB of files. BusyBox is
# here only for the `cp` the deployment runs.
FROM busybox:1.37@sha256:a7dbc319b1438115a207e11930dc4bb3e643dcb3ec0bdd694bb36cd8fad289ec AS publish
COPY --from=build /app/dist /app/dist
