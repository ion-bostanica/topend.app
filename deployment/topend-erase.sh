#!/bin/sh
# Runs in the erase-backups container (docker-compose.prod.yml), started by topend-erase.service:
# a fresh encrypted dump, then every older archive, the readable backups and the database that no
# longer counts deleted. A dump that fails or is stopped deletes nothing but its own half-written
# file. The markers stay: deployment/topend-copy.sh clears those named in erase-answered, once the
# copies outside the server are replaced too. Until then the service tries again.
set -eu
# shellcheck source=deployment/topend-backup.sh
. "$(dirname "$0")/topend-backup.sh"
markers=${MARKERS_DIR:-/erase}
status=${STATUS_DIR:-/status}
backups_readable=${BACKUPS_READABLE_DIR:-/backups-readable}
mongo_readable=${MONGO_READABLE_DIR:-/mongo-readable}
mongo_encrypted=${MONGO_ENCRYPTED_DIR:-/mongo-encrypted}

empty() { rm -rf -- "${1:?}"/* "${1:?}"/.[!.]* "${1:?}"/..?*; }

rm -f "${status:?}/erase-answered"
# Only these are cleared at the end: a marker written while the dump runs needs a later dump.
asked=$(for marker in "$markers"/*.marker; do [ ! -e "$marker" ] || echo "${marker##*/}"; done)
if [ -z "$asked" ]; then
  echo "no erase marker"
  exit 0
fi

write_archive
for file in "$backups"/topend-*.archive.gz "$backups"/topend-*.archive.gz.gpg; do
  [ "$file" = "$backups/$name" ] || rm -f "${file:?}"
done
empty "$backups_readable"
# Before the move the encrypted folder can only hold what a failed or killed move left there.
if [ -e "$status/database-moved" ]; then empty "$mongo_readable"; else empty "$mongo_encrypted"; fi

echo "$asked" > "$status/erase-answered"
echo "backups on the server replaced by $name"
