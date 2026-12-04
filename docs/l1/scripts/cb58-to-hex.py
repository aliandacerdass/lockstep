#!/usr/bin/env python3
"""Convert Avalanche cb58 IDs (blockchain ID, subnet ID) to 0x-prefixed 32-byte hex, or back.

Local only. Usage:
  python3 cb58-to-hex.py yH8D7ThNJkxmtkuv2jgBa4P1Rn3Qpr4pPr7QYNfcdoS6k6HWp
  python3 cb58-to-hex.py 0x7fc93d85c6d62c5b2ac0b519c87010ea5294012d1e407030d6acd0021cac10d5
"""
import hashlib
import sys

ALPHABET = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz"


def cb58_decode(s: str) -> bytes:
    n = 0
    for c in s:
        n = n * 58 + ALPHABET.index(c)
    raw = n.to_bytes((n.bit_length() + 7) // 8, "big")
    raw = b"\0" * (len(s) - len(s.lstrip("1"))) + raw
    payload, checksum = raw[:-4], raw[-4:]
    if hashlib.sha256(payload).digest()[-4:] != checksum:
        raise ValueError("bad cb58 checksum")
    return payload.rjust(32, b"\0")


def cb58_encode(b: bytes) -> str:
    data = b + hashlib.sha256(b).digest()[-4:]
    n = int.from_bytes(data, "big")
    out = ""
    while n:
        n, r = divmod(n, 58)
        out = ALPHABET[r] + out
    return "1" * (len(data) - len(data.lstrip(b"\0"))) + out


for arg in sys.argv[1:]:
    if arg.startswith("0x"):
        print(f"{arg} -> {cb58_encode(bytes.fromhex(arg[2:]))}")
    else:
        print(f"{arg} -> 0x{cb58_decode(arg).hex()}")
