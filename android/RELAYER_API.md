# LOCKSTEP relayer API (phone → relayer)

The phone signs with a hardware P-256 key and cannot sign EVM transactions, so it hands
signed requests to a relayer. The relayer submits them on the device chain and pays gas. The phone
treats the relayer as untrusted: the contract checks every signature itself.

Base URL: `Settings → Relayer base URL` (default `BuildConfig.DEFAULT_RELAYER_URL` = `https://lockstep-omega.vercel.app`).
All requests are `POST`, `Content-Type: application/json`. Hex values are `0x`-prefixed lowercase.

When the relayer is configured with `RELAY_TOKEN`, every request must carry
`Authorization: Bearer <RELAY_TOKEN>`; the app takes the value from `RELAY_TOKEN` in the repo's
gitignored `.env` at build time (`BuildConfig.RELAY_TOKEN`). The signature checks stop forgery; the
token stops strangers from spending the relayer's gas and its enrolment role.

## Conventions

- `deviceId` = `keccak256(pubX || pubY)`: the 64 raw bytes of the uncompressed P-256 public key without
  the `0x04` prefix, X then Y, each 32-byte big-endian. Computed in the app (`HeartbeatSigner.deviceId`).
  Example: pubX `0x60fe…9fb6`, pubY `0x7903…2299` → deviceId `0x1547e66da415404f4d702182db1cf7c2c5375aea1b363bd4a67803c7f704051b`.
- Success: HTTP 2xx with `{"txHash":"0x…"}`. Failure: any non-2xx; the app shows the first 200 characters of the body.
- Failure codes: `400` malformed request, `401` missing or wrong token, `409` device not enrolled or
  not backing an open loan (heartbeat only), `429` a heartbeat less than 10 s after the last accepted
  one, `422` the contract reverted (`{"error": "...", "revert": "BadSignature" | "SeqNotIncreasing" | "StaleAnchor" | …}`),
  `503` relayer misconfigured or RPC unavailable.

## `POST /api/relay/enroll`

```json
{
  "deviceId": "0x<32 bytes>",
  "pubX": "0x<32 bytes>",
  "pubY": "0x<32 bytes>",
  "attestationChain": ["<base64 DER cert, leaf first>", "..."],
  "challenge": "0x<32 bytes>"
}
```

- `attestationChain`: Android Keystore chain for the key, leaf first, standard base64 without line breaks.
  On devices that cannot attest (some emulators), it holds one self-signed cert.
- `challenge` (extra, optional to use): the attestation challenge the key was created with,
  `sha256("LOCKSTEP_ENROLL_V1" || DeviceRegistry address (20 bytes) || 16 random bytes)`. The relayer can
  compare it to the `attestationChallenge` field in the leaf cert's key-description extension. It may be ignored.
- Relayer: verify the attestation off-chain (Google `android/keyattestation`, revocation list), check
  `deviceId == keccak256(pubX||pubY)`, then call `DeviceRegistry.enroll(deviceId, pubX, pubY, attestationHash)`.

Response: `{"txHash":"0x…"}`

## `POST /api/relay/heartbeat`

```json
{
  "deviceId": "0x<32 bytes>",
  "loanId": "1",
  "seq": 42,
  "anchor": 62123456,
  "state": 3,
  "r": "0x<32 bytes>",
  "s": "0x<32 bytes, low-s>"
}
```

| field | type | meaning |
|---|---|---|
| `deviceId` | hex bytes32 | as above |
| `loanId` | decimal string | loan from `LockRegistry.deviceView`; informational (the contract reads the bound loan from `DeviceRegistry.keyOf`) |
| `seq` | number | strictly increasing per device; persisted on the phone |
| `anchor` | number | device-chain block number (head − 2 when signed); must be < `block.number` and ≤ 200 blocks old at inclusion |
| `state` | number 0–3 | lock level the phone is currently applying |
| `r`, `s` | hex bytes32 | P-256 signature, `s` already normalised to low-s |

Relayer: call `HeartbeatHub.heartbeat(deviceId, seq, anchor, state, r, s)` and return its hash.
The phone signs `SHA256withECDSA` over the 256-byte payload, exactly as `contracts/script/p256/lockstep_sign.py`:

```
payload = HB_TYPEHASH || chainId || hub || deviceId || loanId || seq || blockhash(anchor) || state   (8 × 32-byte words)
HB_TYPEHASH = keccak256("LOCKSTEP_HEARTBEAT_V1") = 0x7f00352be5248f9b5c482750798131d57a8de0309adfeff10c801fe39fba4a02
```

Response: `{"txHash":"0x…"}`

Timing: demo mode sends one heartbeat every 30 s (production: every 24 h). A failed request still
consumes its `seq`; gaps are allowed, reuse is not. Submit heartbeats for one device in order: if
seq 43 lands before seq 42, seq 42 reverts with `SeqNotIncreasing`.
