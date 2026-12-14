# Builds the web app. There is deliberately no runtime stage: in production
# Caddy serves the files directly — deploy/docker-compose.prod.yml runs this
# image's `publish` stage, copies /app/dist into a volume and exits — and local
# development uses the Vite dev server. Nothing serves the app from a container.
# Node 24, the version CI builds and tests with: the two move together.
FROM node:24-alpine@sha256:0b019592717d952c939500c73f855a8441f7b6d0b9ad4b4cdcaf086c7de477c4 AS build
WORKDIR /app

# Dependencies first, so editing a component doesn't reinstall them.
COPY package.json package-lock.json ./
RUN npm ci

COPY . ./
# The iOS app's link for the website's download button, from deploy/.env
# (IOS_DISTRIBUTION_URL). Read by Vite at build time; empty means "Coming soon".
ARG VITE_IOS_DISTRIBUTION_URL=""
ENV VITE_IOS_DISTRIBUTION_URL=$VITE_IOS_DISTRIBUTION_URL
# `npm run build` is `tsc -b && vite build`, so a type error fails the deploy
# instead of shipping. It type-checks the e2e project too, which is why
# .dockerignore keeps e2e/ in the build context.
RUN npm run build

# What the server keeps: the finished site and nothing else. Without this it would
# hold 1.2 GB of Node and node_modules to publish about 4 MB of files. BusyBox is
# here only for the `cp` the deployment runs.
FROM busybox:1.38@sha256:a46257e06c82ad85242d0d38077d0a52d9896389ca60a1a59d3463db586e5fa4 AS publish
COPY --from=build /app/dist /app/dist
