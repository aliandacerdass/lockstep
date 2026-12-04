#!/usr/bin/env bash
# L1 smoke tests. Read-only by default.
#   1. eth_chainId == 202612
#   2. P-256 precompile (0x0100) returns ...01 for a known-good vector, empty for a broken one
#   3. TeleporterMessenger v1 code exists on the L1; warp precompile reports the L1's blockchain ID
#   4. ValidatorManager proxy implementation slot (0x1212... = not upgraded yet)
#   5. (only with CONFIRM=1) send a Teleporter message C-Chain -> L1 and wait for the receipt on the L1
#      (and with REVERSE=1 also L1 -> C-Chain). This spends a little test AVAX / STEP.
#
# Env: L1_RPC (e.g. https://<RPC_HOST>/rpc or http://127.0.0.1:9650/ext/bc/<id>/rpc)
#      L1_BLOCKCHAIN_ID (cb58)   CCHAIN_RPC (default Fuji public)
#      For step 5: PRIVATE_KEY in env (Fuji deployer; must hold AVAX on C-Chain and, for REVERSE, STEP on the L1)
# Needs: cast (Foundry), jq, python3.
set -euo pipefail
here="$(cd "$(dirname "$0")" && pwd)"
: "${L1_RPC:?missing L1_RPC}"
: "${L1_BLOCKCHAIN_ID:?missing L1_BLOCKCHAIN_ID}"
CCHAIN_RPC="${CCHAIN_RPC:-https://api.avax-test.network/ext/bc/C/rpc}"
TELEPORTER=0x253b2784c75e510dD0fF1da844684a1aC0aa5fcf
WARP=0x0200000000000000000000000000000000000005
P256=0x0000000000000000000000000000000000000100
CCHAIN_ID_HEX=0x7fc93d85c6d62c5b2ac0b519c87010ea5294012d1e407030d6acd0021cac10d5
L1_ID_HEX="$(python3 "$here/cb58-to-hex.py" "$L1_BLOCKCHAIN_ID" | awk '{print $3}')"
fail=0
check() { if [ "$2" = "$3" ]; then echo "PASS  $1"; else echo "FAIL  $1: got '$2', want '$3'"; fail=1; fi; }

# 1. chain ID
check "eth_chainId" "$(cast chain-id --rpc-url "$L1_RPC")" "202612"

# 2. P-256: vector from go-ethereum core/vm/testdata/precompiles/p256Verify.json ("CallP256Verify").
#    Verified on Fuji C-Chain on 2026-12-04: valid -> ...01, last byte changed -> 0x (empty, no revert).
VEC=0x4cee90eb86eaa050036147a12d49004b6b9c72bd725d39d4785011fe190f0b4da73bd4903f0ce3b639bbbf6e8e80d16931ff4bcf5993d58468e8fb19086e8cac36dbcd03009df8c59286b162af3bd7fcc0450c9aa81be5d10d312af6c66b1d604aebd3099c618202fcfe16ae7770b0c49ab5eadf74b754204a3bb6060e44eff37618b065f9832de4ca6ca971a7a1adc826d0f7c00181a5fb2ddf79ae00b4e10e
ONE=0x0000000000000000000000000000000000000000000000000000000000000001
check "P-256 valid signature returns 1" "$(cast call $P256 $VEC --rpc-url "$L1_RPC" 2>/dev/null)" "$ONE"
check "P-256 broken signature returns empty" "$(cast call $P256 "${VEC%?}f" --rpc-url "$L1_RPC" 2>/dev/null)" "0x"

# 3. Teleporter + warp
code_len=$(cast code $TELEPORTER --rpc-url "$L1_RPC" | wc -c | tr -d ' ')
if [ "$code_len" -gt 1000 ]; then echo "PASS  TeleporterMessenger code on L1 ($code_len hex chars)"; else echo "FAIL  no TeleporterMessenger code on L1"; fail=1; fi
check "warp getBlockchainID == L1 blockchain ID" "$(cast call $WARP 'getBlockchainID()(bytes32)' --rpc-url "$L1_RPC")" "$L1_ID_HEX"

# 4. validator manager proxy
impl=$(cast storage 0xfacade0000000000000000000000000000000000 0x360894a13ba1a3210667c828492db98dca3e2076cc3735a920a3ca505d382bbc --rpc-url "$L1_RPC")
echo "INFO  ValidatorManager proxy implementation slot: $impl (0x...1212... means not upgraded yet)"

if [ "${CONFIRM:-0}" != "1" ]; then
  echo "Read-only checks done (exit $fail). Re-run with CONFIRM=1 to send a Teleporter test message."
  exit $fail
fi

# 5. Teleporter C-Chain -> L1 (spends a little test AVAX)
: "${PRIVATE_KEY:?export PRIVATE_KEY (Fuji deployer) for the send test}"
DEST=0x000000000000000000000000000000000000dEaD   # an EOA: the message is received and its execution stored as failed; enough to prove delivery
SIG='sendCrossChainMessage((bytes32,address,(address,uint256),uint256,address[],bytes))'
send_and_wait() { # $1 src rpc, $2 dst rpc, $3 dst blockchain id hex, $4 label
  local id tx
  id=$(cast call $TELEPORTER 'getNextMessageID(bytes32)(bytes32)' "$3" --rpc-url "$1")
  tx=$(cast send $TELEPORTER "$SIG" "($3,$DEST,(0x0000000000000000000000000000000000000000,0),100000,[],0x4c4f434b53544550)" \
        --private-key "$PRIVATE_KEY" --rpc-url "$1" --json | jq -r .transactionHash)
  echo "INFO  $4 sent: tx $tx  messageID $id"
  local t0=$SECONDS
  while [ $((SECONDS - t0)) -lt 120 ]; do
    if [ "$(cast call $TELEPORTER 'messageReceived(bytes32)(bool)' "$id" --rpc-url "$2")" = "true" ]; then
      echo "PASS  $4 delivered in $((SECONDS - t0)) s (messageID $id)"; return 0
    fi
    sleep 2
  done
  echo "FAIL  $4 not delivered after 120 s: check 'docker logs icm-relayer'"; fail=1
}
send_and_wait "$CCHAIN_RPC" "$L1_RPC" "$L1_ID_HEX" "Teleporter C-Chain -> L1"
if [ "${REVERSE:-0}" = "1" ]; then
  send_and_wait "$L1_RPC" "$CCHAIN_RPC" "$CCHAIN_ID_HEX" "Teleporter L1 -> C-Chain"
fi
exit $fail
