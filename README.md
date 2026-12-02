# 3-Tier Application on Amazon EKS (DevOps Practice Project)

A hands-on DevOps project demonstrating how to build, deploy, secure, monitor, and manage a three-tier application on Amazon Elastic Kubernetes Service (EKS).

## Architecture

```text
Internet
   |
   v
AWS Application Load Balancer (Ingress)
   |
   v
Frontend (Node.js :3000)
   |
   v
Backend (Node.js :5000)
   |
   v
MongoDB (:27017, EBS Persistent Volume)
```

## Project Structure

| Folder / File | Description |
|---|---|
| `app/frontend` | Web interface, `/api` proxy, Dockerfile, and tests |
| `app/backend` | REST API (add, list, delete), health checks, metrics, and tests |
| `k8s/bootstrap` | Namespace and StorageClass configuration (applied once by the administrator) |
| `k8s/app` | Deployments, StatefulSet, Services, Ingress, HPA, PDB, and NetworkPolicy |
| `k8s/monitoring` | Prometheus ServiceMonitor configuration |
| `eks/cluster.yaml` | EKS cluster configuration using eksctl |
| `scripts/` | Scripts for ALB Controller, ECR image push, secrets, GitHub OIDC, and cleanup |
| `.github/workflows` | GitHub Actions CI/CD pipeline |

---

## Important: Understand the AWS Costs Before Starting

Amazon EKS is not free.

In the Mumbai region (`ap-south-1`), the estimated cost for this setup, including the EKS control plane, 2 × `t3.medium` EC2 instances, NAT Gateway, Application Load Balancer, and EBS storage, is approximately **$0.25–$0.35 per hour**, or around **$6–$9 per day**.

Actual costs may vary. Always:

