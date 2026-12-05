# syntax=docker/dockerfile:1
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

# Install Python dependencies (uses requirements/base.txt; no separate prod.txt in repo)
COPY requirements/base.txt ./requirements/base.txt
RUN pip install --no-cache-dir -r requirements/base.txt

# Copy backend source
COPY . .

# Collect static assets at build time using safe dev settings
RUN DJANGO_ENV=dev python manage.py collectstatic --noinput

# Run as a non-root user
RUN addgroup --system heartloop \
    && adduser --system --ingroup heartloop --home /home/heartloop heartloop \
    && chown -R heartloop:heartloop /app

USER heartloop

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
    CMD python -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8000/health/', timeout=3)" || exit 1

CMD ["daphne", "-b", "0.0.0.0", "-p", "8000", "config.asgi:application"]
