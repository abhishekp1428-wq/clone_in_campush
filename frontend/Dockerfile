# Multi-stage production build for Campus Crush Frontend (Vite + React)
FROM node:22-alpine AS build
WORKDIR /app

# Install dependencies first for layer caching
COPY package.json package-lock.json ./
RUN npm ci

# Copy application source code and build production bundle
COPY . ./
RUN npm run build

# Lightweight Nginx runtime image
FROM nginx:alpine AS runtime
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf /etc/nginx/conf.d/default.conf

EXPOSE 80
CMD ["nginx", "-g", "daemon off;"]
