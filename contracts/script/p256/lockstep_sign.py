#!/usr/bin/env python3
"""Reference signer for LOCKSTEP heartbeats and lock receipts (mirrors HeartbeatHub).

The relayer and the Kotlin app must produce exactly these bytes:

    payload = typehash || chainId || hub || id || loanId || seq || anchorBlockHash || value
              (8 x 32-byte big-endian words = abi.encode(...), 256 bytes)
    digest  = sha256(payload)            # Android SHA256withECDSA hashes the payload itself
    (r, s)  = ECDSA-P256(digest), then s := N - s if s > N/2   (low-s, required by OpenZeppelin)

    typehash = keccak256("LOCKSTEP_HEARTBEAT_V1")     for heartbeat(..., state, ...)
             = keccak256("LOCKSTEP_LOCK_RECEIPT_V1")  for lockReceipt(..., appliedLevel, ...)

Requires: pip install cryptography   (keccak typehashes are hard-coded below).

Usage:
    python lockstep_sign.py --key 0x<p256 private key> --chain-id 43113 --hub 0x... \
        --id 0x<deviceId> --loan-id 1 --seq 1 --anchor-hash 0x<blockhash(anchor)> --value 0 [--receipt]
Prints JSON: pubX, pubY, payload, digest, r, s, and `precompileInput` (digest||r||s||x||y for 0x0100).
"""

import argparse
import hashlib
import json

from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.asymmetric import ec
from cryptography.hazmat.primitives.asymmetric.utils import decode_dss_signature

N = 0xFFFFFFFF00000000FFFFFFFFFFFFFFFFBCE6FAADA7179E84F3B9CAC2FC632551
# keccak256("LOCKSTEP_HEARTBEAT_V1") / keccak256("LOCKSTEP_LOCK_RECEIPT_V1"); check with `cast keccak`.
HB_TYPEHASH = bytes.fromhex("7f00352be5248f9b5c482750798131d57a8de0309adfeff10c801fe39fba4a02")
LR_TYPEHASH = bytes.fromhex("8804e4bcd726804de44145994cffe8893c1440c487125849b73861b6d02a3fa8")


def word(v: int) -> bytes:
    return v.to_bytes(32, "big")


def hex32(s: str) -> bytes:
    b = bytes.fromhex(s.removeprefix("0x"))
    if len(b) > 32:
        raise ValueError(f"more than 32 bytes: {s}")
    return b.rjust(32, b"\0")


def build_payload(typehash: bytes, chain_id: int, hub: str, device_id: str, loan_id: int, seq: int,
                  anchor_hash: str, value: int) -> bytes:
    return (typehash + word(chain_id) + hex32(hub) + hex32(device_id) + word(loan_id) + word(seq)
            + hex32(anchor_hash) + word(value))


def sign(private_key: int, payload: bytes):
    key = ec.derive_private_key(private_key, ec.SECP256R1())
    # Same as Android Signature.getInstance("SHA256withECDSA"): hashes the raw payload with SHA-256.
    r, s = decode_dss_signature(key.sign(payload, ec.ECDSA(hashes.SHA256())))
    if s > N // 2:
        s = N - s
    pub = key.public_key().public_numbers()
    return r, s, pub.x, pub.y


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--key", required=True, help="P-256 private key (hex)")
    ap.add_argument("--chain-id", type=int, required=True)
    ap.add_argument("--hub", required=True, help="HeartbeatHub address")
    ap.add_argument("--id", required=True, help="deviceId (bytes32 hex)")
    ap.add_argument("--loan-id", type=int, required=True)
    ap.add_argument("--seq", type=int, required=True)
    ap.add_argument("--anchor-hash", required=True, help="blockhash(anchor) (bytes32 hex)")
    ap.add_argument("--value", type=int, default=0, help="state (heartbeat) or appliedLevel (receipt)")
    ap.add_argument("--receipt", action="store_true", help="sign a lock receipt instead of a heartbeat")
    a = ap.parse_args()

    typehash = LR_TYPEHASH if a.receipt else HB_TYPEHASH
    payload = build_payload(typehash, a.chain_id, a.hub, a.id, a.loan_id, a.seq, a.anchor_hash, a.value)
    digest = hashlib.sha256(payload).digest()
    r, s, x, y = sign(int(a.key.removeprefix("0x"), 16), payload)
    h = lambda v: "0x" + word(v).hex()
    print(json.dumps({
        "pubX": h(x), "pubY": h(y),
        "payload": "0x" + payload.hex(), "digest": "0x" + digest.hex(),
        "r": h(r), "s": h(s),
        "precompileInput": "0x" + (digest + word(r) + word(s) + word(x) + word(y)).hex(),
    }, indent=2))


if __name__ == "__main__":
    main()
