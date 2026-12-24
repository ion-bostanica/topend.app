#!/bin/sh
# Runs in the copy-backups container (docker-compose.prod.yml) after a dump, under the same lock.
#
#   daily    copies the encrypted archives to the storage outside the server, keeps the seven newest there.
#   replace  after an erase: copies the new archive, deletes every other one there, then clears the
#            erase markers that deployment/topend-erase.sh answered.
#
# It never mirrors the local folder, so a rebuilt, empty server cannot wipe the copies. Nothing is
# deleted before the new archive is seen in the storage. rclone gets the access from its environment,
# never as an argument, and writes to backup.log (mode 600): the logs of a deploy are public.
set -eu
umask 077
mode=${1:-}
backups=${BACKUPS_DIR:-/backups}
markers=${MARKERS_DIR:-/erase}
status=${STATUS_DIR:-/status}
keys=${KEYS_DIR:-/keys}
log=$backups/backup.log
answered=$status/erase-answered
archives='topend-*.archive.gz.gpg'

fail() {
  echo "$*" >&2
  exit 1
}

case $mode in
  daily) ;;
  replace)
    if [ ! -e "$answered" ]; then
      echo "no copy to replace"
      exit 0
    fi
    ;;
  *)
    echo "usage: topend-copy.sh daily|replace" >&2
    exit 2
    ;;
esac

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
# COPY_TARGET is set by the tests only.
target=${COPY_TARGET:-copies:$bucket}

newest=
for file in "$backups"/topend-*.archive.gz.gpg; do
  [ ! -e "$file" ] || newest=${file##*/}
done
[ -n "$newest" ] || fail "no encrypted backup to copy"

# Every archive the storage lacks, so one whose upload failed yesterday arrives today.
rclone copy "$backups" "$target" --max-depth 1 --include "$archives" >> "$log" 2>&1 \
  || fail "the backup could not be copied"
names=$(rclone lsf "$target" --files-only --max-depth 1 --include "$archives" 2>> "$log") \
  || fail "the copies could not be listed"
case "
$names
" in
  *"
$newest
"*) ;;
  *) fail "the new copy did not arrive" ;;
esac
date -u +%Y-%m-%dT%H:%M:%SZ > "$status/last-copy.new"
mv "$status/last-copy.new" "$status/last-copy"

if [ "$mode" = daily ]; then
  old=$(echo "$names" | sort -r | tail -n +8)
else
  old=$(echo "$names" | while IFS= read -r name; do [ "$name" = "$newest" ] || echo "$name"; done)
fi
echo "$old" | while IFS= read -r name; do
  [ -z "$name" ] || rclone deletefile "$target/$name" < /dev/null >> "$log" 2>&1 || exit 1
done || fail "an old copy could not be deleted"

if [ "$mode" = replace ]; then
  while IFS= read -r marker; do rm -f "${markers:?}/${marker:?}"; done < "$answered"
  rm -f "${answered:?}"
fi
echo "copied outside the server: $newest"
