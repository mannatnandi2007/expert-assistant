#!/usr/bin/env bash
# Store the two secrets the API needs in Secret Manager, readable ONLY by the API:
#   mongodb-uri     your MongoDB Atlas connection string (you paste it, hidden)
#   jwt-secret-key  random key that signs login tokens (generated for you)
# Nothing is echoed, written to disk or committed to git.
#
# Re-run any time to replace the Atlas string. ROTATE_JWT=1 also makes a new
# signing key (this logs everyone out).
set -euo pipefail
source "$(dirname "$0")/00-config.sh"

# put_secret <name> : reads the value from stdin
put_secret() {
  local name="$1"
  if gcloud secrets describe "${name}" >/dev/null 2>&1; then
    gcloud secrets versions add "${name}" --data-file=- >/dev/null
    # Free tier = 6 active versions. Destroy everything but the newest.
    local v
    for v in $(gcloud secrets versions list "${name}" --filter='state=ENABLED' \
                 --sort-by='~createTime' --format='value(name)' | tail -n +2); do
      gcloud secrets versions destroy "${v##*/}" --secret="${name}" --quiet >/dev/null
    done
  else
    gcloud secrets create "${name}" --replication-policy=automatic --data-file=- >/dev/null
  fi
  gcloud secrets add-iam-policy-binding "${name}" \
    --member="serviceAccount:${RUNTIME_SA}" \
    --role="roles/secretmanager.secretAccessor" --quiet >/dev/null
}

step "MongoDB Atlas connection string"
echo "Atlas → your cluster → Connect → Drivers → copy the string, with <db_password> replaced."
echo "It looks like: mongodb+srv://USER:PASSWORD@cluster0.xxxxx.mongodb.net/?retryWrites=true&w=majority"
read -rsp "Paste it (input is hidden): " MONGO_URI; echo
MONGO_URI="${MONGO_URI//[[:space:]]/}"
if [[ "${MONGO_URI}" != mongodb* ]]; then
  echo "❌ That doesn't start with mongodb+srv:// — copy it again from Atlas."; exit 1
fi
if [[ "${MONGO_URI}" == *"<"* || "${MONGO_URI}" == *">"* ]]; then
  echo "❌ It still contains <...>. Replace <db_password> with your real database user password."; exit 1
fi
printf '%s' "${MONGO_URI}" | put_secret "${MONGO_SECRET}"
unset MONGO_URI
ok "Stored '${MONGO_SECRET}'"

step "Login token signing key"
if gcloud secrets describe "${JWT_SECRET}" >/dev/null 2>&1 && [[ "${ROTATE_JWT:-0}" != "1" ]]; then
  ok "'${JWT_SECRET}' already exists, keeping it (ROTATE_JWT=1 to replace)"
else
  openssl rand -hex 32 | tr -d '\n' | put_secret "${JWT_SECRET}"
  ok "Generated and stored '${JWT_SECRET}' (you never need to see it)"
fi

printf '\nNext: ./deploy/03-deploy-api.sh\n'
