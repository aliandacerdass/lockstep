#!/usr/bin/env bash
# End-to-end demo flow on Fuji with a software P-256 "device" key (stand-in for the phone's Keystore key).
# Steps: deposit junior+senior -> enroll device -> originate loan -> signed heartbeat -> wait until locked -> repay -> unlocked.
# Env: PRIVATE_KEY, FUJI_RPC_URL, DEMO_DEVICE_P256_KEY (hex), PY (python with `cryptography`), plus contract addresses below.
set -euo pipefail
R=${FUJI_RPC_URL:?}; PK=${PRIVATE_KEY:?}; DK=${DEMO_DEVICE_P256_KEY:?}; PY=${PY:-python3}
USDC=${USDC:-0x4B0a3494DfE605bEDD545c5c16e6282Ad79e562a}
POOL=${POOL:?}; SENIOR=${SENIOR:?}; JUNIOR=${JUNIOR:?}; DEVREG=${DEVREG:?}; HUB=${HUB:?}; LOCKS=${LOCKS:?}
ME=$(cast wallet address --private-key "$PK")
DIR=$(cd "$(dirname "$0")" && pwd)
tx() { cast send "$@" --private-key "$PK" --rpc-url "$R" --json | $PY -c "import sys,json;d=json.load(sys.stdin);print(d['transactionHash'], 'status', int(d['status'],16))"; }

if [ -z "${SKIP_DEPOSITS:-}" ]; then
echo "== deposits"
tx $USDC "approve(address,uint256)" $JUNIOR 200000000
echo "junior deposit:"; tx $JUNIOR "deposit(uint256,address)" 200000000 $ME
tx $USDC "approve(address,uint256)" $SENIOR 600000000
echo "senior deposit:"; tx $SENIOR "deposit(uint256,address)" 600000000 $ME
fi

echo "== enroll device"
DEVICE_ID=${DEVICE_ID:-$(cast keccak "lockstep-demo-device-$(date +%s)")}
KEYS=$($PY "$DIR/../p256/lockstep_sign.py" --key "$DK" --chain-id 43113 --hub $HUB --id $DEVICE_ID --loan-id 1 --seq 1 --anchor-hash 0x00 --value 0)
X=$(echo "$KEYS" | $PY -c "import sys,json;print(json.load(sys.stdin)['pubX'])"); Y=$(echo "$KEYS" | $PY -c "import sys,json;print(json.load(sys.stdin)['pubY'])")
echo "enroll:"; tx $DEVREG "enroll(bytes32,bytes32,bytes32,bytes32)" $DEVICE_ID $X $Y $(cast keccak "demo-software-key-no-attestation")

echo "== originate (DEMO profile: 1 day = 30 s)"
MODEL=$(cast keccak "DEMO-PHONE")
echo "originate:"; tx $POOL "originate((address,address,bytes32,bytes32,uint256,uint16,uint64,uint32,uint8))" "($ME,$ME,$DEVICE_ID,$MODEL,120000000,3000,30,12,0)"
LOAN=$(cast call $LOCKS "deviceView(bytes32)(uint256,uint8,uint64,bool,bool,uint256)" $DEVICE_ID --rpc-url $R | head -1)
echo "loanId=$LOAN"

echo "== heartbeat (P-256 verified onchain)"
ANCHOR=$(( $(cast block-number --rpc-url $R) - 2 )); AH=$(cast block $ANCHOR --field hash --rpc-url $R)
SIG=$($PY "$DIR/../p256/lockstep_sign.py" --key "$DK" --chain-id 43113 --hub $HUB --id $DEVICE_ID --loan-id $LOAN --seq 1 --anchor-hash $AH --value 0)
RR=$(echo "$SIG" | $PY -c "import sys,json;print(json.load(sys.stdin)['r'])"); SS=$(echo "$SIG" | $PY -c "import sys,json;print(json.load(sys.stdin)['s'])")
echo "heartbeat:"; tx $HUB "heartbeat(bytes32,uint64,uint256,uint8,bytes32,bytes32)" $DEVICE_ID 1 $ANCHOR 0 $RR $SS

echo "== wait for the loan to become overdue"
for i in $(seq 1 30); do
  LV=$(cast call $LOCKS "lockLevel(uint256)(uint8)" $LOAN --rpc-url $R); echo "t+$((i*10))s level=$LV"
  [ "$LV" = "3" ] && break; sleep 10
done

echo "== repay one instalment"
DUE=$(cast call $POOL "amountDue(uint256)(uint256)" $LOAN --rpc-url $R | awk '{print $1}')
echo "amountDue=$DUE (6 decimals)"
tx $USDC "approve(address,uint256)" $POOL $DUE
echo "repay:"; tx $POOL "repay(uint256,uint256)" $LOAN $DUE
echo "level after repay: $(cast call $LOCKS "lockLevel(uint256)(uint8)" $LOAN --rpc-url $R)"
echo "deviceView: $(cast call $LOCKS "deviceView(bytes32)(uint256,uint8,uint64,bool,bool,uint256)" $DEVICE_ID --rpc-url $R | tr '\n' ' ')"
