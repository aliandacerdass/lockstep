#!/usr/bin/env bash
# Fill docs/l1/relayer-config.json with the new L1's IDs. Local only; the key is NOT written
# (the relayer reads it from the ACCOUNT_PRIVATE_KEY env var set in docker-compose).
#
# Env: L1_SUBNET_ID, L1_BLOCKCHAIN_ID (cb58, from `platform-cli subnet create` / `chain create`)
#      OUT (optional, default ./relayer/config.json)
set -euo pipefail
here="$(cd "$(dirname "$0")/.." && pwd)"
out="${OUT:-./relayer/config.json}"
: "${L1_SUBNET_ID:?missing L1_SUBNET_ID}"
: "${L1_BLOCKCHAIN_ID:?missing L1_BLOCKCHAIN_ID}"
for v in "$L1_SUBNET_ID" "$L1_BLOCKCHAIN_ID"; do
  [[ "$v" =~ ^[1-9A-HJ-NP-Za-km-z]{48,51}$ ]] || { echo "not a cb58 ID: $v" >&2; exit 1; }
done
mkdir -p "$(dirname "$out")" "$(dirname "$out")/storage"
sed -e "s/__L1_SUBNET_ID__/$L1_SUBNET_ID/g" -e "s/__L1_BLOCKCHAIN_ID__/$L1_BLOCKCHAIN_ID/g" \
  "$here/relayer-config.json" > "$out"
jq -e . "$out" > /dev/null
if grep -q '__L1_' "$out"; then echo "unfilled placeholder in $out" >&2; exit 1; fi
echo "wrote $out"
jq -r '.["source-blockchains"][] | "source \(.["blockchain-id"]) via \(.["rpc-endpoint"]["base-url"])"' "$out"
