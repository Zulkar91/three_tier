#!/usr/bin/env bash
# Sab delete karta hai taaki AWS bill band ho. DATA bhi delete ho jayega.
set -euo pipefail
CLUSTER=${CLUSTER:-devops-lab}
REGION=${REGION:-ap-south-1}
read -rp "Cluster '$CLUSTER' aur uska data delete karna hai? 'yes' likho: " ok
[ "$ok" = yes ] || exit 1
aws eks update-kubeconfig --name "$CLUSTER" --region "$REGION"

# 1. Pehle Ingress: warna ALB bacha reh jata hai aur VPC delete atak jata hai
kubectl -n todo delete ingress --all --ignore-not-found --timeout=180s

# 2. App, PVC aur EBS volume (StorageClass Retain hai, isliye policy badalni padti hai)
for pv in $(kubectl get pv -o jsonpath='{range .items[?(@.spec.storageClassName=="gp3-retain")]}{.metadata.name}{"\n"}{end}'); do
  kubectl patch pv "$pv" -p '{"spec":{"persistentVolumeReclaimPolicy":"Delete"}}'
done
kubectl -n todo delete statefulset --all --ignore-not-found
kubectl -n todo delete pvc --all --ignore-not-found --timeout=180s
kubectl delete namespace todo --ignore-not-found
kubectl wait --for=delete pv --all --timeout=180s || echo "PV check karo: kubectl get pv"

# 3. Cluster aur ECR
eksctl delete cluster --name "$CLUSTER" --region "$REGION" --wait
for repo in todo-backend todo-frontend; do
  aws ecr delete-repository --repository-name "$repo" --region "$REGION" --force >/dev/null 2>&1 || true
done
echo "Ho gaya. AWS console mein EC2 > Volumes, Load Balancers, NAT Gateways aur Billing check karo."
