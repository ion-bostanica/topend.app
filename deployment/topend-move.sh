#!/bin/bash
# Moves the records from the plain database to the encrypted one, once (topend-move.service).
#
#   move    copies the records, compares them and writes status/database-moved, the one fact that
#           says which database counts. It leaves TopEnd stopped: `settle` always follows.
#   settle  makes everything else follow that file and starts TopEnd. It runs after every end of
#           `move`, also a kill (ExecStopPost), and can be repeated.
#   values  prints the lines of .env.prod that choose the database.
#   pull    fetches the images that are missing; one that lies on the server is never renewed.
#
# The logs of the deploy are public: the tools write to move.log (mode 600), and this script prints
# only which step passed or failed, never a record, a count or a key.
set -euo pipefail
umask 077

root=${TOPEND_ROOT:-/srv/topend}
env_file=${TOPEND_ENV_FILE:-.env.prod}
here=$(cd "$(dirname "$0")" && pwd)
plain_image=docker.io/library/mongo:8
encrypted_image=docker.io/percona/percona-server-mongodb:8.0.40-17
marker=$root/status/database-moved
log=$root/move.log
old=topend-move-old
new=topend-move-new

# Descriptor 9 is the lock: a child that inherited it would keep it after a kill.
docker() { command docker "$@" 9>&-; }
systemctl() { command systemctl --user "$@" 9>&-; }

say() { echo "move: $*"; }
fail() {
  say "$*"
  exit 1
}
quiet() { "$@" >> "$log" 2>&1; }

values() {
  if [ -e "$marker" ]; then
    printf 'TOPEND_DB_IMAGE=%s\nTOPEND_DB_DIR=%s\nTOPEND_DB_ENCRYPTED=true\n' "$encrypted_image" "$root/mongo-encrypted"
  else
    printf 'TOPEND_DB_IMAGE=%s\nTOPEND_DB_DIR=%s\nTOPEND_DB_ENCRYPTED=false\n' "$plain_image" "$root/mongo"
  fi
}

pull_missing() {
  docker image inspect "$1" > /dev/null 2>&1 || docker pull --quiet "$1"
}

pull() {
  pull_missing "$encrypted_image"
  [ -e "$marker" ] || pull_missing "$plain_image"
}

# flock(1) where there is one, else the same lock through perl (macOS, for the tests).
take_lock() {
  exec 9>> "$root/backup.lock"
  if command -v flock > /dev/null; then
    flock 9
  else
    perl -MFcntl=:flock -e 'open(my $f, ">&=", 9) or die; flock($f, LOCK_EX) or die'
  fi
}

env_value() { sed -n "s/^$1=//p" "$env_file"; }

# No network, and the passwords go in by name: an argument shows in the process list.
start_database() {
  local name=$1 image=$2 encrypted=$3 folder=$4
  MONGO_INITDB_ROOT_USERNAME=$(env_value MONGO_ROOT_USERNAME) \
  MONGO_INITDB_ROOT_PASSWORD=$(env_value MONGO_ROOT_PASSWORD) \
  TOPEND_DB_PASSWORD=$(env_value TOPEND_DB_PASSWORD) \
    quiet docker run --detach --pull never --network none --user 0:0 --name "$name" \
    -e MONGO_INITDB_ROOT_USERNAME -e MONGO_INITDB_ROOT_PASSWORD -e TOPEND_DB_PASSWORD \
    -e TOPEND_DB_ENCRYPTED="$encrypted" -e TOPEND_DB_MOVING=true -e PERCONA_TELEMETRY_DISABLE=1 \
    -v "$folder:/data/db:Z" -v "$root/status:/status:ro,z" -v "$root/keys:/keys:ro,z" \
    -v "$here/topend-mongo.sh:/topend-mongo.sh:ro,z" \
    -v "$here/mongo-init.js:/docker-entrypoint-initdb.d/topend-init.js:ro,z" \
    --entrypoint /bin/sh "$image" /topend-mongo.sh
}

