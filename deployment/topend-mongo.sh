#!/bin/sh
# Starts the database in the mongo container (docker-compose.prod.yml) and in the two containers of
# the move (deployment/topend-move.sh), encrypted or plain as TOPEND_DB_ENCRYPTED says. It refuses
# the database that /status/database-moved rules out: once that file exists only the encrypted one
# holds the records, and before it only the plain one does. TOPEND_DB_MOVING is set by the move
# alone, which fills the encrypted database before that file exists.
set -eu
moved=/status/database-moved

if [ "$TOPEND_DB_ENCRYPTED" != true ]; then
  if [ -e "$moved" ]; then
    echo "refused: the records moved to the encrypted database" >&2
    exit 1
  fi
  exec docker-entrypoint.sh mongod
fi

if [ ! -e "$moved" ] && [ "${TOPEND_DB_MOVING:-}" != true ]; then
  echo "refused: the records are still in the plain database" >&2
  exit 1
fi

# The database drops to uid 1001 and accepts a key file only its own user can read.
key=/tmp/data-key
rm -f "$key"
(umask 077 && cat /keys/data-key > "$key")
chown 1001 "$key"
exec /entrypoint.sh mongod --enableEncryption --encryptionKeyFile "$key"
