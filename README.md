# 3-Tier App on Amazon EKS (DevOps Practice Project)

```
Internet → ALB (Ingress) → Frontend (Node.js :3000) → Backend (Node.js :5000) → MongoDB (:27017, EBS volume)
```

| Folder | Kya hai |
|---|---|
| `app/frontend` | Web page + `/api` proxy, Dockerfile, test |
| `app/backend` | REST API (add, list, delete), health checks, metrics, tests |
| `k8s/bootstrap` | Namespace, StorageClass (admin ek baar apply karta hai) |
| `k8s/app` | Deployments, StatefulSet, Services, Ingress, HPA, PDB, NetworkPolicy |
| `k8s/monitoring` | Prometheus ServiceMonitor |
| `eks/cluster.yaml` | EKS cluster (eksctl) |
| `scripts/` | ALB controller, ECR push, secret, GitHub OIDC, cleanup |
| `.github/workflows` | CI/CD pipeline |

## ⚠️ Pehle ye padho: kharcha
EKS free nahi hai. Mumbai region mein is setup (control plane, 2 x t3.medium, NAT Gateway, ALB, EBS) ka **andaza lagbhag $0.25–0.35 per ghanta** hai, yani $6–9 per din. Exact rate AWS Pricing Calculator mein check karo, AWS Budgets mein alert lagao, aur **practice ke baad `./scripts/cleanup.sh` chalao**.

