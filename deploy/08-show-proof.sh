#!/usr/bin/env bash
# READ-ONLY. Shows the proof of everything the workshop created so far:
# a status line per item and a clickable Google Cloud Console link where you
# can SEE it yourself. Run it after any checkpoint, as often as you like.
# It changes nothing and never prints secret values.
set -uo pipefail
source "$(dirname "$0")/00-config.sh"

CON="https://console.cloud.google.com"
Q="?project=${PROJECT_ID}"
yes_() { printf '  \033[32m✔\033[0m %s\n' "$*"; }
no_()  { printf '  \033[33m·\033[0m %s\n' "$*"; }
see()  { printf '      see it: %s\n' "$*"; }
head_(){ printf '\n\033[1;34m%s\033[0m\n' "$*"; }

head_ "Checkpoint 0 · Project and billing  (project: ${PROJECT_ID}, region: ${REGION})"
see "${CON}/home/dashboard${Q}"
BA="$(gcloud billing projects describe "${PROJECT_ID}" --format='value(billingAccountName)' 2>/dev/null | sed 's|billingAccounts/||')"
BE="$(gcloud billing projects describe "${PROJECT_ID}" --format='value(billingEnabled)' 2>/dev/null)"
if [[ "${BE}" == "True" ]]; then
  yes_ "Billing linked to account ${BA}"
  see "${CON}/billing/linkedaccount${Q}   (which billing account)"
  see "${CON}/billing/${BA}/credits   (your \$5 credit and what is left)"
else
  no_ "Billing not linked yet → Checkpoint 0, step 4"
fi

head_ "Checkpoint 1 · MongoDB Atlas (outside Google Cloud)"
no_ "Not checkable from here. Open https://cloud.mongodb.com → Database → Cluster0 must say Active"
see "Atlas → Data Explorer (Browse Collections) → database expert_assistant → users / tasks / notes / events / documents"

head_ "Checkpoint 3 · APIs, registry, service accounts, bucket"
ENABLED="$(gcloud services list --enabled --format='value(config.name)' 2>/dev/null)"
N=0
for api in run artifactregistry cloudbuild secretmanager storage iam cloudresourcemanager billingbudgets logging; do
  grep -qx "${api}.googleapis.com" <<<"${ENABLED}" && N=$((N+1))
done
if (( N == 9 )); then yes_ "All 9 APIs enabled"; else no_ "${N}/9 APIs enabled → run ./deploy/01-setup-project.sh"; fi
see "${CON}/apis/dashboard${Q}"

if gcloud artifacts repositories describe "${REPO}" --location "${REGION}" >/dev/null 2>&1; then
  IMAGES="$(gcloud artifacts docker images list "${IMAGE_BASE}" --format='value(package)' 2>/dev/null | awk -F/ '{print $NF}' | sort -u | tr '\n' ' ')"
  yes_ "Artifact Registry '${REPO}' exists. Images: ${IMAGES:-none yet (they appear in Checkpoints 5 and 6)}"
else
  no_ "Artifact Registry '${REPO}' not created yet"
fi
see "${CON}/artifacts/docker/${PROJECT_ID}/${REGION}/${REPO}${Q}"

for sa in "${RUNTIME_SA}" "${WEB_SA}"; do
  if gcloud iam service-accounts describe "${sa}" >/dev/null 2>&1; then yes_ "Service account ${sa%%@*}"; else no_ "Service account ${sa%%@*} missing"; fi
done
see "${CON}/iam-admin/serviceaccounts${Q}"

if gcloud storage buckets describe "gs://${BUCKET}" >/dev/null 2>&1; then
  PAP="$(gcloud storage buckets describe "gs://${BUCKET}" --format='value(public_access_prevention)' 2>/dev/null)"
  FILES="$(gcloud storage ls "gs://${BUCKET}/**" 2>/dev/null | grep -c . || true)"
  yes_ "Bucket gs://${BUCKET} (public access prevention: ${PAP:-unknown}). Uploaded files: ${FILES}"
else
  no_ "Bucket gs://${BUCKET} not created yet"
fi
see "${CON}/storage/browser/${BUCKET}${Q}   (uploads appear as <user-id>/<file>)"

head_ "Checkpoint 4 · Secrets (values are never shown)"
for s in "${MONGO_SECRET}" "${JWT_SECRET}"; do
  if gcloud secrets describe "${s}" >/dev/null 2>&1; then
    V="$(gcloud secrets versions list "${s}" --filter='state=ENABLED' --format='value(name)' 2>/dev/null | grep -c . || true)"
    yes_ "Secret ${s}: ${V} active version(s)"
  else
    no_ "Secret ${s} missing → run ./deploy/02-create-secrets.sh"
  fi
done
see "${CON}/security/secret-manager${Q}   (Permissions tab: only ea-runtime can read)"

head_ "Checkpoints 5–7 · Cloud Run services"
for svc in "${API_SERVICE}" "${WEB_SERVICE}"; do
  URL="$(service_url "${svc}")"
  if [[ -n "${URL}" ]]; then
    REV="$(gcloud run services describe "${svc}" --region "${REGION}" --format='value(status.latestReadyRevisionName)' 2>/dev/null)"
    yes_ "${svc} live: ${URL}   (revision ${REV:-?})"
    [[ "${svc}" == "${API_SERVICE}" ]] && see "${URL}/api/health   and   ${URL}/docs"
    see "${CON}/run/detail/${REGION}/${svc}/metrics${Q}   (tabs: Metrics, Logs, Revisions, YAML)"
  else
    no_ "${svc} not deployed yet"
  fi
done
see "${CON}/run${Q}"

head_ "Checkpoint 8 · Budget"
if [[ -n "${BA}" ]] && gcloud billing budgets list --billing-account="${BA}" --format='value(displayName)' 2>/dev/null | grep -qx "expert-assistant-${PROJECT_ID}"; then
  yes_ "Budget expert-assistant-${PROJECT_ID} exists"
else
  no_ "No budget yet → ./deploy/06-budget-alert.sh"
fi
[[ -n "${BA}" ]] && see "${CON}/billing/${BA}/budgets" && see "${CON}/billing/${BA}/reports   (spend by service)"

head_ "Checkpoint 9 · Logs"
see "${CON}/logs/query${Q}"
printf '\nNothing was changed. Run this again after the next checkpoint.\n'
