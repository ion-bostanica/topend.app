# Deployment runbook — Oracle Cloud VM

One image serves the web app (`web/`, packed into the jar's `static` folder) and the API
(`api/`, under `/api`) from one address. It deploys from `main` to one Oracle Cloud VM, the shared
"Multi Site" app host (AlmaLinux 10 ARM64, `VM.Standard.A1.Flex`, rootless podman 5 +
podman-compose behind the `docker` CLI shim, SELinux off), beside a MongoDB 8 container. The
same host runs invoice-help, imobilus, rate-gate and the other personal apps, each with its own
runner account and its own entry in the shared tunnel. The `GitHub Runner` VM is CI only and
never hosts an app. The VM is reachable from the internet **only** through a Cloudflare Tunnel: no
port is opened on the host firewall or the OCI security list, and the origin IP stays out of
this public repo.

```
Browser → Cloudflare edge (TLS)
        → Cloudflare Tunnel (cloudflared on the VM, outbound-only)
        → 127.0.0.1:8091 → topend-api container (Spring Boot :8080: app files, /api, sign-in)
                             └─ compose network ─▶ topend-mongo (:27017, no published port)
                                                    data: /srv/topend/mongo
topend-backup.timer (daily) ─▶ `compose run --rm backup` ─▶ /srv/topend/backups (7 kept)
erase in the app ─▶ /srv/topend/erase/*.marker ─▶ topend-erase.path ─▶ topend-erase.service
                    ─▶ `compose run --rm erase-backups`: one fresh dump, every older archive deleted

GitHub Actions job (self-hosted runner on the VM) ──restarts──▶ topend.service (systemd --user)
                                                                └─ owns `docker compose up --build`
```

The image is built from the repository root (`api/Dockerfile`, `.dockerignore` sends only
`api/` sources and the web app's own files). The build argument `GIT_SHA` names the service
worker's cache (`topend-<commit>`), so each deploy replaces the installed app's cached shell. The
build ends with one start of the service that stops before it listens; it needs no secret and no
database. A version that cannot start fails there, before the restart, so the running one stays up.

**Why a systemd unit owns the stack:** the Actions runner kills every process a job spawned
once the job ends, detached ones included, so a `docker compose up -d` run as a job step
loses its container seconds after a "successful" deploy. `topend.service`, a
`systemctl --user` unit of the runner account, owns that process tree instead; the job only
restarts it.

## What a deploy does

`.github/workflows/deploy.yml`, on every push to `main` that changes more than `docs/` (or a manual run on `main`):

1. Stops at once, before touching the VM, when a required secret (`FDC_API_KEY`, the key of the AI provider in use,
   `GOOGLE_CLIENT_ID`,
   `GOOGLE_CLIENT_SECRET`, `TOPEND_OWNER_SUB`, `MONGO_ROOT_PASSWORD`, `TOPEND_DB_PASSWORD`)
   is empty: the running container stays.
2. Checks the repo out on the VM (the runner *is* the VM).
3. Writes `.env.prod` (mode 600, gitignored) from the `Production` environment, with
   `GIT_SHA` set to the commit (`deployment/env.prod.example` shows its shape).
4. Builds the image while the old container still serves, so a broken build never takes
   production down.
5. Creates `/srv/topend/erase` and installs and enables `topend-erase.path` and
   `topend-erase.service`; the log line reads `topend-erase.path: enabled, active`.
6. `systemctl --user restart topend.service`, then prunes dangling images.
7. Polls `http://127.0.0.1:<port>/actuator/health` until it reports `UP` (10 min at most).
   The health check needs no sign-in and includes MongoDB. Once ready, the api warms up in the
   background (`TOPEND_WARM_UP` in `docker-compose.prod.yml`): one extraction, about 3,000 tokens
   per restart. The log then reads `Warm-up: extraction ready in … ms`.
8. On failure dumps the unit's status and journal. It never tears the stack down.

Every deploy restarts the api container; MongoDB keeps its data in `/srv/topend/mongo`.
Sessions live in memory, so a deploy asks the owner to sign in again.

## One-time setup

Do the steps in this order; on a VM already set up for the go-live, skip what exists and do
what is new for step 1: the `/srv/topend` folders and the encryption check, the backup
timer, the new GitHub secrets, the Google client, the Cloudflare rate limit and section 5.
Until the runner is registered, a push to `main` leaves the deploy job queued.

### 1. VM, as root

Podman, podman-compose and podman-docker are already on this VM (installed for
invoice-help), and so is `cloudflared` (`/usr/local/bin/cloudflared`, not on root's `sudo`
PATH). Check that port 8091 is free: `ss -ltn | grep 8091` prints nothing.

```bash
# A dedicated runner user with no sudo rights
useradd -m -s /bin/bash -c "GitHub Actions self-hosted runner (topend.app)" topend-runner
loginctl enable-linger topend-runner     # keeps its systemd + rootless podman alive without a login
RUNNER_UID=$(id -u topend-runner)
sudo -u topend-runner XDG_RUNTIME_DIR=/run/user/$RUNNER_UID \
  systemctl --user enable --now podman.socket

# MongoDB's data and its backups, owned by the runner account (rootless podman maps them)
mkdir -p /srv/topend/mongo /srv/topend/backups
chown -R topend-runner: /srv/topend
chmod 700 /srv/topend
```

**Encryption at rest (R67).** `/srv/topend` sits on the boot volume. In the Oracle console,
open the instance → **Boot volume** → the volume's details, and check that **Encryption key**
reads "Oracle-managed key" (every OCI block and boot volume is encrypted at rest with it unless
a customer-managed key is set). That covers the database files and the backups alike.

Register the runner. Get a registration token (valid one hour) on your own machine with
`gh api -X POST repos/ion-bostanica/topend.app/actions/runners/registration-token --jq .token`,
and take the download commands (current version + checksum, Linux ARM64) from
<https://github.com/ion-bostanica/topend.app/settings/actions/runners/new?arch=arm64&os=linux>.

```bash
sudo -iu topend-runner
mkdir actions-runner && cd actions-runner
# ... the download + checksum + tar commands from the page above ...
./config.sh --unattended --url https://github.com/ion-bostanica/topend.app \
  --token <REGISTRATION_TOKEN> --name multisite-topend.app --labels oci,topend
exit
```

`self-hosted`, `Linux` and `ARM64` are added automatically, so the runner's labels are
`self-hosted, Linux, ARM64, oci, topend`. It must be the only runner registered for this
repository: `deploy.yml` asks for `[self-hosted, oci]`, and any other runner with those labels
(the CI box's, for one) would take the deploy.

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

After the first deploy has created the checkout, install the daily backup (one gzipped
`mongodump` of the `topend` database, taken as the `topend` user, into
`/srv/topend/backups`; the seven newest are kept):

```bash
CHECKOUT=/home/topend-runner/actions-runner/_work/topend.app/topend.app
sudo -u topend-runner cp $CHECKOUT/deployment/topend-backup.service \
  $CHECKOUT/deployment/topend-backup.timer /home/topend-runner/.config/systemd/user/
sudo -u topend-runner XDG_RUNTIME_DIR=/run/user/$RUNNER_UID systemctl --user daemon-reload
sudo -u topend-runner XDG_RUNTIME_DIR=/run/user/$RUNNER_UID systemctl --user enable --now topend-backup.timer
sudo -u topend-runner XDG_RUNTIME_DIR=/run/user/$RUNNER_UID systemctl --user start topend-backup.service   # a first backup now
ls -l /srv/topend/backups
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
gh secret set GOOGLE_CLIENT_ID     -R $R --env Production
gh secret set GOOGLE_CLIENT_SECRET -R $R --env Production
gh secret set TOPEND_OWNER_SUB     -R $R --env Production
openssl rand -hex 32 | gh secret set MONGO_ROOT_PASSWORD -R $R --env Production
openssl rand -hex 32 | gh secret set TOPEND_DB_PASSWORD  -R $R --env Production
gh variable set SPRING_AI_DEFAULT -R $R --env Production --body anthropic
gh variable set SITE_HOST -R $R --body <hostname>
```

| Name | Kind | Purpose |
|------|------|---------|
| `GOOGLE_CLIENT_ID` | secret (`Production`), required | Google OAuth client id (see "Google" below) |
| `GOOGLE_CLIENT_SECRET` | secret (`Production`), required | Google OAuth client secret |
| `TOPEND_OWNER_SUB` | secret (`Production`), required | The owner's Google account id (`sub`); the only account let in |
| `MONGO_ROOT_PASSWORD` | secret (`Production`), required | MongoDB root password; hex only (`openssl rand -hex 32`) |
| `TOPEND_DB_PASSWORD` | secret (`Production`), required | Password of the `topend` database user the service and backups use; hex only, it goes into a connection URI |
| `MONGO_ROOT_USERNAME` | variable, optional | MongoDB root user name, default `admin` |
| `ANTHROPIC_API_KEY` | secret (`Production`) | Claude key; needed when `SPRING_AI_DEFAULT=anthropic` |
| `OPENAI_API_KEY` | secret (`Production`) | OpenAI key; needed when `SPRING_AI_DEFAULT=openai` |
| `FDC_API_KEY` | secret (`Production`) | USDA FoodData Central key (nutrition endpoints) |
| `SPRING_AI_DEFAULT` | variable | `anthropic` (default when unset) or `openai` |
| `SITE_HOST` | repository variable | Public hostname, without scheme; shown as the deployment URL |
| `TOPEND_PORT` | variable, optional | Loopback port on the VM, default `8091`; keep the tunnel ingress in step |

A deploy stops before replacing the running container when any required secret is empty.
The service reports `UP` with the AI and FDC keys unset; only the nutrition calls fail.

**Google.** In Google Cloud Console → APIs & Services → Credentials, the OAuth client (type
"Web application") lists exactly one authorised redirect URI:
`https://<SITE_HOST>/login/oauth2/code/google`, and no JavaScript origins are needed. The
consent screen asks for `openid` and `email` only. The owner's `sub` is the `sub` claim of
their Google ID token: sign in once with `TOPEND_OWNER_SUB` set to a placeholder and read it
from Google's token info, never from the email.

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

`cloudflared tunnel route dns` writes the record in the zone of the VM's `cert.pem`, and the
Multi Site cert belongs to `invoicehelper.app`: there it creates `topend.app.invoicehelper.app`
instead. Create the record in the `topend.app` zone instead (DNS → Records): `CNAME topend.app
→ <tunnel-id>.cfargotunnel.com`, proxied. The tunnel is `apps-panel`; its id is the name of the
credentials file in `/root/.cloudflared/`.

Add a rate-limiting rule (Security → WAF → Rate limiting rules) on the hostname for
requests whose path starts with `/oauth2/authorization/` or `/login/oauth2/`, action Block.
Each such request makes the service hold a short-lived sign-in session, so this caps how many
a stranger can create. The zone is on the Free plan, which allows only a 10-second period and
a 10-second block: the rule is 5 requests per 10 seconds per IP (a sign-in takes 2).

### 4. First deploy

Merge the pull request (or run the workflow by hand: `gh workflow run deploy.yml -R
ion-bostanica/topend.app --ref main`). A green run whose "Health check" step prints
`/actuator/health reports UP` is the evidence that production is deployed.

### 5. Removing Cloudflare Access

Keep the Cloudflare Access application on until a step-1 deploy (Google sign-in in the
service) is green **and**, on the VM:

```bash
curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:8091/api/me   # must print 401
```

Then delete the Access application for `<SITE_HOST>` and repeat the check at the public
address: `curl -s -o /dev/null -w '%{http_code}\n' https://<SITE_HOST>/api/me` must print
`401`, and `https://<SITE_HOST>/` must show the TopEnd sign-in screen. If either fails, put
Access back first and investigate second.

## MongoDB

- **Credentials are read only on the first start.** The image creates the root user from
  `MONGO_ROOT_USERNAME`/`MONGO_ROOT_PASSWORD` and runs `deployment/mongo-init.js` (which
  creates the `topend` user from `TOPEND_DB_PASSWORD`, with `readWrite` on the `topend`
  database only) **only when `/srv/topend/mongo` is empty**. Changing those secrets later
  changes nothing in the database; it only breaks the service's sign-in to it.
- **Who can sign in.** Authentication is on. Over the compose network only the `topend` user
  is accepted: `mongo-init.js` restricts the root user to connections from inside the
  container (`docker exec`). MongoDB publishes no port on the host.
- **Changing the `topend` password.** Generate a new hex password, then:

  ```bash
  # as topend-runner, in the checkout
  docker exec -it topend-mongo mongosh -u admin -p --authenticationDatabase admin \
    --eval 'db.getSiblingDB("topend").changeUserPassword("topend", passwordPrompt())'
  ```

  then set the same value with `gh secret set TOPEND_DB_PASSWORD -R $R --env Production` and
  rerun the deploy. The service fails its health check between the two steps.
- **Erasure reaches the backups.** After the owner erases records, the api leaves an empty
  `*.marker` file in `/srv/topend/erase` (`TOPEND_ERASE_MARKER_DIR` in the container).
  `topend-erase.path` sees it and starts `topend-erase.service`, which runs
  `deployment/topend-erase.sh` in a mongo container: a fresh dump, then every older archive
  deleted, then the marker. Afterwards `/srv/topend/backups` holds that one dump, and the daily
  timer builds up to seven again. A dump that fails deletes no archive, removes its own
  half-written `.part` file, keeps the marker and is tried again a minute later; that wait is
  `ExecStopPost` in the service, so it holds whether the path unit or `Restart=` starts the next
  try. A marker older than a few minutes means the erase has not reached
  the backups: read the service's journal (Operations). Copies of an archive made by hand
  elsewhere are not touched; delete those yourself.
- **Restore drill** (do it once after go-live, then after any change to the backup):

  ```bash
  # as topend-runner: restore the newest backup into a throwaway mongod, then count its documents
  F=$(basename "$(ls -1t /srv/topend/backups/topend-*.archive.gz | head -1)")
  docker run --rm --network none -v /srv/topend/backups:/backups:ro,z docker.io/library/mongo:8 sh -euc "
    mkdir /tmp/db && mongod --fork --logpath /tmp/mongod.log --dbpath /tmp/db >/dev/null
    mongorestore --quiet --gzip --archive=/backups/$F
    mongosh --quiet --eval 'const t=db.getSiblingDB(\"topend\"); t.getCollectionNames().forEach(c => print(c, t[c].countDocuments()))'"
  ```

  The drill touches neither production nor its credentials: the throwaway database lives
  and dies inside the container. To restore production itself, stop the api
  (`docker stop topend-api`), run `mongorestore --drop` as the `topend` user against
  `mongo` on the `topend_default` network, then restart `topend.service`.

## Security

- **Owner-only service.** Every `/api` path needs the owner's Google sign-in; only the app's
  files, the sign-in paths and `/actuator/health` are open (ADR 0009). Until step 5 above is
  done the hostname also sits behind Cloudflare Access.
- **Swagger UI is off in production**: `SPRINGDOC_SWAGGER_UI_ENABLED` and
  `SPRINGDOC_API_DOCS_ENABLED` are `"false"` in `docker-compose.prod.yml`. Of the actuator
  endpoints only `health` is exposed over HTTP.
- **Public repo + self-hosted runner.** Anyone can open a pull request from a fork; a workflow
  that ran it on this runner would execute their code on the VM. Hence: the fork-PR approval
  setting above; `deploy.yml` triggers only on `push` to `main` and `workflow_dispatch`, with
  `permissions: contents: read`; and no workflow with a `pull_request` trigger may ever use
  `runs-on: self-hosted`.
- The runner is a dedicated user without sudo, and podman is rootless; the container runs as
  `nobody`.
- Encryption at rest: the Multi Site boot volume reads "Oracle managed key" (checked
  2026-12-22), with in-transit encryption enabled on its attachment.
- `.env.prod` is written with mode 600 on each deploy and is gitignored; the image's build
  context (`.dockerignore`) never includes it. The backup container writes its password to a
  mode-600 file inside itself, never on its command line.
- Actions logs of a public repo are public. GitHub masks the secret values, but the failure
  step prints the last 200 journal lines of the app: do not log personal data.

## Operations

```bash
# On the VM as root; U=$(id -u topend-runner)
sudo -u topend-runner XDG_RUNTIME_DIR=/run/user/$U systemctl --user status topend.service
sudo -u topend-runner XDG_RUNTIME_DIR=/run/user/$U journalctl --user -u topend.service -n 200
curl -s http://127.0.0.1:8091/actuator/health
sudo -u topend-runner XDG_RUNTIME_DIR=/run/user/$U systemctl --user list-timers topend-backup.timer
sudo -u topend-runner XDG_RUNTIME_DIR=/run/user/$U journalctl --user -u topend-backup.service -n 50
sudo -u topend-runner XDG_RUNTIME_DIR=/run/user/$U systemctl --user status topend-erase.path topend-erase.service
sudo -u topend-runner XDG_RUNTIME_DIR=/run/user/$U journalctl --user -u topend-erase.service -n 50
ls -l /srv/topend/erase   # empty when every erase has reached the backups
systemctl status "$(cat /home/topend-runner/actions-runner/.service)"   # the runner itself
```

To roll back, revert the commit on `main`; the push redeploys.