- Verify pricing using the [AWS Pricing Calculator](https://calculator.aws/).
- Configure billing alerts using AWS Budgets.
- Run `./scripts/cleanup.sh` after completing your practice sessions.

## Step 0: Install the Required Tools

Install the following tools before starting:

- Docker
- Git
- [AWS CLI v2](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html)
- [kubectl](https://kubernetes.io/docs/tasks/tools/) (version 1.35–1.37)
- [eksctl](https://eksctl.io/installation/) (latest version)
- [Helm](https://helm.sh/docs/intro/install/)

**Windows users:** Use WSL2 with Ubuntu.

Configure AWS credentials:

```bash
aws configure
# Alternatively, use AWS SSO:
aws sso login

# Verify your AWS identity and account:
aws sts get-caller-identity
```

Never use AWS root account access keys. Use an IAM user or IAM Identity Center with appropriate permissions.

Run all commands from the project's root directory.

## Step 1: Run the Application Locally

First, configure the environment variables:

```bash
cp .env.example .env
```

Update the passwords and other required values in `.env`.

Start the application:

```bash
docker compose up --build
```

Open your browser:

```text
http://localhost:3000
```

Test the application by adding and deleting data.

To stop the application:

```bash
docker compose down
```

To remove containers and persistent volumes:

```bash
docker compose down -v
```

**Troubleshooting:** If the MongoDB container crashes because of a kernel compatibility issue on newer Linux kernels or Docker Desktop versions, check:

```bash
docker compose logs mongo
```

For local practice, change the MongoDB image to `mongo:7.0`, then recreate the containers:

```bash
docker compose down -v
docker compose up --build
```

**Things to understand:**

- Why do we use multi-stage Docker builds?
- Why do we run containers using `USER 1000`?
- Why are health checks important when using `depends_on`?

## Step 2: Create the EKS Cluster

Cluster creation usually takes 15–25 minutes.

```bash
eksctl create cluster -f eks/cluster.yaml

kubectl get nodes -o wide
kubectl get pods -A
```

**Things to understand:**

Explore the following resources in the AWS Management Console:

- CloudFormation stacks
- VPC and subnets
- NAT Gateway
- EKS node groups
- EC2 instances

Note: Kubernetes and EKS version support changes over time. The current `eks/cluster.yaml` configuration uses Kubernetes version `1.36`.

## Step 3: Install AWS Load Balancer Controller

Run:

```bash
./scripts/install-alb-controller.sh
```

**Things to understand:**

- What is IRSA (IAM Roles for Service Accounts)?
- How can Kubernetes pods access AWS services without storing AWS access keys?
- How does the AWS Load Balancer Controller create an Application Load Balancer?

## Step 4: Build and Push Docker Images to Amazon ECR

Build and push the application images:

```bash
./scripts/build-push.sh v1
```

Check the image updates:

```bash
git diff k8s/app/kustomization.yaml
```

Note: Git must be initialized for the `git diff` command to show changes.

## Step 5: Deploy the Application to Kubernetes

Apply the bootstrap configuration:

```bash
kubectl apply -k k8s/bootstrap
```

Create the Kubernetes secrets:

```bash
./scripts/create-secret.sh
```

Deploy the application:

```bash
kubectl apply -k k8s/app
```

Watch the application pods:

```bash
kubectl -n todo get pods -w
```

Retrieve the Ingress address:

```bash
kubectl -n todo get ingress todo
```

The Application Load Balancer may take 2–5 minutes to become active.

Open the hostname displayed under `ADDRESS` in your browser using HTTP:

```text
http://<ALB-DNS-NAME>
```

## Step 6: Verify the Deployment

Verification is an essential habit for every DevOps engineer.

Check the Kubernetes resources:

```bash
kubectl -n todo get all,ingress,pvc,hpa,pdb,networkpolicy
```

Follow backend logs:

```bash
kubectl -n todo logs deploy/backend -f
```

Inspect the MongoDB pod:

```bash
kubectl -n todo describe pod mongo-0
```

Check EndpointSlices:

```bash
kubectl -n todo get endpointslices
```

Check recent Kubernetes events:

```bash
kubectl -n todo get events --sort-by=.lastTimestamp
```

## Step 7: Configure CI/CD Using GitHub Actions

### 1. Create a GitHub Repository

Create a repository on GitHub and push your project code.

The `.env` file should not be pushed because it is included in `.gitignore`.

### 2. Configure GitHub OIDC

Run:

```bash
./scripts/setup-github-oidc.sh USERNAME/REPO
```

### 3. Important: GitHub OIDC Subject Claim Changes

Repositories created after July 15, 2026, use numeric IDs in their OIDC token subject claims.

Retrieve the repository IDs using:

```text
https://api.github.com/repos/USERNAME/REPO
```

Look for:

- `owner.id`
- `id`

For private repositories, you can also use:

```bash
gh api repos/USERNAME/REPO
```

Configure the subject claim:

```bash
SUB_CLAIM='repo:USERNAME@OWNER_ID/REPO@REPO_ID:ref:refs/heads/main' \
./scripts/setup-github-oidc.sh USERNAME/REPO
```

### 4. Configure GitHub Actions Variables

The setup script will provide an `AWS_ROLE_ARN`.

Add this value to your GitHub repository:

**Settings → Secrets and variables → Actions → Variables**

Create the variable:

```text
AWS_ROLE_ARN
```

### 5. Run the CI/CD Pipeline

Push your changes to the `main` branch.

The pipeline automatically performs:

1. Application tests
2. Docker image build
3. Image push to Amazon ECR
4. Application deployment to Amazon EKS

**Important: Understanding Deployment Drift**

The pipeline uses the Git commit SHA as the Docker image tag.

After deployment, if you execute:

```bash
kubectl apply -k k8s/app
```

from your local machine, the previous image tag (`v1`) may be applied again.

This is known as **configuration drift**.

GitOps tools such as Argo CD help solve this problem by continuously synchronizing the cluster with the desired configuration stored in Git.

## Step 8: Hands-on Kubernetes Practice Labs

For every lab, first predict what will happen, execute the command, and then investigate the result.

### Lab 1: Self-Healing

Delete the backend pods:

```bash
kubectl -n todo delete pod -l app=backend
kubectl -n todo get pods -w
```

Observe how Kubernetes automatically creates replacement pods.

**Learn:** ReplicaSets, Deployments, and self-healing.

### Lab 2: Persistent Data

1. Add some data through the application.
2. Delete the MongoDB pod:

```bash
kubectl -n todo delete pod mongo-0
```

3. Wait for the replacement pod.
4. Check whether your data still exists.

**Learn:** StatefulSets, PersistentVolumeClaims, and persistent storage.

### Lab 3: Rolling Updates and Rollbacks

Change the frontend heading and build a new image:

```bash
./scripts/build-push.sh v2
kubectl apply -k k8s/app
```

Check the updated version on the application page.

View deployment history:

```bash
kubectl -n todo rollout history deploy/frontend
```

Rollback to the previous version:

```bash
kubectl -n todo rollout undo deploy/frontend
```

**Learn:** Rolling updates, deployment history, and rollbacks.

### Lab 4: Autoscaling with HPA

Generate application traffic:

```bash
kubectl -n todo run load --image=busybox:1.36 --restart=Never -- sh -c \
 'for i in $(seq 30); do (while true; do wget -qO- http://frontend/api/items >/dev/null; done) & done; wait'
```

Watch the backend HPA:

```bash
kubectl -n todo get hpa backend -w
```

Stop the load test:

```bash
kubectl -n todo delete pod load
```

**Learn:** Horizontal Pod Autoscaler and Kubernetes resource utilization.

### Lab 5: NetworkPolicy

The frontend should not be able to connect directly to MongoDB.

Test the MongoDB connection:

```bash
kubectl -n todo exec deploy/frontend -- nc -zv -w 3 mongo 27017
```

Expected result: Connection timeout or failure.

Test backend connectivity:

```bash
kubectl -n todo exec deploy/frontend -- wget -qO- http://backend:5000/readyz
```

Expected result: Successful response.

**Learn:** NetworkPolicies and Kubernetes network segmentation.

### Lab 6: Database Failure and Health Checks

Scale MongoDB down to zero replicas:

```bash
kubectl -n todo scale statefulset mongo --replicas=0
```

Observe why backend pods become `0/1 Ready` but are not necessarily restarted.

**Learn:** The difference between readiness probes and liveness probes.

Restore MongoDB:

```bash
kubectl -n todo scale statefulset mongo --replicas=1
```

### Lab 7: Kubernetes Node Maintenance

Drain a worker node:

```bash
kubectl drain <node-name> --ignore-daemonsets --delete-emptydir-data
```

Check pod distribution:

```bash
kubectl get pods -A -o wide
```

Restore the node to scheduling:

```bash
kubectl uncordon <node-name>
```

**Things to investigate:**

- What did the PodDisruptionBudget prevent?
- Why might `mongo-0` become Pending?
- Why does an EBS volume belong to a specific Availability Zone?

### Lab 8: MongoDB Backup and Restore

Create a database backup:

```bash
kubectl -n todo exec mongo-0 -- sh -c \
'mongodump -u root -p "$MONGO_INITDB_ROOT_PASSWORD" \
--authenticationDatabase admin --db tododb --archive' > backup.archive
```

Restore the database:

```bash
kubectl -n todo exec -i mongo-0 -- sh -c \
'mongorestore -u root -p "$MONGO_INITDB_ROOT_PASSWORD" \
--authenticationDatabase admin --drop --archive' < backup.archive
```

**Learn:** MongoDB backup, restore, and data recovery.

### Lab 9: Intentionally Break the Application and Troubleshoot

Intentionally introduce failures and investigate them.

Always use these commands during troubleshooting:

```bash
kubectl get pods
kubectl describe pod <pod-name>
kubectl logs <pod-name>
kubectl get events --sort-by=.lastTimestamp
```

To restore the original Kubernetes configuration:

```bash
kubectl apply -k k8s/app
```

| Failure Scenario | What You Will Learn |
|---|---|
| `kubectl -n todo set image deploy/backend backend=galat:v9` | ImagePullBackOff and how `maxUnavailable: 0` helps protect application availability |
| `kubectl -n todo set resources deploy/backend --limits=memory=20Mi --requests=memory=20Mi` | OOMKilled and CrashLoopBackOff |
| `kubectl -n todo set resources deploy/frontend --requests=cpu=10` | Pending pods and Kubernetes scheduling |
| `kubectl -n todo patch svc backend -p '{"spec":{"selector":{"app":"xyz"}}}'` | Empty endpoints and HTTP 502 errors |
| Change `MONGO_HOST` to an incorrect value in ConfigMap, apply it, and restart the backend | Why updating a ConfigMap does not automatically restart existing pods |

Note: After completing the `set image` lab, rerun the CI/CD pipeline if you are using GitHub Actions.

## Step 9: Install Prometheus and Grafana Monitoring

Add the Prometheus Community Helm repository:

```bash
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts

helm repo update
```

Install the kube-prometheus-stack:

```bash
helm upgrade --install monitoring \
prometheus-community/kube-prometheus-stack \
-n monitoring --create-namespace
```

Apply the Prometheus ServiceMonitor:

```bash
kubectl apply -f k8s/monitoring/servicemonitor.yaml
```

Retrieve the Grafana admin password:

```bash
kubectl -n monitoring get secret monitoring-grafana \
-o jsonpath='{.data.admin-password}' | base64 -d; echo
```

Forward the Grafana service port:

```bash
kubectl -n monitoring port-forward svc/monitoring-grafana 8080:80
```

Open Grafana:

```text
http://localhost:8080
```

Username:

```text
admin
```

Use the retrieved password to log in.

### Monitor HTTP Request Metrics

Open Grafana Explore and execute:

```promql
sum by (route, status) (
  rate(http_request_duration_seconds_count{namespace="todo"}[5m])
)
```

**Learn:** Prometheus, Grafana, ServiceMonitor, PromQL, and application observability.

If pods remain Pending because of insufficient cluster capacity, scale the node group:

```bash
eksctl scale nodegroup \
--cluster devops-lab \
--region ap-south-1 \
--name workers \
--nodes 3
```

## Step 10: Cleanup AWS Resources

**Important: Do not skip this step.**

Run:

```bash
./scripts/cleanup.sh
```

After cleanup, verify the following resources in the AWS Management Console:

- EC2 Volumes
- Load Balancers
- NAT Gateways
- CloudFormation stacks
- AWS Billing

Note: The ALB Controller IAM policy and GitHub IAM role may remain after cleanup. These IAM resources do not incur direct charges.

---

## Common Problems and Troubleshooting

| Problem | What to Check |
|---|---|
| Ingress does not have an ADDRESS | `kubectl -n kube-system logs deploy/aws-load-balancer-controller` |
| `mongo-0` remains Pending | `kubectl -n todo describe pvc`, EBS CSI driver pods, and StorageClass |
| Backend shows `0/1 Ready` | Check backend logs. If authentication fails, the Secret may have changed while the persistent volume still contains the old password |
| `exec format error` | The Docker image may have been built for the wrong architecture. Try `--platform linux/amd64` |
| CI/CD fails with `AssumeRoleWithWebIdentity` | Verify the `SUB_CLAIM` configuration from Step 7 |

---

## Why This Project Is Not Production-Ready Yet

This project is designed for DevOps learning and hands-on Kubernetes practice. Several improvements are required before using it in production.

### Future Improvements and Production Roadmap

1. **HTTPS:** Configure a domain, ACM certificate, and HTTPS Ingress annotations.
2. **MongoDB High Availability:** Currently, MongoDB runs with a single replica. Production should use a MongoDB replica set, an appropriate database operator, or MongoDB Atlas.
3. **Secrets Management:** Integrate AWS Secrets Manager with External Secrets Operator.
4. **Infrastructure as Code:** Use Terraform to provision the VPC, networking, and EKS infrastructure.
5. **GitOps:** Package the application using Helm and implement continuous deployment with Argo CD.
6. **Security and Observability:** Add image vulnerability scanning, centralized logging, alerting, Karpenter, and automated backups.
7. **Application Authentication:** The current application does not have login or authentication. Anyone who knows the application URL can add or delete data. Never store sensitive information in this application.

---

## Project Goals

By completing this project, you will gain practical experience with:

- Docker and multi-stage builds
- Amazon EKS and Kubernetes
- AWS IAM and IRSA
- Amazon ECR
- AWS Application Load Balancer Controller
- Kubernetes Deployments and StatefulSets
- Persistent Volumes and StorageClasses
- HPA and PDB
- Kubernetes NetworkPolicies
- GitHub Actions and CI/CD
- GitHub OIDC authentication
- Prometheus and Grafana
- Application troubleshooting and debugging
- Database backup and recovery
- AWS cost management

**This project is intended for hands-on DevOps practice, troubleshooting, and learning production-oriented Kubernetes concepts.**
