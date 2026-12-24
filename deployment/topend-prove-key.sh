#!/bin/bash
# Proves that the owner's saved key opens the newest copy outside the server; it is the restore drill
# too. Started by .github/workflows/database.yml, which holds /srv/topend/backup.lock around it.
#
#   (none)  on the server: joins the two containers below and writes status/key-proven, once: a later
#           drill does not start the seven days of deployment/topend-delete-old.sh again.
#   fetch   in the rclone image: writes the newest archive of the bucket to its output.
#   open    in the database image, with no network and no disk to write to: opens the archive from its
#           input with TOPEND_DATA_KEY_CHECK alone and loads it into a throwaway database in memory.
#
# The logs of the workflow are public: the tools write to prove-key.log (mode 600), and this script
# prints only which step passed or failed, never a record, a count or a key. The shell of the rclone
# image is not bash, so the file keeps to what both can read.
set -euo pipefail
umask 077

say() { echo "prove-key: $*"; }
fail() {
  say "$*"
  exit 1
}

# The settings are those of deployment/topend-copy.sh. COPY_TARGET is set by the tests only.
fetch() {
  keys=${KEYS_DIR:-/keys}
  bucket=$(cat "$keys/copy-bucket")
  RCLONE_CONFIG_COPIES_ENDPOINT=$(cat "$keys/copy-endpoint")
  RCLONE_CONFIG_COPIES_ACCESS_KEY_ID=$(cat "$keys/copy-access-key")
  RCLONE_CONFIG_COPIES_SECRET_ACCESS_KEY=$(cat "$keys/copy-secret-key")
  export RCLONE_CONFIG_COPIES_ENDPOINT RCLONE_CONFIG_COPIES_ACCESS_KEY_ID RCLONE_CONFIG_COPIES_SECRET_ACCESS_KEY
  export RCLONE_CONFIG_COPIES_TYPE=s3
  export RCLONE_CONFIG_COPIES_PROVIDER=Other
  export RCLONE_CONFIG_COPIES_REGION=eu-frankfurt-1
  export RCLONE_CONFIG_COPIES_FORCE_PATH_STYLE=true
  export RCLONE_CONFIG_COPIES_NO_CHECK_BUCKET=true
  target=${COPY_TARGET:-copies:$bucket}
  newest=$(rclone lsf "$target" --files-only --max-depth 1 --include 'topend-*.archive.gz.gpg' | sort | tail -n 1)
  [ -n "$newest" ] || return 1
  rclone cat "$target/$newest"
}

# Its exit code names the step for `prove`. The archive is opened to its end before any of it is
# loaded, and the input is always read to its end, so a failed fetch is told from a wrong key.
open() {
  work=$(mktemp -d "${TMPDIR:-/tmp}/prove.XXXXXX")
  export HOME="$work"
  mkdir "$work/db"
  printf '%s\n' "$TOPEND_DATA_KEY_CHECK" > "$work/key"
  gpg --batch --no-tty --quiet --homedir "$work" --pinentry-mode loopback --passphrase-file "$work/key" \
    --decrypt > "$work/dump" || {
    cat > /dev/null
    return 11
  }
  mongod --fork --logpath "$work/mongod.log" --dbpath "$work/db" --bind_ip 127.0.0.1 < /dev/null >&2 || return 12
  mongorestore --quiet --gzip --archive="$work/dump" >&2 || return 13
  mongosh --quiet --eval '
    const names = db.getSiblingDB("topend").getCollectionNames().filter(n => !n.startsWith("system."));
    quit(names.length > 0 ? 0 : 1)' >&2 || return 14
}

prove() {
  root=${TOPEND_ROOT:-/srv/topend}
  proof=$root/status/key-proven
  log=$root/prove-key.log
  script=$(cd "$(dirname "$0")" && pwd)/topend-prove-key.sh
  container=topend-prove-key
  fetch_failed=$log.fetch-failed

  [ -n "${TOPEND_DATA_KEY_CHECK:-}" ] || fail "the secret TOPEND_DATA_KEY_CHECK is empty"
  [ -e "$root/status/database-moved" ] || fail "the records are not in the encrypted database yet"
  : > "$log"
  chmod 600 "$log"
  rm -f "$fetch_failed"
  trap 'docker rm -f "$container" >> "$log" 2>&1 || true; rm -f "$fetch_failed"' EXIT
  docker rm -f "$container" >> "$log" 2>&1 || true

  # The key goes in by name: an argument shows in the process list. The server's own key is
  # mounted in neither container, so only the saved one can open the archive.
  set --
  for name in copy-endpoint copy-bucket copy-access-key copy-secret-key; do
    set -- "$@" -v "$root/keys/$name:/keys/$name:ro,z"
  done
  result=0
  { docker run --rm --user 0:0 "$@" -v "$script:/topend-prove-key.sh:ro,z" \
    --entrypoint /bin/sh docker.io/rclone/rclone:1.71 /topend-prove-key.sh fetch 2>> "$log" \
    || : > "$fetch_failed"; } \
    | docker run --rm -i --name "$container" --network none --read-only --tmpfs /tmp --user 0:0 \
      -e TOPEND_DATA_KEY_CHECK -e PERCONA_TELEMETRY_DISABLE=1 -v "$script:/topend-prove-key.sh:ro,z" \
      --entrypoint /bin/sh docker.io/percona/percona-server-mongodb:8.0.40-17 /topend-prove-key.sh open >> "$log" 2>&1 \
    || result=$?

  # A database container that never read its input breaks the fetch too, so only these two blame it.
  case $result in
    0 | 11) [ ! -e "$fetch_failed" ] || fail "the newest copy could not be fetched" ;;
  esac
  case $result in
    0) ;;
    11) fail "the saved key does not open the newest copy, or the copy is damaged" ;;
    13) fail "the newest copy opens, but does not load into a database" ;;
    14) fail "the newest copy holds no TopEnd collections" ;;
    *) fail "the throwaway database did not start" ;;
  esac

  if [ ! -s "$proof" ]; then
    date -u +%s > "$proof.new"
    sync
    mv "$proof.new" "$proof"
  fi
  say "the saved key opens the newest copy, and its records load"
}

case ${1:-prove} in
  prove | fetch | open) "${1:-prove}" ;;
  *)
    echo "usage: topend-prove-key.sh [fetch|open]" >&2
    exit 2
    ;;
esac
