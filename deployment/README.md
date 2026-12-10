# Deployment runbook — Oracle Cloud VM

The API (`api/`) deploys from `main` to one Oracle Cloud VM (Oracle Linux ARM64, rootless
podman + podman-compose behind the `docker` CLI shim). The VM is reachable from the internet
**only** through a Cloudflare Tunnel: no port is opened on the host firewall or the OCI
security list, and the origin IP stays out of this public repo.

```
Browser → Cloudflare edge (TLS, Cloudflare Access)
        → Cloudflare Tunnel (cloudflared on the VM, outbound-only)
        → 127.0.0.1:8091 → topend-api container (Spring Boot :8080)

GitHub Actions job (self-hosted runner on the VM) ──restarts──▶ topend.service (systemd --user)
                                                                └─ owns `docker compose up --build`
```

**Why a systemd unit owns the stack:** the Actions runner kills every process a job spawned
once the job ends, detached ones included, so a `docker compose up -d` run as a job step
loses its container seconds after a "successful" deploy. `topend.service`, a
`systemctl --user` unit of the runner account, owns that process tree instead; the job only
restarts it.

## What a deploy does

`.github/workflows/deploy.yml`, on every push to `main` (or a manual run on `main`):

1. Checks the repo out on the VM (the runner *is* the VM).
2. Writes `.env.prod` (mode 600, gitignored) from the `Production` environment.
3. Builds the image while the old container still serves, so a broken build never takes
   production down.
4. `systemctl --user restart topend.service`, then prunes dangling images.
5. Polls `http://127.0.0.1:<port>/actuator/health` until it reports `UP` (10 min at most).
6. On failure dumps the unit's status and journal. It never tears the stack down.

Every deploy restarts the container, and persistence is in-memory (ADR 0003): stored
consumptions are lost on each deploy.

## One-time setup

Nothing below exists yet. Until the runner is registered, a push to `main` leaves the deploy
job queued. Do the steps in this order.

### 1. VM, as root

Podman, podman-compose and podman-docker are already on this VM (installed for
invoice-help). Check that port 8091 is free: `ss -ltn | grep 8091` prints nothing.

```bash
# A dedicated runner user with no sudo rights
useradd -m -s /bin/bash -c "GitHub Actions self-hosted runner (topend.app)" topend-runner
loginctl enable-linger topend-runner     # keeps its systemd + rootless podman alive without a login
RUNNER_UID=$(id -u topend-runner)
sudo -u topend-runner XDG_RUNTIME_DIR=/run/user/$RUNNER_UID \
  systemctl --user enable --now podman.socket
```

Register the runner. Get a registration token (valid one hour) on your own machine with
`gh api -X POST repos/ion-bostanica/topend.app/actions/runners/registration-token --jq .token`,
and take the download commands (current version + checksum, Linux ARM64) from
<https://github.com/ion-bostanica/topend.app/settings/actions/runners/new?arch=arm64&os=linux>.

```bash
sudo -iu topend-runner
mkdir actions-runner && cd actions-runner
# ... the download + checksum + tar commands from the page above ...
./config.sh --unattended --url https://github.com/ion-bostanica/topend.app \
  --token <REGISTRATION_TOKEN> --name oci-topend.app --labels oci
exit
```

`self-hosted`, `Linux` and `ARM64` are added automatically, so the runner's labels are
`self-hosted, Linux, ARM64, oci`.

Install it as a service that runs as `topend-runner`, with the override that lets it find
rootless podman and the user's systemd:

```bash
cd /home/topend-runner/actions-runner
./svc.sh install topend-runner
SVC=$(cat .service)                      # actions.runner.<owner>-<repo>.<name>.service
mkdir -p /etc/systemd/system/$SVC.d
cat > /etc/systemd/system/$SVC.d/override.conf <<EOF
[Service]
Environment=XDG_RUNTIME_DIR=/run/user/$RUNNER_UID
Delegate=yes
EOF
systemctl daemon-reload
./svc.sh start
```

Create the unit that owns the running stack, and enable it (enable, not only restart:
otherwise the stack does not come back after a VM reboot). Its working directory is the
runner's checkout, which the first deploy creates.

```bash
sudo -u topend-runner mkdir -p /home/topend-runner/.config/systemd/user
sudo -u topend-runner tee /home/topend-runner/.config/systemd/user/topend.service >/dev/null <<'EOF'
[Unit]
Description=TopEnd production stack (docker compose)
After=network-online.target

[Service]
Type=simple
WorkingDirectory=/home/topend-runner/actions-runner/_work/topend.app/topend.app
ExecStart=/bin/docker compose -f docker-compose.prod.yml --env-file .env.prod up --build --remove-orphans
ExecStop=/bin/docker compose -f docker-compose.prod.yml --env-file .env.prod down
Restart=on-failure
RestartSec=5
TimeoutStartSec=600
TimeoutStopSec=60

[Install]
WantedBy=default.target
EOF
sudo -u topend-runner XDG_RUNTIME_DIR=/run/user/$RUNNER_UID systemctl --user daemon-reload
sudo -u topend-runner XDG_RUNTIME_DIR=/run/user/$RUNNER_UID systemctl --user enable topend.service
```

