# Deployment runbook — Oracle Cloud VM

One image serves the web app (`web/`, packed into the jar's `static` folder) and the API
(`api/`, under `/api`) from one address. It deploys from `main` to one Oracle Cloud VM, the shared
"Multi Site" app host (AlmaLinux 10 ARM64, `VM.Standard.A1.Flex`, rootless podman 5 +
podman-compose behind the `docker` CLI shim, SELinux off), beside an encrypted MongoDB 8.0 container
(Percona Server for MongoDB). The same host runs invoice-help, imobilus, rate-gate and the other personal apps, each with its own
runner account and its own entry in the shared tunnel. The `GitHub Runner` VM is CI only and
never hosts an app. The VM is reachable from the internet **only** through a Cloudflare Tunnel: no
port is opened on the host firewall or the OCI security list, and the origin IP stays out of
this public repo.

```
Browser → Cloudflare edge (TLS)
        → Cloudflare Tunnel (cloudflared on the VM, outbound-only)
        → 127.0.0.1:8091 → topend-api container (Spring Boot :8080: app files, /api, sign-in)
                             └─ compose network ─▶ topend-mongo (:27017, no published port)
                                                    data, encrypted: /srv/topend/mongo-encrypted
topend-backup.timer (daily) ─▶ topend-backup.service: one encrypted dump ─▶ /srv/topend/backups (7 kept)
                               and its copy ─▶ the bucket in Oracle's object storage (7 kept)
erase in the app ─▶ /srv/topend/erase/*.marker ─▶ topend-erase.path ─▶ topend-erase.service:
                    one fresh encrypted dump replaces every older archive, on the VM and in the bucket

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
   `GOOGLE_CLIENT_SECRET`, `TOPEND_OWNER_SUB`, `MONGO_ROOT_PASSWORD`, `TOPEND_DB_PASSWORD`,
   `TOPEND_DATA_KEY` and the four `TOPEND_COPY_*`) is empty, or when `TOPEND_DATA_KEY` is not the
   key of the database: the running container stays.
2. Checks the repo out on the VM (the runner *is* the VM).
3. Writes `.env.prod` (mode 600, gitignored) from the `Production` environment, with
   `GIT_SHA` set to the commit (`deployment/env.prod.example` shows its shape), and the key and
   the storage access into files of mode 600 under `/srv/topend/keys`.
4. Builds the image while the old container still serves, so a broken build never takes
   production down.
5. Creates the folders under `/srv/topend` and installs and enables the erase and backup units;
   the log lines read `topend-erase.path: enabled, active` and `topend-backup.timer: enabled, active`.
6. Moves the records to the encrypted database, once ("The move" below).
7. `systemctl --user restart topend.service`, then prunes dangling images.
8. Polls `http://127.0.0.1:<port>/actuator/health` until it reports `UP` (10 min at most).
   The health check needs no sign-in and includes MongoDB. Once ready, the api warms up in the
   background (`TOPEND_WARM_UP` in `docker-compose.prod.yml`): one extraction, about 3,000 tokens
   per restart. The log then reads `Warm-up: extraction ready in … ms`.
9. Takes a first encrypted backup and its copy when there is none yet.
10. On failure dumps the unit's status and journal. It never tears the stack down.

Every deploy restarts the api container; MongoDB keeps its data in `/srv/topend/mongo-encrypted`.
Sessions live in memory, so a deploy asks the owner to sign in again.

## One-time setup

Do the steps in this order; on a VM already set up for the go-live, skip what exists and do
what is new for step 1: the `/srv/topend` folders and the encryption check, the
bucket, the new GitHub secrets, the Google client, the Cloudflare rate limit and section 5.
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

# The folders of the runner account (rootless podman maps their owners); the deploy makes the others
mkdir -p /srv/topend/mongo /srv/topend/backups
chown -R topend-runner: /srv/topend
chmod 700 /srv/topend
```

**Encryption at rest (R67, R101).** The database and the backups are encrypted with TopEnd's own
key ("The key" below). Under that, `/srv/topend` sits on the encrypted boot volume. In the Oracle
console, open the instance → **Boot volume** → the volume's details, and check that **Encryption
key** reads "Oracle-managed key" (every OCI block and boot volume is encrypted at rest with it unless
a customer-managed key is set).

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

The deploy installs the backup, erase and move units itself.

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
gh secret set TOPEND_COPY_ENDPOINT   -R $R --env Production
gh secret set TOPEND_COPY_BUCKET     -R $R --env Production
gh secret set TOPEND_COPY_ACCESS_KEY -R $R --env Production
gh secret set TOPEND_COPY_SECRET_KEY -R $R --env Production
gh variable set SPRING_AI_DEFAULT -R $R --env Production --body anthropic
gh variable set SITE_HOST -R $R --body <hostname>
```

`TOPEND_DATA_KEY` is made once, never again ("The key" below). On a Mac, with the new key left on
the clipboard for the password manager:

```bash
gh secret list -R $R --env Production | grep TOPEND_DATA_KEY   # must print nothing
openssl rand -base64 32 | tr -d '\n' | pbcopy
pbpaste | gh secret set TOPEND_DATA_KEY -R $R --env Production
```

| Name | Kind | Purpose |
|------|------|---------|
| `GOOGLE_CLIENT_ID` | secret (`Production`), required | Google OAuth client id (see "Google" below) |
| `GOOGLE_CLIENT_SECRET` | secret (`Production`), required | Google OAuth client secret |
| `TOPEND_OWNER_SUB` | secret (`Production`), required | The owner's Google account id (`sub`); the only account let in |
| `MONGO_ROOT_PASSWORD` | secret (`Production`), required | MongoDB root password; hex only (`openssl rand -hex 32`) |
| `TOPEND_DB_PASSWORD` | secret (`Production`), required | Password of the `topend` database user the service and backups use; hex only, it goes into a connection URI |
| `TOPEND_DATA_KEY` | secret (`Production`), required | The key of the database and the backups, 32 bytes in base64; never changed |
| `TOPEND_DATA_KEY_CHECK` | secret (`Production`), only during `prove-key` | The same key, pasted by the owner from the password manager; deleted after the run |
| `TOPEND_COPY_ENDPOINT` | secret (`Production`), required | S3-compatible address of the storage, with `https://` ("The bucket" below) |
| `TOPEND_COPY_BUCKET` | secret (`Production`), required | Name of the bucket |
| `TOPEND_COPY_ACCESS_KEY`, `TOPEND_COPY_SECRET_KEY` | secrets (`Production`), required | Access key that reaches this one bucket only |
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

The key, its copy in the password manager and the bucket exist before it: without their secrets the
deploy stops.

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
  database only) **only when the data folder is empty**. Changing those secrets later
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
  `topend-erase.path` sees it and starts `topend-erase.service`: a fresh encrypted dump, then every
  older archive on the VM deleted, with the old database and the readable backups while they are
  kept (`deployment/topend-erase.sh`); then the same in the bucket, and last the marker
  (`deployment/topend-copy.sh`). Afterwards the VM and the bucket hold that one archive each, and the
  daily timer builds up to seven again. A failed try keeps the marker and is repeated a minute later;
  that wait is `ExecStopPost` in the service, so it holds whether the path unit or `Restart=` starts
  the next try. A marker older than a few minutes means the erase has not reached every backup: read
  the service's journal and `backup.log` (Operations). Copies of an archive made by hand elsewhere
  are not touched; delete those yourself.

