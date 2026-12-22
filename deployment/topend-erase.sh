#!/bin/sh
# Runs in the erase-backups container (docker-compose.prod.yml), started by topend-erase.service:
# a fresh dump, then every older archive deleted, then the markers that asked for it. A dump that
# fails or is stopped deletes nothing but its own half-written file and leaves the markers, so the
# service tries again.
set -eu
umask 077
backups=${BACKUPS_DIR:-/backups}
markers=${MARKERS_DIR:-/erase}

# Only these are cleared at the end: a marker written while the dump runs needs a later dump.
asked=$(find "$markers" -maxdepth 1 -name '*.marker')
if [ -z "$asked" ]; then
  echo "no erase marker"
  exit 0
fi

conf=$(mktemp "${TMPDIR:-/tmp}/dump.XXXXXX")
name=topend-$(date -u +%Y%m%dT%H%M%SZ).archive.gz
dump=
trap 'rm -f "$conf" "$backups/$name.part"' EXIT
trap '[ -z "$dump" ] || kill "$dump" 2>/dev/null || true; exit 143' HUP INT TERM
printf 'password: "%s"\n' "$TOPEND_DB_PASSWORD" > "$conf"

# In the background: the shell runs a signal's trap during `wait`, not during a foreground command.
mongodump --host mongo --username topend --authenticationDatabase topend --db topend \
  --config "$conf" --gzip --archive="$backups/$name.part" &
dump=$!
wait "$dump"
[ -s "$backups/$name.part" ]

# Half-written dumps go first: a daily backup still running then fails instead of adding an old copy.
find "$backups" -maxdepth 1 -name 'topend-*.archive.gz.part' ! -name "$name.part" -exec rm -f {} +
mv "$backups/$name.part" "$backups/$name"
find "$backups" -maxdepth 1 -name 'topend-*.archive.gz' ! -name "$name" -exec rm -f {} +

echo "$asked" | while IFS= read -r marker; do rm -f "$marker"; done
echo "backups replaced by $name"
