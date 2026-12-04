#!/usr/bin/env bash
# Read-only health check of the node, the L1 and its validator. Sends no transactions.
#
# Env: NODE (default http://127.0.0.1:9650), L1_SUBNET_ID, L1_BLOCKCHAIN_ID (optional),
#      PCHAIN (default https://api.avax-test.network/ext/bc/P)
set -uo pipefail
NODE="${NODE:-http://127.0.0.1:9650}"
PCHAIN="${PCHAIN:-https://api.avax-test.network/ext/bc/P}"

rpc() { curl -s -m 10 -X POST -H 'content-type: application/json' --data "$2" "$1"; }

echo "== node identity (record NodeID + BLS public key)"
rpc "$NODE/ext/info" '{"jsonrpc":"2.0","id":1,"method":"info.getNodeID"}' | jq -c '.result // .'
rpc "$NODE/ext/info" '{"jsonrpc":"2.0","id":1,"method":"info.getNodeVersion"}' | jq -c '.result | {version, rpcProtocolVersion}'
echo "== P-Chain bootstrapped?"
rpc "$NODE/ext/info" '{"jsonrpc":"2.0","id":1,"method":"info.isBootstrapped","params":{"chain":"P"}}' | jq -c '.result // .'
echo "== peers: $(rpc "$NODE/ext/info" '{"jsonrpc":"2.0","id":1,"method":"info.peers"}' | jq '.result.numPeers // "?"')"

if [ -n "${L1_BLOCKCHAIN_ID:-}" ]; then
  echo "== L1 chain bootstrapped?"
  rpc "$NODE/ext/info" "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"info.isBootstrapped\",\"params\":{\"chain\":\"$L1_BLOCKCHAIN_ID\"}}" | jq -c '.result // .'
  L1="$NODE/ext/bc/$L1_BLOCKCHAIN_ID/rpc"
  echo "== L1 eth_chainId (expect 0x31774 = 202612) / block number"
  rpc "$L1" '{"jsonrpc":"2.0","id":1,"method":"eth_chainId","params":[]}' | jq -c '.result // .'
  rpc "$L1" '{"jsonrpc":"2.0","id":1,"method":"eth_blockNumber","params":[]}' | jq -c '.result // .'
fi

if [ -n "${L1_SUBNET_ID:-}" ]; then
  echo "== P-Chain view of the subnet (isL1, manager)"
  rpc "$PCHAIN" "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"platform.getSubnet\",\"params\":{\"subnetID\":\"$L1_SUBNET_ID\"}}" | jq -c '.result // .'
  echo "== L1 validators (balance in nAVAX; fee ~512 nAVAX/s = ~1.33 AVAX per 30 days at current Fuji price)"
  rpc "$PCHAIN" "{\"jsonrpc\":\"2.0\",\"id\":1,\"method\":\"platform.getCurrentValidators\",\"params\":{\"subnetID\":\"$L1_SUBNET_ID\"}}" \
    | jq -c '.result.validators[]? | {nodeID, validationID, weight, balance}'
  echo "== current L1 validator fee price (nAVAX per second)"
  rpc "$PCHAIN" '{"jsonrpc":"2.0","id":1,"method":"platform.getValidatorFeeState","params":{}}' | jq -c '.result // .'
fi
