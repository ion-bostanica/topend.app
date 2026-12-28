#!/bin/bash
# Replaces the records in production with those of one encrypted archive of /srv/topend/backups
# (deployment/README.md, "Restore an encrypted backup into production"). Run by hand, as the
# runner's account, with the api container stopped and the database running:
#
#   bash deployment/topend-restore.sh topend-<UTC time>.archive.gz.gpg
#
# The backup units stay stopped from before the load until it is complete: an erase marker would
# otherwise replace every archive with a half-loaded database. Every erase that waits gets a new
# seven days, so the service deletes nothing at its start that the owner could still undo (ADR 0020).
# The sync with Garmin is stopped until the owner starts it, because the backup can hold a removed
# key (ADR 0021).
#
# The tools write to restore.log (mode 600); this script prints only which step passed or failed,
# never a record, a count or a key. TOPEND_ROOT, TOPEND_API and TOPEND_MONGO are set by the tests only.
set -euo pipefail
umask 077

root=${TOPEND_ROOT:-/srv/topend}
api=${TOPEND_API:-topend-api}
mongo=${TOPEND_MONGO:-topend-mongo}
log=$root/restore.log
units=(topend-backup.timer topend-erase.path)
state=untouched

# Descriptor 9 is the lock: a child that inherited it would keep it after a kill.
docker() { command docker "$@" 9>&-; }
systemctl() { command systemctl --user "$@" 9>&-; }

say() { echo "restore: $*"; }
fail() {
  say "$*"
  exit 1
}
quiet() { "$@" >> "$log" 2>&1; }

at_the_end() {
  case $state in
    stopped)
      say "the records in production are as they were"
      say "TopEnd and the backup units stay stopped: run the restore again, or start them (deployment/README.md)"
      ;;
    replacing)
      say "the records in production are NOT complete, and every backup is still there"
      say "TopEnd and the backup units stay stopped: do not start them, run the restore again"
      ;;
  esac
}
trap at_the_end EXIT

# flock(1) where there is one, else the same lock through perl (macOS, for the tests).
take_lock() {
  exec 9>> "$root/backup.lock"
  if command -v flock > /dev/null; then
    flock 9
  else
    perl -MFcntl=:flock -e 'open(my $f, ">&=", 9) or die; flock($f, LOCK_EX) or die'
  fi
}

# Waited for before the lock is taken: a run may itself be waiting for the lock.
# A failed run that waits for its next try is stopped; its erase marker starts it again later.
wait_for_run() {
  local run
  while :; do
    run=$(systemctl show -p SubState --value "$1" 2>> "$log") || fail "the state of a backup unit could not be read"
    case $run in
      '' | dead | failed) return 0 ;;
      auto-restart* | stop-post) quiet systemctl stop "$1" || true ;;
    esac
    sleep 1
  done
}

refuse_while_the_service_runs() {
  local running
  running=$(docker ps --quiet --filter "name=^$api\$" 2>> "$log") || fail "refused: the containers could not be listed"
  [ -z "$running" ] || fail "refused: TopEnd runs, stop it first (docker stop $api)"
}

# As the topend user, whose password the shell in the container reads from its environment.
as_topend() {
  docker exec "$mongo" mongosh --quiet --nodb --eval "
    const t = new Mongo('mongodb://topend:' + encodeURIComponent(process.env.TOPEND_DB_PASSWORD)
      + '@127.0.0.1:27017/topend?authSource=topend').getDB('topend');
    $1"
}

# The archive reaches the container through its input, so a killed restore ends there too, and no
# file holds its text.
# shellcheck disable=SC2016 # expanded by the shell in the container
open_archive='
  umask 077
  work=$(mktemp -d)
  trap "rm -rf $work" EXIT
  open() {
    gpg --batch --no-tty --quiet --homedir "$work" --pinentry-mode loopback --passphrase-file /keys/data-key --decrypt
  }'

# Reads to the end, where gpg finds a cut or changed archive; a dump starts as gzip does.
# shellcheck disable=SC2016
check='
  start=$(open | { head -c 2; cat > /dev/null; } | od -An -tx1 | tr -d " \n")
  [ "$start" = 1f8b ]'

# The topend user may drop every collection, but not the database itself.
drop="
  for (const {name} of t.getCollectionInfos()) if (!name.startsWith('system.')) t.getCollection(name).drop();
  if (t.getCollectionNames().some(name => !name.startsWith('system.'))) throw new Error('not empty');"

# Without --stopOnError a record that does not load is only a line in the log.
# shellcheck disable=SC2016
load='
  printf "password: \"%s\"\n" "$TOPEND_DB_PASSWORD" > "$work/login.yaml"
  open | mongorestore --host 127.0.0.1 --username topend --authenticationDatabase topend \
    --config "$work/login.yaml" --stopOnError --gzip --archive'

# One update, so no erase is seen with its new state and its old deadline. An erase that is being
# undone goes on being undone.
# shellcheck disable=SC2016 # MongoDB's own field names
new_deadlines='
  const now = new Date();
  const deleting = {$eq: ["$state", "deleting"]};
  t.erases.updateMany({state: {$in: ["erasing", "waiting", "deleting"]}}, [{$set: {
    deleteAt: new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000),
    since: {$cond: [deleting, now, "$since"]},
    state: {$cond: [deleting, "waiting", "$state"]},
  }}]);'

# The same change as the app's own stop. A backup without the document gets none.
# shellcheck disable=SC2016
stop_sync='
  t.wearable_sync.updateOne({_id: "garmin"}, {
    $set: {stoppedBy: "restore"},
    $unset: {trouble: "", missing: "", againAt: ""},
  });'

in_container() { quiet docker exec -i "$mongo" bash -euo pipefail -c "$open_archive$1" < "$archive"; }

case ${1:-} in
  */*) name= ;;
  topend-*.archive.gz.gpg) name=$1 ;;
  *) name= ;;
esac
if [ $# -ne 1 ] || [ -z "$name" ]; then
  echo "usage: topend-restore.sh topend-<UTC time>.archive.gz.gpg" >&2
  exit 2
fi
archive=$root/backups/$name

touch "$log"
chmod 600 "$log"
: > "$log"
[ -r "$archive" ] || fail "refused: no such archive among the backups"
refuse_while_the_service_runs
quiet as_topend 't.runCommand({ping: 1})' || fail "refused: the database does not answer"

state=stopped
quiet systemctl stop "${units[@]}" || fail "the backup units could not be stopped"
wait_for_run topend-erase.service
wait_for_run topend-backup.service
take_lock
say "the backups are stopped"

[ -r "$archive" ] || fail "the archive is gone: a backup or an erase that was still running deleted it"
in_container "$check" || fail "the archive does not open: another key, or it is damaged"
say "the archive opens to its end"

refuse_while_the_service_runs
state=replacing
quiet as_topend "$drop" || fail "the present records could not be dropped"
in_container "$load" || fail "the archive could not be loaded"
say "the records are loaded"
quiet as_topend "$new_deadlines" || fail "the waiting erases did not get their new seven days"
say "every waiting erase has a new seven days"
quiet as_topend "$stop_sync" || fail "the sync with Garmin could not be stopped"
say "nothing is fetched from Garmin until you start the sync in Settings"

state=restored
say "restored: repeat every erase you made since that backup, its records are back"
quiet systemctl start "${units[@]}" || fail "the backup units did not start: start them by hand, then TopEnd"
say "the backup units run again; start TopEnd now"