## The encrypted database and its backups

### The key

- One key encrypts the database files and every backup (ADR 0019). It is the secret
  `TOPEND_DATA_KEY`; each deploy writes it to `/srv/topend/keys/data-key` (mode 600), which only the
  database and backup containers mount; the copy container gets the access to the bucket alone. The
  owner keeps a second copy in the password manager.
- **The key is never changed.** The database opens only with the key it was made with, and so does
  each archive. A deploy with another key stops before it touches the running service.
- **When every copy of the key is lost, the records are lost.** GitHub does not show a secret again,
  so the copy to read back is the one in the password manager.
- Never print the key, put it in a command's arguments, or paste it anywhere but the two secrets.

### The bucket

A private bucket in Oracle's object storage, region `eu-frankfurt-1`, takes a copy of each archive.
Set up once, in the Oracle console:

1. Object Storage → a private bucket with **object versioning off**: with versions, an erased record
   would stay in an older one.
2. A user of its own in a group of its own, with a policy that reaches this bucket only. The access
   key cannot create buckets:

   ```
   Allow group <group> to read buckets in compartment <compartment> where target.bucket.name='<bucket>'
   Allow group <group> to manage objects in compartment <compartment> where target.bucket.name='<bucket>'
   ```

3. For that user, a **Customer Secret Key**: its access key and secret are `TOPEND_COPY_ACCESS_KEY`
   and `TOPEND_COPY_SECRET_KEY`. `TOPEND_COPY_ENDPOINT` is
   `https://<namespace>.compat.objectstorage.eu-frankfurt-1.oraclecloud.com`.

