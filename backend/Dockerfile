# Production image for the Campus Crush API (Python 3.11.9, FastAPI, Uvicorn).
# Build:  docker build -t campus-crush-api ./backend
# Run:    configuration comes only from environment variables / secrets at runtime.

FROM python:3.11.9-slim AS build
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never
COPY --from=ghcr.io/astral-sh/uv:0.11.6 /uv /usr/local/bin/uv
WORKDIR /srv
COPY pyproject.toml uv.lock .python-version ./
RUN uv sync --frozen --no-dev --no-install-project --python /usr/local/bin/python3.11

FROM python:3.11.9-slim AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PATH="/srv/.venv/bin:$PATH"
RUN groupadd --system app && useradd --system --gid app --home /srv app
WORKDIR /srv
COPY --from=build /srv/.venv /srv/.venv
COPY app ./app
COPY migrations ./migrations
COPY alembic.ini ./
COPY docker-entrypoint.sh ./
RUN chmod +x ./docker-entrypoint.sh
USER app
EXPOSE 8000
# X-Forwarded-For is only believed from these proxies. Deployments set it to the
# VPC CIDR the load balancer lives in (never "*": Uvicorn would then take the
# left-most entry, which the client controls, and per-IP rate limits could be
# dodged). See docs/production/phase-04/SECURITY.md.
ENV FORWARDED_ALLOW_IPS=127.0.0.1
ENTRYPOINT ["/srv/docker-entrypoint.sh"]
# Uvicorn stops accepting connections on SIGTERM and waits for in-flight requests.
CMD ["uvicorn", "app.main:create_app", "--factory", "--host", "0.0.0.0", "--port", "8000", \
     "--proxy-headers", "--no-server-header", \
     "--timeout-graceful-shutdown", "20"]