## Step 0: Tools
Install karo: Docker, Git, [AWS CLI v2](https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html), [kubectl](https://kubernetes.io/docs/tasks/tools/) (1.35–1.37), [eksctl](https://eksctl.io/installation/) (latest), [Helm](https://helm.sh/docs/intro/install/). Windows par WSL2 (Ubuntu) use karo.

```bash
aws configure                  # ya aws sso login (root user ki keys kabhi use mat karo)
aws sts get-caller-identity    # confirm karo sahi account hai
```
Saari commands project ke root folder se chalani hain.

## Step 1: Local par chalao
```bash
cp .env.example .env           # passwords badal do
docker compose up --build
```
Browser mein http://localhost:3000 kholo, data add aur delete karo. Band karne ke liye `docker compose down` (`-v` lagaoge to data bhi delete).

Agar mongo container kernel error se crash ho (kuch naye Linux kernels ya Docker Desktop versions), to `docker compose logs mongo` dekho. Local ke liye image ko `mongo:7.0` karke `docker compose down -v` ke baad dobara chalao.

**Samjho:** Dockerfile mein multi-stage build kyun? `USER 1000` kyun? `depends_on` ke saath healthcheck kyun?

## Step 2: EKS cluster banao (15–25 minute)
```bash
eksctl create cluster -f eks/cluster.yaml
kubectl get nodes -o wide
kubectl get pods -A
```
**Samjho:** AWS console mein CloudFormation stacks, VPC, subnets, NAT Gateway aur node group dekho. Version support dates badalti rehti hain, `eks/cluster.yaml` mein abhi `1.36` hai.

## Step 3: AWS Load Balancer Controller
```bash
./scripts/install-alb-controller.sh
```
**Samjho:** IRSA kya hai? Pod ko AWS permission bina access key ke kaise milti hai?

## Step 4: Images ECR par push karo
```bash
./scripts/build-push.sh v1
git diff k8s/app/kustomization.yaml   # (git init ke baad) image naam update hua
```

## Step 5: Deploy
```bash
kubectl apply -k k8s/bootstrap
./scripts/create-secret.sh
kubectl apply -k k8s/app
kubectl -n todo get pods -w
```
Phir URL lo (ALB active hone mein 2–5 minute):
```bash
kubectl -n todo get ingress todo
```
`ADDRESS` wala naam `http://` ke saath browser mein kholo.

## Step 6: Verify (har DevOps engineer ki aadat)
```bash
kubectl -n todo get all,ingress,pvc,hpa,pdb,networkpolicy
kubectl -n todo logs deploy/backend -f
kubectl -n todo describe pod mongo-0
kubectl -n todo get endpointslices
kubectl -n todo get events --sort-by=.lastTimestamp
```

## Step 7: CI/CD (GitHub Actions)
1. GitHub par repo banao aur code push karo (`.env` push nahi hoga, `.gitignore` mein hai).
2. `./scripts/setup-github-oidc.sh USERNAME/REPO`
3. **Important:** 15 July 2026 ke baad bane repos ke OIDC token mein numeric IDs hote hain. IDs `https://api.github.com/repos/USERNAME/REPO` se milengi (`owner.id` aur `id`; private repo ke liye `gh api repos/USERNAME/REPO`). Phir:
   ```bash
   SUB_CLAIM='repo:USERNAME@OWNER_ID/REPO@REPO_ID:ref:refs/heads/main' ./scripts/setup-github-oidc.sh USERNAME/REPO
   ```
4. Script jo `AWS_ROLE_ARN` de, use GitHub repo ke **Actions Variables** mein add karo.
5. `main` par push karo: test → build → ECR push → EKS deploy.

Pipeline commit SHA ko image tag banati hai. Iske baad laptop se `kubectl apply -k k8s/app` chalaoge to purana tag (`v1`) wapas lag jayega. Ise **drift** kehte hain, aur GitOps (Argo CD) isi problem ko solve karta hai.

## Step 8: Practice Labs
Har lab mein pehle andaza lagao kya hoga, phir chalao.

**Lab 1: Self-healing**
```bash
kubectl -n todo delete pod -l app=backend
kubectl -n todo get pods -w
```

**Lab 2: Data persistence**: data add karo, `kubectl -n todo delete pod mongo-0`, dobara check karo. Data kyun bacha?

**Lab 3: Rolling update aur rollback**: frontend ka heading badlo, `./scripts/build-push.sh v2`, `kubectl apply -k k8s/app`. Page ke neeche version dekho. Phir:
```bash
kubectl -n todo rollout history deploy/frontend
kubectl -n todo rollout undo deploy/frontend
```

**Lab 4: Autoscaling (HPA)**
```bash
kubectl -n todo run load --image=busybox:1.36 --restart=Never -- sh -c \
 'for i in $(seq 30); do (while true; do wget -qO- http://frontend/api/items >/dev/null; done) & done; wait'
kubectl -n todo get hpa backend -w
kubectl -n todo delete pod load
```

**Lab 5: NetworkPolicy**: frontend se database tak seedha connection fail hona chahiye:
```bash
kubectl -n todo exec deploy/frontend -- nc -zv -w 3 mongo 27017    # timeout
kubectl -n todo exec deploy/frontend -- wget -qO- http://backend:5000/readyz   # chalega
```

**Lab 6: Database down**: `kubectl -n todo scale statefulset mongo --replicas=0`. Backend pods `0/1 Ready` kyun hue par restart kyun nahi hue? (readiness vs liveness). Wapas `--replicas=1` karo.

**Lab 7: Node maintenance**
```bash
kubectl drain <node-name> --ignore-daemonsets --delete-emptydir-data
kubectl get pods -A -o wide
kubectl uncordon <node-name>
```
PDB ne kya roka? Agar `mongo-0` Pending ho jaye to socho: EBS volume ek hi Availability Zone mein hota hai.

**Lab 8: Backup aur restore**
```bash
kubectl -n todo exec mongo-0 -- sh -c 'mongodump -u root -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --db tododb --archive' > backup.archive
kubectl -n todo exec -i mongo-0 -- sh -c 'mongorestore -u root -p "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase admin --drop --archive' < backup.archive
```

**Lab 9: Jaan bujhkar todo, phir debug karo** (har baar `get pods`, `describe`, `logs`, `events` use karo; theek karne ke liye `kubectl apply -k k8s/app`)

| Kaise todna hai | Kya seekhoge |
|---|---|
| `kubectl -n todo set image deploy/backend backend=galat:v9` | ImagePullBackOff, `maxUnavailable: 0` ne site kyun bachayi |
| `kubectl -n todo set resources deploy/backend --limits=memory=20Mi --requests=memory=20Mi` | OOMKilled, CrashLoopBackOff |
| `kubectl -n todo set resources deploy/frontend --requests=cpu=10` | Pending, scheduling |
| `kubectl -n todo patch svc backend -p '{"spec":{"selector":{"app":"xyz"}}}'` | Khali endpoints, 502 |
| ConfigMap mein `MONGO_HOST` galat karo, apply, phir `rollout restart deploy/backend` | ConfigMap change se pod apne aap restart nahi hota |

(`set image` wale lab ke baad agar CI/CD use kar rahe ho to pipeline dobara chalao.)

## Step 9: Monitoring
```bash
helm repo add prometheus-community https://prometheus-community.github.io/helm-charts
helm repo update
helm upgrade --install monitoring prometheus-community/kube-prometheus-stack -n monitoring --create-namespace
kubectl apply -f k8s/monitoring/servicemonitor.yaml
kubectl -n monitoring get secret monitoring-grafana -o jsonpath='{.data.admin-password}' | base64 -d; echo
kubectl -n monitoring port-forward svc/monitoring-grafana 8080:80
```
http://localhost:8080 (user `admin`). Grafana Explore mein ye query chalao:
```
sum by (route, status) (rate(http_request_duration_seconds_count{namespace="todo"}[5m]))
```
Pods Pending rahein to node group 3 karo: `eksctl scale nodegroup --cluster devops-lab --region ap-south-1 --name workers --nodes 3`

## Step 10: Cleanup (zaroori)
```bash
./scripts/cleanup.sh
```
Baad mein console mein EC2 Volumes, Load Balancers, NAT Gateways, CloudFormation aur Billing check karo. ALB controller ki IAM policy aur GitHub IAM role reh jaate hain (inka charge nahi lagta).

## Common problems
| Problem | Check karo |
|---|---|
| Ingress mein ADDRESS nahi | `kubectl -n kube-system logs deploy/aws-load-balancer-controller` |
| `mongo-0` Pending | `kubectl -n todo describe pvc`, EBS CSI driver pods, StorageClass |
| Backend `0/1 Ready` | Backend logs. Auth error ho to: secret badla par volume mein purana password hai |
| `exec format error` | Image galat architecture ki; `--platform linux/amd64` |
| CI mein `AssumeRoleWithWebIdentity` error | Step 7 ka `SUB_CLAIM` |

## Ye production-ready kyun nahi hai (aage ka roadmap)
1. **HTTPS**: domain + ACM certificate + Ingress annotations
2. **MongoDB**: abhi ek hi replica hai. Production mein replica set (operator) ya MongoDB Atlas
3. **Secrets**: AWS Secrets Manager + External Secrets Operator
4. **Terraform**: VPC aur EKS ko code se banao
5. **Helm** chart, phir **Argo CD** (GitOps)
6. Image scanning, centralized logging, alerts, Karpenter, automated backups
7. App mein login nahi hai: URL jisko pata ho wo data add/delete kar sakta hai. Sensitive data mat daalo.
# three_tier
# three_tier
