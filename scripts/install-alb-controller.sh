#!/usr/bin/env bash
# AWS Load Balancer Controller install karta hai (cluster banne ke baad ek baar)
set -euo pipefail
CLUSTER=${CLUSTER:-devops-lab}
REGION=${REGION:-ap-south-1}
LBC_VERSION=3.7.0
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
POLICY_NAME=AWSLoadBalancerControllerIAMPolicy-${LBC_VERSION//./-}
POLICY_ARN=arn:aws:iam::${ACCOUNT_ID}:policy/${POLICY_NAME}

# 1. IAM policy
if ! aws iam get-policy --policy-arn "$POLICY_ARN" >/dev/null 2>&1; then
  tmp=$(mktemp)
  curl -fsSL -o "$tmp" "https://raw.githubusercontent.com/kubernetes-sigs/aws-load-balancer-controller/v${LBC_VERSION}/docs/install/iam_policy.json"
  aws iam create-policy --policy-name "$POLICY_NAME" --policy-document "file://$tmp" >/dev/null
  rm -f "$tmp"
fi

# 2. ServiceAccount + IAM role (IRSA)
eksctl create iamserviceaccount \
  --cluster "$CLUSTER" --region "$REGION" \
  --namespace kube-system --name aws-load-balancer-controller \
  --attach-policy-arn "$POLICY_ARN" \
  --override-existing-serviceaccounts --approve

# 3. Helm chart
VPC_ID=$(aws eks describe-cluster --name "$CLUSTER" --region "$REGION" \
  --query cluster.resourcesVpcConfig.vpcId --output text)
helm repo add eks https://aws.github.io/eks-charts --force-update
helm upgrade --install aws-load-balancer-controller eks/aws-load-balancer-controller \
  --version "$LBC_VERSION" -n kube-system \
  --set clusterName="$CLUSTER" \
  --set region="$REGION" \
  --set vpcId="$VPC_ID" \
  --set serviceAccount.create=false \
  --set serviceAccount.name=aws-load-balancer-controller

kubectl -n kube-system rollout status deployment/aws-load-balancer-controller --timeout=180s
