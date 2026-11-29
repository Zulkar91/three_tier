#!/usr/bin/env bash
# Random passwords wala secret banata hai. Passwords Git mein kabhi nahi jaate.
set -euo pipefail
if kubectl -n todo get secret mongo-secret >/dev/null 2>&1; then
  echo "mongo-secret pehle se hai, kuch change nahi kiya."
  exit 0
fi
kubectl -n todo create secret generic mongo-secret \
  --from-literal=root-password="$(openssl rand -hex 16)" \
  --from-literal=app-password="$(openssl rand -hex 16)"