The bucket is in the same Oracle account as the VM: it survives a lost server, not a lost account.
**Settings** in the app says so when no copy has arrived for two days.

### The move

The first deploy that finds no `/srv/topend/status/database-moved` moves the records from the old
database to the encrypted one (`topend-move.service`, `deployment/topend-move.sh`). TopEnd is down
meanwhile. It compares both databases and only then writes `database-moved`, the one fact that says
which database counts.

- **It fails before that file is written:** TopEnd starts again on the old database with every
  record, and the deploy ends red. Read `/srv/topend/move.log`, fix the cause, run the deploy again.
- **After it, nothing goes back. Never revert the move**, nor the commit that brought it: records
  saved since are only in the encrypted database. Fix a fault with a new commit. A plain file stands
  at `/srv/topend/mongo`, so an older version of TopEnd does not start on old or empty data.
- **The server restarts in the seconds between `database-moved` and the new values in `.env.prod`:**
  TopEnd stays down, because the old database refuses to start. No record is lost. Run the deploy
  again: `gh workflow run deploy.yml -R ion-bostanica/topend.app --ref main`.

The old database then lies in `/srv/topend/mongo-readable` and the backups taken before the move in
`/srv/topend/backups-readable`. Both are readable; they stay until `delete-old` below, or until the
owner erases records.

### Prove the saved key (`prove-key`), also the restore drill

The workflow `database.yml` fetches the newest archive from the bucket, opens it with the key from
the password manager and loads it into a throwaway database in memory, without network. It touches
neither production nor the server's own copy of the key. Do it after the move, and as a drill after
any change to the backup.

1. The owner pastes the key from the password manager into the secret `TOPEND_DATA_KEY_CHECK`:
   GitHub → Settings → Environments → Production → Add environment secret.
2. Run it, and delete the secret when it is done:

   ```bash
   gh workflow run database.yml -R $R --ref main -f step=prove-key
   gh run list -R $R --workflow database.yml --limit 1   # then: gh run watch <id> -R $R
   gh secret delete TOPEND_DATA_KEY_CHECK -R $R --env Production
   ```

A green run says that the saved key opens the newest copy, and leaves the time of the first proof in
`/srv/topend/status/key-proven`. A later drill keeps that time. A red run writes no proof: its log
names the step, and `/srv/topend/prove-key.log` on the VM has the detail.

### Delete the old data (`delete-old`)

Seven days after the proof, and only on the owner's yes. **This cannot be undone.**

```bash
gh workflow run database.yml -R $R --ref main -f step=delete-old -f confirm='delete the old database'
```

It empties `/srv/topend/mongo-readable` and `/srv/topend/backups-readable` and nothing else. It
refuses, and deletes nothing, without `database-moved`, without a proof at least seven days old, with
another confirmation, or while the old database or a readable backup is not set aside yet. The detail
is in `/srv/topend/delete-old.log`.

### Restore an encrypted backup into production

