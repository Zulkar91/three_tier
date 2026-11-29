#!/usr/bin/env bash
# GitHub Actions ke liye IAM role banata hai. Use: ./scripts/setup-github-oidc.sh USERNAME/REPO
set -euo pipefail
GH_REPO=${1:?Use: $0 github-username/repo-name}
CLUSTER=${CLUSTER:-devops-lab}
REGION=${REGION:-ap-south-1}
ROLE=github-actions-todo-deploy
ACCOUNT_ID=$(aws sts get-caller-identity --query Account --output text)
PROVIDER=arn:aws:iam::${ACCOUNT_ID}:oidc-provider/token.actions.githubusercontent.com

aws iam get-open-id-connect-provider --open-id-connect-provider-arn "$PROVIDER" >/dev/null 2>&1 ||
  aws iam create-open-id-connect-provider \
    --url https://token.actions.githubusercontent.com --client-id-list sts.amazonaws.com >/dev/null

# Sirf is repo ki main branch ye role le sakti hai
# Naye GitHub repos mein "sub" claim mein numeric IDs bhi ho sakte hain (SUB_CLAIM se override karo)
SUB=${SUB_CLAIM:-repo:${GH_REPO}:ref:refs/heads/main}
trust=$(cat <<JSON
{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Federated":"$PROVIDER"},
"Action":"sts:AssumeRoleWithWebIdentity","Condition":{"StringEquals":{
"token.actions.githubusercontent.com:aud":"sts.amazonaws.com",
"token.actions.githubusercontent.com:sub":"$SUB"}}}]}
JSON
)
if aws iam get-role --role-name "$ROLE" >/dev/null 2>&1; then
  aws iam update-assume-role-policy --role-name "$ROLE" --policy-document "$trust"
else
  aws iam create-role --role-name "$ROLE" --assume-role-policy-document "$trust" >/dev/null
fi

policy=$(cat <<JSON
{"Version":"2012-10-17","Statement":[
{"Effect":"Allow","Action":"ecr:GetAuthorizationToken","Resource":"*"},
{"Effect":"Allow","Action":["ecr:BatchCheckLayerAvailability","ecr:BatchGetImage","ecr:GetDownloadUrlForLayer",
"ecr:InitiateLayerUpload","ecr:UploadLayerPart","ecr:CompleteLayerUpload","ecr:PutImage"],
"Resource":"arn:aws:ecr:${REGION}:${ACCOUNT_ID}:repository/todo-*"},
{"Effect":"Allow","Action":"eks:DescribeCluster","Resource":"arn:aws:eks:${REGION}:${ACCOUNT_ID}:cluster/${CLUSTER}"}]}
JSON
)
aws iam put-role-policy --role-name "$ROLE" --policy-name deploy --policy-document "$policy"

# Cluster ke andar permission: sirf "todo" namespace
ROLE_ARN=arn:aws:iam::${ACCOUNT_ID}:role/${ROLE}
aws eks describe-access-entry --cluster-name "$CLUSTER" --region "$REGION" --principal-arn "$ROLE_ARN" >/dev/null 2>&1 ||
  aws eks create-access-entry --cluster-name "$CLUSTER" --region "$REGION" --principal-arn "$ROLE_ARN" >/dev/null
aws eks associate-access-policy --cluster-name "$CLUSTER" --region "$REGION" --principal-arn "$ROLE_ARN" \
  --policy-arn arn:aws:eks::aws:cluster-access-policy/AmazonEKSAdminPolicy \
  --access-scope type=namespace,namespaces=todo >/dev/null

echo "GitHub repo > Settings > Secrets and variables > Actions > Variables mein add karo:"
echo "AWS_ROLE_ARN = $ROLE_ARN"
