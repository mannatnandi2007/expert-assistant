# ---------- Expert Assistant API image ----------
# Small, non-root Python image for Cloud Run.
FROM python:3.12-slim

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /app

# 1) Dependencies first: cached until requirements.txt changes
COPY requirements.txt .
RUN pip install -r requirements.txt

# 2) Then the code
COPY app ./app

# 3) Never run as root. uid 10001 must match the uploads bucket mount options
#    in deploy/03-deploy-api.sh (mount-options=uid=10001;gid=10001).
RUN useradd --create-home --uid 10001 appuser \
    && mkdir -p /app/uploads \
    && chown appuser:appuser /app/uploads
USER appuser

# Cloud Run passes the port in $PORT (8080)
ENV PORT=8080
EXPOSE 8080
CMD ["sh", "-c", "exec uvicorn app.main:app --host 0.0.0.0 --port ${PORT} --proxy-headers --forwarded-allow-ips='*'"]
