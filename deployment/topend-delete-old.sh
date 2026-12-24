#!/bin/bash
# Deletes the old database and the readable backups for good, on the owner's yes. Started by
# .github/workflows/database.yml, which holds /srv/topend/backup.lock around it; its argument is the
# text the owner typed. It refuses until the records have moved and the owner's saved key has opened
# a copy at least seven days ago (deployment/topend-prove-key.sh).
#
# The logs of the workflow are public: the tools write to delete-old.log (mode 600).
set -euo pipefail
umask 077

root=${TOPEND_ROOT:-/srv/topend}
proof=$root/status/key-proven
log=$root/delete-old.log

refuse() {
  echo "delete-old: nothing deleted: $*"
  exit 1
}

[ "${1:-}" = "delete the old database" ] || refuse "the confirmation must read: delete the old database"
[ -e "$root/status/database-moved" ] || refuse "the records are not in the encrypted database yet"
[ -s "$proof" ] || refuse "the saved key has not opened a copy yet; run prove-key first"
proven=$(LC_ALL=C tr '\0' x < "$proof")
case $proven in
  '' | *[!0-9]*) refuse "the time of the key proof cannot be read" ;;
esac
[ $(($(date -u +%s) - proven)) -ge $((7 * 24 * 60 * 60)) ] || refuse "the key proof is less than seven days old"

# The move sets both aside; what it left behind would survive this run unseen.
[ ! -d "$root/mongo" ] || refuse "the old database is not set aside yet; run the deploy again"
for file in "$root"/backups/topend-*.archive.gz "$root"/backups/topend-*.archive.gz.part; do
  [ ! -e "$file" ] || refuse "a readable backup is not set aside yet; run the deploy again"
done

: > "$log"
chmod 600 "$log"
# The files belong to the database's user, so root in a container deletes them. It sees these two
# folders only.
docker run --rm --network none --user 0:0 \
  -v "$root/mongo-readable:/mongo-readable:z" -v "$root/backups-readable:/backups-readable:z" \
  --entrypoint /bin/sh docker.io/percona/percona-server-mongodb:8.0.40-17 -euc '
    for folder in /mongo-readable /backups-readable; do
      rm -rf -- "$folder"/* "$folder"/.[!.]* "$folder"/..?*
      left=$(ls -A "$folder")
      [ -z "$left" ]
    done' >> "$log" 2>&1 || {
  echo "delete-old: the old data could not be deleted completely; run it again"
  exit 1
}
echo "delete-old: the old database and the readable backups are deleted"
