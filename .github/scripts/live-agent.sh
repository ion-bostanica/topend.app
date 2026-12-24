#!/usr/bin/env bash
# The weekly run of ExtractionAgentIT (quality.yml, ADR 0016) and the result of each check it feeds:
#   live-agent.sh run                    takes the two photos and records what it measured
#   live-agent.sh FF-C2|FF-R1|FF-E1      prints that check's result from the record
set -euo pipefail
cd "$(dirname "$0")/../.."

record=${LIVE_AGENT_RECORD:-$PWD/api/target/live-agent.properties}
id=${1:?run or the id of a check}

value() { sed -n "/^$1=/{s/^$1=//p;q;}" "$record" 2>/dev/null || true; }

not_measured() {
  echo "::warning title=$id not measured::$1"
  exit 0
}

measured() {
  local number
  number=$(value "$1")
  [ -n "$number" ] || not_measured "the agent gave no result for the $2 photo"
  echo "::notice title=$id::$number $3"
}

if [ "$id" = run ]; then
  mkdir -p "$(dirname "$record")"
  rm -f "$record"
  for key in ANTHROPIC_API_KEY FDC_API_KEY; do
    if [ -z "${!key:-}" ]; then
      echo "unmeasured=the secret $key is missing" > "$record"
      echo "Not run: the secret $key is missing"
      exit 0
    fi
  done
  cd api
  LIVE_AGENT_RECORD=$record exec ./mvnw -B test -Dtest=ExtractionAgentIT
fi

reason=$(value unmeasured)
[ -z "$reason" ] || not_measured "$reason"

case $id in
  FF-C2)
    failed=
    for photo in one-food full-plate; do
      foods=$(value "$photo.foods")
      [ -n "$foods" ] || not_measured "the live test did not finish, see the step before"
      [ "$foods" -gt 0 ] || failed="$failed $photo"
    done
    if [ -n "$failed" ]; then
      echo "::error title=$id::no food found on:$failed"
      exit 1
    fi
    echo "Both photos gave a food"
    ;;
  FF-R1) measured one-food.seconds one-food seconds ;;
  FF-E1) measured full-plate.tokens full-plate tokens ;;
  *) echo "unknown check $id" >&2; exit 2 ;;
esac
