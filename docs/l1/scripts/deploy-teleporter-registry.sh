#!/usr/bin/env bash
# OPTIONAL. Deploy TeleporterRegistry v1.0.0 on the L1 with entry (1 -> TeleporterMessenger 0x253b...).
# LOCKSTEP contracts call the messenger directly, so this is only needed for registry-based apps.
# Read-only unless CONFIRM=1 (then it sends 1 L1 transaction paid in STEP from PRIVATE_KEY,
# which must be a contractDeployerAllowList admin/enabled address).
#
# Env: L1_RPC, PRIVATE_KEY (only with CONFIRM=1)
set -euo pipefail
: "${L1_RPC:?missing L1_RPC}"
TELEPORTER=0x253b2784c75e510dD0fF1da844684a1aC0aa5fcf
URL=https://github.com/ava-labs/icm-contracts/releases/download/v1.0.0/TeleporterRegistry_Bytecode_v1.0.0.txt
work="$(mktemp -d)"
curl -sSfL "$URL" -o "$work/registry.txt"
code="$(tr -d ' \n\r' < "$work/registry.txt")"
[[ "$code" == 0x* ]] || code="0x$code"
args="$(cast abi-encode 'constructor((uint256,address)[])' "[(1,$TELEPORTER)]")"
echo "TeleporterRegistry v1.0.0 creation code: $(( (${#code} - 2) / 2 )) bytes; constructor entry (1, $TELEPORTER)"
echo "L1 chainId: $(cast chain-id --rpc-url "$L1_RPC")"
if [ "${CONFIRM:-0}" != "1" ]; then echo "read-only; re-run with CONFIRM=1 to deploy"; exit 0; fi
: "${PRIVATE_KEY:?export PRIVATE_KEY}"
cast send --create "${code}${args#0x}" --private-key "$PRIVATE_KEY" --rpc-url "$L1_RPC" --json \
  | jq '{transactionHash, contractAddress, status}'
