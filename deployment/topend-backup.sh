#!/bin/sh
# Runs in the backup container (docker-compose.prod.yml), started by topend-backup.service: one
# encrypted dump, and the seven newest archives kept. deployment/topend-erase.sh reads this file for
# write_archive. The dump passes from mongodump to gpg through a named pipe, so its text is in no
# file, and each of the two can fail the run. The tools write to backup.log (mode 600): the logs of
# a deploy are public.
set -eu
umask 077
backups=${BACKUPS_DIR:-/backups}
key=${KEYS_DIR:-/keys}/data-key
log=$backups/backup.log
dump=
seal=

fail() {
  echo "$*" >&2
  exit 1
}

stop() {
  for process in $dump $seal; do kill "$process" 2>/dev/null || true; done
  wait
  exit 143
}

# Leaves the new archive's name in $name. A run that fails or is stopped leaves no file of its own.
write_archive() {
  name=topend-$(date -u +%Y%m%dT%H%M%SZ).archive.gz.gpg
  part=$backups/$name.part
  work=$(mktemp -d "${TMPDIR:-/tmp}/dump.XXXXXX")
  trap 'rm -rf "${work:?}" "${part:?}"' EXIT
  trap stop HUP INT TERM
  : > "$log"
  printf 'password: "%s"\n' "$TOPEND_DB_PASSWORD" > "$work/login.yaml"
  mkfifo "$work/dump"

  # In the background: the shell runs a signal's trap during `wait`, not during a foreground command.
  # The pipe is opened first, so a fault in the archive's file cannot leave mongodump waiting.
  # With --s2k-count gpg needs no agent, which would outlive it.
  set -- gpg --batch --no-tty --quiet --homedir "$work" --pinentry-mode loopback --passphrase-file "$key"
  "$@" --symmetric --cipher-algo AES256 --s2k-count 65011712 < "$work/dump" > "$part" 2>> "$log" &
  seal=$!
  mongodump --host mongo --username topend --authenticationDatabase topend --db topend \
    --config "$work/login.yaml" --gzip --archive > "$work/dump" 2>> "$log" &
  dump=$!
  failed=
  wait "$dump" || failed="the dump failed"
  dump=
  wait "$seal" || failed=${failed:-the encryption failed}
  seal=
  [ -z "$failed" ] || fail "no backup written: $failed"
  [ -n "$("$@" --decrypt "$part" 2>> "$log" | head -c 1 | od -An -tx1)" ] \
    || fail "no backup written: the archive is empty or does not open"

  # The lock lets one run in at a time: any other half-written file is from a run that was killed.
  for file in "$backups"/topend-*.part; do
    [ "$file" = "$part" ] || rm -f "${file:?}"
  done
  mv "$part" "$backups/$name"
  sync
}

daily() {
  write_archive
  for file in "$backups"/topend-*.archive.gz "$backups"/topend-*.archive.gz.gpg; do
    [ ! -e "$file" ] || echo "$file"
  done | sort -r | tail -n +8 | while IFS= read -r file; do rm -f "${file:?}"; done
  echo "backup written: $name"
}

[ "${0##*/}" != topend-backup.sh ] || daily