This replaces the records in production with those of the archive: **everything saved since that
backup is lost.** `deployment/topend-restore.sh` opens the archive to its end before it drops
anything, and refuses while TopEnd runs. Do not deploy or restart the server until the restore is
done: both start TopEnd and the backup units again.

```bash
# as topend-runner, in the checkout
export XDG_RUNTIME_DIR=/run/user/$(id -u)
ls /srv/topend/backups
docker stop topend-api
bash deployment/topend-restore.sh topend-<UTC time>.archive.gz.gpg
```

It stops the backup units, waits for a run of theirs, and holds the backup lock to the end, so an
erase marker cannot replace the backups with a half-loaded database. Every erase that waited in the
backup, also one whose time was over, gets **a new seven days** from the restore. An undo that was
under way goes on. The sync with Garmin is stopped, so nothing is fetched with a key you may have
removed since; the nights and activities of the backup stay.

When it says that the backup units run again:

1. Start TopEnd: `systemctl --user restart topend.service`.
2. **Repeat every erase made since that backup.** The backup does not know them, so their records are
   back: in the app, erase the same parts again. An erase you ended with **Delete now** since that
   backup is waiting or back too: end it again. One you undid since can be waiting again: undo it again.
3. **Check the Garmin key** in the app, Settings, Garmin. The key is in the backup too: one you removed
   since that backup is back until you remove it again, and one you replaced since is the old one again,
   so enter the new one.
4. Start the sync there with **Start again**, when you want it. Until then it stays stopped, also after
   a new key and a restart of TopEnd.

When it fails, it says which of the two holds, and `/srv/topend/restore.log` has the detail:

- **The records are as they were** (another key, or a damaged archive): run it with another archive,
  or go back to the present records:
  `systemctl --user restart topend.service && systemctl --user start topend-backup.timer topend-erase.path`.
- **The records are not complete** (the load failed, or a step after it: the new seven days or the stop
  of the sync): every backup is still there. TopEnd and the backup units stay stopped; do not start
  them, a start could delete erased records, fetch from Garmin or replace the backups. Run
  the restore again, with the same or another archive.

**The server is lost.** Before the first deploy on the new one, download the newest archive from the
bucket in the Oracle console (Object Storage → the bucket → the object → Download): the new, empty
server adds its own archives there, and the bucket keeps seven. Set the server up as above with the
same `TOPEND_DATA_KEY` and deploy; it starts with an empty encrypted database. Then copy the archive
into `/srv/topend/backups`, readable by `topend-runner`, and restore it as above.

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
  `runs-on: self-hosted`. `database.yml` starts by hand only, from `main` only, and checks out into a
  folder of its own: the runner's main checkout is production's working folder and holds `.env.prod`.
- The runner is a dedicated user without sudo, and podman is rootless; the container runs as
  `nobody`.
- Encryption at rest: the database files and every backup are encrypted with TopEnd's own key. That
  does not protect against someone who controls the VM, where the key has to be. The Multi Site boot
  volume reads "Oracle managed key" (checked
  2026-12-22), with in-transit encryption enabled on its attachment.
- `.env.prod` is written with mode 600 on each deploy and is gitignored; the image's build
  context (`.dockerignore`) never includes it. The backup container writes its password to a
  mode-600 file inside itself, never on its command line.
- Actions logs of a public repo are public. GitHub masks the secret values, but the failure
  step prints the last 200 journal lines of the app: do not log personal data. The move,
  the backups and `database.yml` print only which step passed or failed; their tools write to files
  on the VM.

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
ls -l /srv/topend/status  # database-moved, last-copy, key-proven
less /srv/topend/backups/backup.log   # also move.log, prove-key.log, delete-old.log and restore.log in /srv/topend
systemctl status "$(cat /home/topend-runner/actions-runner/.service)"   # the runner itself
```

To undo a later change, revert its commit on `main`; the push redeploys. **Never revert the move to the
encrypted database**, and never go back to a commit before it ("The move" above): fix a fault forward.
