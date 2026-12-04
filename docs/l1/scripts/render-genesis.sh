#!/usr/bin/env bash
# Fill the placeholders in docs/l1/genesis.json and write a ready-to-use genesis.
# Local only: no network calls, no transactions.
#
# Env (public addresses only, never private keys):
#   ADMIN_EOA              operator/deployer EOA (the Fuji key in .env). Admin of every precompile,
#                          owner of the ValidatorManager ProxyAdmin, 1,000,000 STEP.
#   ADMIN_2                second admin (teammate's EOA). Admin of every precompile, 100,000 STEP.
#   ICM_RELAYER_ADDR       ICM relayer EOA. txAllowList "enabled", 10,000 STEP.
#   HEARTBEAT_RELAYER_ADDR phone-heartbeat relayer EOA. txAllowList "enabled", 10,000 STEP.
#   GENESIS_TIMESTAMP      optional, unix seconds; defaults to now.
#   OUT                    optional output path; defaults to ./genesis.rendered.json
#
# Usage: ADMIN_EOA=0x.. ADMIN_2=0x.. ICM_RELAYER_ADDR=0x.. HEARTBEAT_RELAYER_ADDR=0x.. \
#        ./render-genesis.sh
set -euo pipefail

here="$(cd "$(dirname "$0")/.." && pwd)"
tmpl="$here/genesis.json"
out="${OUT:-./genesis.rendered.json}"
ts="${GENESIS_TIMESTAMP:-$(date +%s)}"

need() { [ -n "${!1:-}" ] || { echo "missing env $1" >&2; exit 1; }; }
for v in ADMIN_EOA ADMIN_2 ICM_RELAYER_ADDR HEARTBEAT_RELAYER_ADDR; do need "$v"; done

norm() { # strip 0x, lowercase, check 40 hex chars
  local a="${1#0x}"; a="$(echo "$a" | tr 'A-F' 'a-f')"
  [[ "$a" =~ ^[0-9a-f]{40}$ ]] || { echo "not an address: $1" >&2; exit 1; }
  echo "$a"
}
a1="$(norm "$ADMIN_EOA")"; a2="$(norm "$ADMIN_2")"
r1="$(norm "$ICM_RELAYER_ADDR")"; r2="$(norm "$HEARTBEAT_RELAYER_ADDR")"

# Duplicate alloc keys would silently drop balances: all four must differ.
if [ "$(printf '%s\n' "$a1" "$a2" "$r1" "$r2" | sort -u | wc -l | tr -d ' ')" != 4 ]; then
  echo "ADMIN_EOA, ADMIN_2, ICM_RELAYER_ADDR, HEARTBEAT_RELAYER_ADDR must be 4 different addresses" >&2; exit 1
fi
[[ "$ts" =~ ^[0-9]+$ ]] || { echo "GENESIS_TIMESTAMP must be unix seconds" >&2; exit 1; }
tshex="$(printf '0x%x' "$ts")"

sed -e "s/__ADMIN_EOA__/$a1/g" \
    -e "s/__ADMIN_2__/$a2/g" \
    -e "s/__ICM_RELAYER__/$r1/g" \
    -e "s/__HEARTBEAT_RELAYER__/$r2/g" \
    -e "s/\"__GENESIS_TIMESTAMP_DEC__\"/$ts/g" \
    -e "s/__GENESIS_TIMESTAMP_HEX__/$tshex/g" \
    "$tmpl" > "$out"

jq -e . "$out" > /dev/null || { echo "rendered genesis is not valid JSON" >&2; exit 1; }
if grep -q '__[A-Z0-9_]*__' "$out"; then echo "unfilled placeholder left in $out" >&2; exit 1; fi
size=$(wc -c < "$out" | tr -d ' ')
[ "$size" -lt 1000000 ] || { echo "genesis is ${size} bytes; CreateChainTx limit is 1 MB" >&2; exit 1; }

echo "wrote $out (${size} bytes)"
jq -r '"chainId=\(.config.chainId)  timestamp=\(.timestamp)  precompiles=\(.config | keys | map(select(endswith("Config"))) | join(","))"' "$out"
jq -r '.config.txAllowListConfig | "txAllowList admins=\(.adminAddresses|join(",")) enabled=\(.enabledAddresses|join(","))"' "$out"
