#!/usr/bin/env bash
# Images build karke ECR par push karta hai. Use: ./scripts/build-push.sh v1
set -euo pipefail
cd "$(dirname "$0")/.."
TAG=${1:?Tag do, jaise: ./scripts/build-push.sh v1}
REGION=${REGION:-ap-south-1}
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
REGISTRY=${ACCOUNT_ID}.dkr.ecr.${REGION}.amazonaws.com

aws ecr get-login-password --region "$REGION" | docker login --username AWS --password-stdin "$REGISTRY"

for svc in backend frontend; do
  repo=todo-$svc
  aws ecr describe-repositories --repository-names "$repo" --region "$REGION" >/dev/null 2>&1 ||
    aws ecr create-repository --repository-name "$repo" --region "$REGION" \
      --image-scanning-configuration scanOnPush=true >/dev/null
  # linux/amd64: Mac M1/M2 par build karke bhi t3 nodes par chalega
  docker build --platform linux/amd64 --build-arg APP_VERSION="$TAG" \
    -t "$REGISTRY/$repo:$TAG" "app/$svc"
  docker push "$REGISTRY/$repo:$TAG"
done

# kustomization.yaml mein image naam aur tag update karo
sed -i.bak \
  -e "s#newName: .*/todo-backend#newName: $REGISTRY/todo-backend#" \
  -e "s#newName: .*/todo-frontend#newName: $REGISTRY/todo-frontend#" \
  -e "s#newTag: .*#newTag: $TAG#" k8s/app/kustomization.yaml
rm -f k8s/app/kustomization.yaml.bak
echo "Done. Ab chalao: kubectl apply -k k8s/app"