# As the topend user, whose password the shell in the container reads from its environment.
as_topend() {
  docker exec "$1" mongosh --quiet --nodb --eval "
    const t = new Mongo('mongodb://topend:' + encodeURIComponent(process.env.TOPEND_DB_PASSWORD)
      + '@127.0.0.1:27017/topend?authSource=topend').getDB('topend');
    $2"
}

# On an empty folder the image first runs a temporary database, then replaces its own process.
is_ready() {
  local process
  process=$(docker exec "$1" sh -c 'tr "\0" " " < /proc/1/cmdline' 2>> "$log") || return 1
  case $process in mongod\ * | */mongod\ *) ;; *) return 1 ;; esac
  quiet as_topend "$1" 't.runCommand({ping: 1})'
}

wait_ready() {
  local _
  for _ in $(seq 1 120); do
    [ "$(docker inspect -f '{{.State.Running}}' "$1" 2>> "$log")" = true ] || return 1
    if is_ready "$1"; then return 0; fi
    sleep 1
  done
  return 1
}

# One line per collection: its name, its number of records and of indexes. "end" proves it is whole.
contents() {
  as_topend "$1" "
    for (const n of t.getCollectionInfos({type: 'collection'}).map(c => c.name).sort()) {
      if (!n.startsWith('system.')) print(JSON.stringify([n, t[n].countDocuments({}), t[n].getIndexes().length]));
    }
    print('end');" 2>> "$log"
}

# shellcheck disable=SC2016 # expanded by the shell in the container
password_file='umask 077; printf "password: \"%s\"\n" "$TOPEND_DB_PASSWORD" > /tmp/login.yaml;'
login='--host 127.0.0.1 --username topend --authenticationDatabase topend --config /tmp/login.yaml'

stream() {
  docker exec "$old" sh -euc "$password_file exec mongodump $login --db topend --archive" 2>> "$log" \
    | quiet docker exec -i "$new" sh -euc "$password_file exec mongorestore $login --archive"
}

stop_cleanly() {
  quiet docker stop -t 120 "$1" && [ "$(docker inspect -f '{{.State.ExitCode}}' "$1" 2>> "$log")" = 0 ]
}

# The files belong to the database's user, so root in a container deletes them.
empty_new_folder() {
  quiet docker run --rm --pull never --network none --user 0:0 -v "$root/mongo-encrypted:/folder:Z" \
    --entrypoint /bin/sh "$plain_image" -c 'find /folder -mindepth 1 -delete'
}

remove_containers() {
  local name
  for name in "$old" "$new"; do
    if quiet docker inspect "$name"; then
      quiet docker stop -t 60 "$name" || true
      quiet docker logs "$name" || true
      quiet docker rm -f "$name" || return 1
    fi
  done
}

# Waited for before the lock is taken: a run may itself be waiting for the lock.
# A failed run that waits for its next try is stopped; its erase marker starts it again later.
wait_for_run() {
  while :; do
    case $(systemctl show -p SubState --value "$1" 2>> "$log") in
      '' | dead | failed) return 0 ;;
      auto-restart* | stop-post) quiet systemctl stop "$1" ;;
    esac
    sleep 1
  done
}