### 2. GitHub

Create the `Production` environment and fill it (the `gh secret set` commands prompt for
the value, so it stays out of the shell history):

```bash
R=ion-bostanica/topend.app
gh api -X PUT repos/$R/environments/Production
gh secret set ANTHROPIC_API_KEY -R $R --env Production
gh secret set OPENAI_API_KEY    -R $R --env Production
gh secret set FDC_API_KEY       -R $R --env Production
gh variable set SPRING_AI_DEFAULT -R $R --env Production --body anthropic
gh variable set SITE_HOST -R $R --body <hostname>
```

| Name | Kind | Purpose |
|------|------|---------|
| `ANTHROPIC_API_KEY` | secret (`Production`) | Claude key; needed when `SPRING_AI_DEFAULT=anthropic` |
| `OPENAI_API_KEY` | secret (`Production`) | OpenAI key; needed when `SPRING_AI_DEFAULT=openai` |
| `FDC_API_KEY` | secret (`Production`) | USDA FoodData Central key (nutrition endpoints) |
| `SPRING_AI_DEFAULT` | variable | `anthropic` (default when unset) or `openai` |
| `SITE_HOST` | repository variable | Public hostname, without scheme; shown as the deployment URL |
| `TOPEND_PORT` | variable, optional | Loopback port on the VM, default `8091`; keep the tunnel ingress in step |

The app starts and reports `UP` with every key unset; only the nutrition calls fail.

In **Settings → Environments → Production → Deployment branches and tags**, choose
"Selected branches and tags" and add `main`, so the secrets are never handed to another branch.

In **Settings → Actions → General → Fork pull request workflows**, choose **"Require
approval for all external contributors"** (see Security).

### 3. Cloudflare

Protect the hostname **before** it resolves: in Zero Trust → Access → Applications, add a
self-hosted application for `<SITE_HOST>` with an Allow policy for your own identity only
(see Security).

Then, on the VM as root, add an ingress rule to `/root/.cloudflared/config.yml`, ahead of
the catch-all `http_status:404` rule:

```yaml
  - hostname: <SITE_HOST>
    service: http://127.0.0.1:8091
```

```bash
cloudflared tunnel route dns <tunnel-name> <SITE_HOST>   # the zone must be in the same Cloudflare account
systemctl restart cloudflared                            # a few seconds' blip for every hostname on the tunnel
```

### 4. First deploy

Merge the go-live PR (or run the workflow by hand: `gh workflow run deploy.yml -R
ion-bostanica/topend.app --ref main`). A green run whose "Health check" step prints
`/actuator/health reports UP` is the evidence that production is deployed.

## Security

- **Unauthenticated endpoints that spend money.** `POST /nutrition/consumptions/extracts`
  calls paid AI APIs and the app has no authentication yet. Until it has, the hostname must
  sit behind **Cloudflare Access**, or the three API keys must stay unset. Never route the
  hostname publicly with the keys set.
- **Swagger UI would be public.** `/swagger-ui.html` and `/v3/api-docs` are on by default and
  are covered only by the Access application above. To switch them off, add
  `SPRINGDOC_SWAGGER_UI_ENABLED: "false"` and `SPRINGDOC_API_DOCS_ENABLED: "false"` to the
  service's `environment` in `docker-compose.prod.yml`. Of the actuator endpoints only
  `health` is exposed over HTTP.
- **Public repo + self-hosted runner.** Anyone can open a pull request from a fork; a workflow
  that ran it on this runner would execute their code on the VM. Hence: the fork-PR approval
  setting above; `deploy.yml` triggers only on `push` to `main` and `workflow_dispatch`, with
  `permissions: contents: read`; and no workflow with a `pull_request` trigger may ever use
  `runs-on: self-hosted`.
- The runner is a dedicated user without sudo, and podman is rootless; the container runs as
  `nobody`.
- `.env.prod` is written with mode 600 on each deploy and is gitignored.
- Actions logs of a public repo are public. GitHub masks the secret values, but the failure
  step prints the last 200 journal lines of the app: do not log personal data.

## Operations

```bash
# On the VM as root; U=$(id -u topend-runner)
sudo -u topend-runner XDG_RUNTIME_DIR=/run/user/$U systemctl --user status topend.service
sudo -u topend-runner XDG_RUNTIME_DIR=/run/user/$U journalctl --user -u topend.service -n 200
curl -s http://127.0.0.1:8091/actuator/health
systemctl status "$(cat /home/topend-runner/actions-runner/.service)"   # the runner itself
```

To roll back, revert the commit on `main`; the push redeploys.
