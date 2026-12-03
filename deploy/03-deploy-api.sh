#!/usr/bin/env bash
# Build the FastAPI container and deploy it to Cloud Run.
set -euo pipefail
source "$(dirname "$0")/00-config.sh"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"

for s in "${MONGO_SECRET}" "${JWT_SECRET}"; do
  gcloud secrets describe "${s}" >/dev/null 2>&1 || { echo "❌ Secret '${s}' missing: run ./deploy/02-create-secrets.sh"; exit 1; }
done

IMAGE="${IMAGE_BASE}/api:${TAG}"
build_and_push "${ROOT}/backend" "${IMAGE}"

# Keep the CORS origin pointing at the web app once it exists.
WEB_URL="$(service_url "${WEB_SERVICE}")"
FRONTEND_ORIGIN="${WEB_URL:-http://localhost:3000}"

step "Deploying ${API_SERVICE} to Cloud Run (${REGION})"
# Flags worth reading:
#   --min-instances 0     scales to zero: no traffic, no bill
#   --max-instances       can never run away with your credit
#   --service-account     runs as ea-runtime (least privilege)
#   --set-secrets         Atlas string + JWT key injected from Secret Manager
#   --add-volume          the uploads bucket appears as the folder /mnt/uploads
gcloud run deploy "${API_SERVICE}" \
  --image "${IMAGE}" \
  --region "${REGION}" \
  --service-account "${RUNTIME_SA}" \
  --allow-unauthenticated \
  --port 8080 \
  --cpu 1 --memory 512Mi \
  --concurrency 80 \
  --min-instances 0 --max-instances "${MAX_INSTANCES}" \
  --cpu-throttling \
  --timeout 60 \
  --execution-environment gen2 \
  --set-secrets "MONGODB_URI=${MONGO_SECRET}:latest,JWT_SECRET_KEY=${JWT_SECRET}:latest" \
  --set-env-vars "COOKIE_SECURE=true,UPLOAD_DIR=/mnt/uploads,FRONTEND_ORIGIN=${FRONTEND_ORIGIN}" \
  --clear-volumes \
  --add-volume "name=uploads,type=cloud-storage,bucket=${BUCKET},mount-path=/mnt/uploads,mount-options=uid=${APP_UID};gid=${APP_UID}" \
  --labels app=expert-assistant,tier=api \
  --quiet

API_URL="$(service_url "${API_SERVICE}")"
step "Health check (the API pings MongoDB Atlas)"
curl -fsS --retry 3 --retry-delay 3 "${API_URL}/api/health" && echo
ok "API live at ${API_URL}   (interactive docs: ${API_URL}/docs)"
printf '\nNext: ./deploy/04-deploy-web.sh\n'
