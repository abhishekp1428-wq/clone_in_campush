# Production image for the Campus Crush API (Python 3.11.9, FastAPI, Uvicorn).
# Build:  docker build -t campus-crush-api ./backend
# Run:    configuration comes only from environment variables / secrets at runtime.

# Pinned to the exact image (the digest); Dependabot proposes patch updates.
# Python itself stays 3.11.9, the version pyproject.toml, uv.lock and CI pin:
# the build below installs into /usr/local/bin/python3.11 with downloads off,
# so another Python here fails the build (as 3.15 did, from Dependabot's #7).
FROM python:3.11.18-slim@sha256:7032841967d07aa3353905945dc186901c89b6b319c61425f4439f677a4a8a34 AS build
ENV UV_COMPILE_BYTECODE=1 UV_LINK_MODE=copy UV_PYTHON_DOWNLOADS=never
COPY --from=ghcr.io/astral-sh/uv:0.11.6@sha256:b1e699368d24c57cda93c338a57a8c5a119009ba809305cc8e86986d4a006754 /uv /usr/local/bin/uv
WORKDIR /srv
COPY pyproject.toml uv.lock .python-version ./
RUN uv sync --frozen --no-dev --no-install-project --python /usr/local/bin/python3.11

FROM python:3.11.18-slim@sha256:7032841967d07aa3353905945dc186901c89b6b319c61425f4439f677a4a8a34 AS runtime
ENV PYTHONDONTWRITEBYTECODE=1 PYTHONUNBUFFERED=1 PATH="/srv/.venv/bin:$PATH"
# MediaPipe imports matplotlib, which wants a writable cache; the home is read-only.
ENV MPLCONFIGDIR=/tmp/matplotlib
# MediaPipe (the human check's face model) links the EGL and GLES libraries
# even when it runs on the CPU, as it does here; nothing else in it needs a GPU.
RUN apt-get update \
    && apt-get install --yes --no-install-recommends libegl1 libgles2 \
    && rm -rf /var/lib/apt/lists/*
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
# dodged). See docs/03-engineering/build-phases/phase-04/SECURITY.md.
ENV FORWARDED_ALLOW_IPS=127.0.0.1
ENTRYPOINT ["/srv/docker-entrypoint.sh"]
# Uvicorn stops accepting connections on SIGTERM and waits for in-flight requests.
CMD ["uvicorn", "app.main:create_app", "--factory", "--host", "0.0.0.0", "--port", "8000", \
     "--proxy-headers", "--no-server-header", \
     "--timeout-graceful-shutdown", "20"]