move() {
  if [ -e "$marker" ]; then
    say "the records are already in the encrypted database"
    return 0
  fi
  touch "$log"
  chmod 600 "$log"
  : > "$log"

  quiet systemctl stop topend-erase.path topend-backup.timer || say "a backup unit was not there to stop"
  wait_for_run topend-erase.service
  wait_for_run topend-backup.service
  take_lock
  quiet systemctl stop topend.service || fail "TopEnd could not be stopped"
  say "TopEnd and the backups are stopped"

  remove_containers || fail "the containers of an earlier move could not be removed"
  empty_new_folder || fail "the encrypted database could not be emptied"
  start_database "$old" "$plain_image" false "$root/mongo" || fail "the old database did not start"
  wait_ready "$old" || fail "the old database did not start"
  start_database "$new" "$encrypted_image" true "$root/mongo-encrypted" || fail "the encrypted database did not start"
  wait_ready "$new" || fail "the encrypted database did not start"
  say "both databases run"

  (exec 9>&- && stream) || fail "the records could not be copied"
  say "the records are copied"

  local before after
  before=$(contents "$old") || fail "the old database could not be read"
  after=$(contents "$new") || fail "the encrypted database could not be read"
  case $before in *end) ;; *) fail "the old database could not be read" ;; esac
  [ "$before" = "$after" ] || fail "the encrypted database does not hold the same records"
  say "both databases hold the same number of records in every collection"

  stop_cleanly "$new" || fail "the encrypted database did not stop cleanly"
  sync
  date -u +%Y-%m-%dT%H:%M:%SZ > "$marker.new"
  sync
  mv "$marker.new" "$marker"
  sync
  say "the records are in the encrypted database"
}

write_values() {
  local next=$env_file.new
  rm -f "$next"
  { grep -vE '^TOPEND_DB_(IMAGE|DIR|ENCRYPTED)=' "$env_file" && values; } > "$next" || return 1
  chmod 600 "$next" && sync && mv "$next" "$env_file" && sync
}

# A plain file where the old folder was: an older compose file then starts on nothing at all.
set_old_folder_aside() {
  if [ -d "$root/mongo" ]; then
    if [ -d "$root/mongo-readable" ]; then rmdir "$root/mongo-readable" || return 1; fi
    mv "$root/mongo" "$root/mongo-readable" || return 1
  fi
  [ -e "$root/mongo" ] || echo "The records are in mongo-encrypted." > "$root/mongo"
}

set_readable_backups_aside() {
  local file
  for file in "$root"/backups/topend-*.archive.gz "$root"/backups/topend-*.archive.gz.part; do
    [ ! -e "$file" ] || mv "$file" "$root/backups-readable/" || return 1
  done
}

start_unit() {
  quiet systemctl start "$1" || {
    say "$1 did not start"
    return 1
  }
}

start_units() {
  local failed=0 unit
  start_unit topend.service || failed=1
  for unit in topend-erase.path topend-backup.timer; do
    if quiet systemctl is-enabled "$unit"; then start_unit "$unit" || failed=1; fi
  done
  return "$failed"
}

# Nothing is left to settle: a later deploy then does not wait for a slow backup to give back the lock.
is_settled() {
  local file
  [ -e "$marker" ] && [ -f "$root/mongo" ] || return 1
  [ "$(grep -E '^TOPEND_DB_(IMAGE|DIR|ENCRYPTED)=' "$env_file")" = "$(values)" ] || return 1
  for file in "$root"/backups/topend-*.archive.gz "$root"/backups/topend-*.archive.gz.part; do
    [ ! -e "$file" ] || return 1
  done
  ! quiet docker inspect "$old" && ! quiet docker inspect "$new"
}

settle() {
  local failed=0
  if is_settled; then
    start_units
    return
  fi
  take_lock || failed=1
  remove_containers || { say "a container of the move is still there"; failed=1; }
  if [ -e "$marker" ]; then
    write_values || { say "the values of the encrypted database could not be written"; failed=1; }
    quiet set_old_folder_aside || { say "the old database could not be set aside"; failed=1; }
    quiet set_readable_backups_aside || { say "the readable backups could not be set aside"; failed=1; }
    say "TopEnd uses the encrypted database"
  else
    empty_new_folder || { say "the encrypted database could not be emptied"; failed=1; }
    say "TopEnd uses the old database"
  fi
  start_units || failed=1
  return "$failed"
}

case ${1:-} in
  move | settle | values | pull) "$1" ;;
  *)
    echo "usage: topend-move.sh move|settle|values|pull" >&2
    exit 2
    ;;
esac
