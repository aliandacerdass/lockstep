# LOCKSTEP phone app (Android Device Owner kiosk, demo)

Kotlin, single module, `com.lockstep`, minSdk 28, target/compileSdk 36. No web3 library: JSON-RPC over OkHttp,
hand-encoded ABI, built-in Keccak-256.

```bash
cd android
./gradlew assembleDebug testDebugUnitTest
# APK: app/build/outputs/apk/debug/app-debug.apk
```

## What it does

| Component | Role |
|---|---|
| `KeyManager` | P-256 key in Android Keystore (StrongBox, falling back to TEE) with an attestation challenge; exports X/Y and the attestation chain; `SHA256withECDSA` → DER → (r, s) 32-byte words, low-s. No user authentication on the key. |
| `HeartbeatSigner` | The 256-byte heartbeat payload, byte-identical to `contracts/script/p256/lockstep_sign.py` (unit-tested against a vector from that script). `deviceId = keccak256(pubX‖pubY)`. |
| `ChainClient` | `eth_call` `LockRegistry.deviceView(bytes32)`, `LockstepPool.paidUntil(uint256)` / `amountDue(uint256)`; anchor block (head − 2). Read-only. |
| `RelayerClient` | `POST /api/relay/enroll`, `POST /api/relay/heartbeat`; see [RELAYER_API.md](RELAYER_API.md). |
| `HeartbeatService` | Foreground service (`systemExempted` when Device Owner, else `dataSync`). Polls every 2 s, heartbeat every 30 s (demo) / 24 h (production), `seq` in SharedPreferences. |
| `LockPolicy` | Fail-open decision (unit-tested): 0 if pool `paidUntil ≥ now`, the device-chain level is 0, the loan is closed or disputed, there is no loan, or there has been no successful device-chain read for `leaseSeconds` (72 h). Otherwise the device-chain level. |
| `LockController` | 0: nothing. 1: notification and banner. 2: lock task; allowlist = this app, dialer, telecom, SMS, payment apps; notifications, Home and Overview stay on. 3: kiosk, same allowlist, only the power menu, system info and keyguard. Persistent HOME only while level ≥ 2. `DISALLOW_FACTORY_RESET` and `DISALLOW_SAFE_BOOT` while the loan is open. Never `DISALLOW_DEBUGGING_FEATURES`, never a wipe. |
| `DebugUnlockReceiver` | Debug builds only (`src/debug`), guarded by the `DUMP` permission so only adb can send it. |

Permissions: INTERNET, FOREGROUND_SERVICE (+ SYSTEM_EXEMPTED, DATA_SYNC), POST_NOTIFICATIONS, RECEIVE_BOOT_COMPLETED.
No contacts, media, phone-state or location permissions.

Screens: Status (loan, level, paidUntil, amount due, last heartbeat and tx, Fresh/Syncing badge), Lock (levels 2–3:
amount due, **Pay now** → "Mobile money (MOCK)" screen, **Emergency call** → `ACTION_DIAL tel:112`, never
`ACTION_CALL`), Enroll, Settings (relayer URL, both RPC URLs, chainId, contract addresses prefilled from
`deployments/fuji.json` at build time, poll interval, payment app packages, demo/production mode, watch deviceId).

## Phone setup (exact steps)

1. **Factory reset** the phone (Settings → System → Reset → Erase all data).
2. In setup, **skip the Google account** and every other account. Do not add a work profile, Secure Folder or dual apps:
   Device Owner needs exactly one user and zero accounts.
3. Finish setup. Settings → About phone → tap **Build number** 7×. Developer options → enable **USB debugging** and
   **Stay awake** (the screen stays on while charging; keep the phone plugged in for the demo, because Doze delays network).
4. Connect USB, accept the RSA prompt, then:
   ```bash
   adb devices
   adb shell pm list users          # exactly 1 user
   adb shell dumpsys account        # "Accounts: 0"
   adb install -t app/build/outputs/apk/debug/app-debug.apk   # -t: testOnly, so the admin can be removed later
   adb shell dpm set-device-owner com.lockstep/.AdminReceiver
   adb shell am start -n com.lockstep/.MainActivity
   ```
   If `set-device-owner` fails, an account or a second user is almost always left on the phone. Reset again and skip all accounts.
5. In the app: **Settings** → set the relayer URL → Save. **Enroll device** → "Generate key & enroll" → note the deviceId.
   The lead engineer originates the loan for that deviceId (web demo / script).
6. Mirror the screen for the audience:
   ```bash
   scrcpy --show-touches --stay-awake --record=demo.mp4
   ```

Without a relayer you can still show live chain state: Settings → *Watch deviceId* = an enrolled deviceId (e.g. the
demo device). The phone reads and enforces that device's level but sends no heartbeats.

### Escape hatches (debug build)

```bash
adb shell am broadcast -a com.lockstep.DEBUG_UNLOCK -n com.lockstep/.DebugUnlockReceiver                # unlock, pause 10 min
adb shell am broadcast -a com.lockstep.DEBUG_UNLOCK -n com.lockstep/.DebugUnlockReceiver --el minutes 0  # resume enforcement
adb shell dpm remove-active-admin com.lockstep/.AdminReceiver   # drop Device Owner (works because the APK is testOnly)
adb uninstall com.lockstep
```

## Demo flow

1. Status screen: loan #, level 0 · Open, paidUntil, "Fresh" badge, heartbeat tx hash every 30 s.
2. The demo profile runs time fast (1 day = 30 s). As the loan becomes overdue, the level moves 1 → 2 → 3:
   - 1: notification and amber banner; the phone works normally.
   - 2: apps restricted. The lock screen offers Pay now, Emergency call, Phone, Messages.
   - 3: kiosk. Only Pay now and Emergency call.
3. Tap **Emergency call**: the dialer opens with 112 prefilled. **Do not press call.**
4. Tap **Pay now**: the "Mobile money (MOCK)" screen explains that payment happens in the web demo. Pay there.
5. Within seconds (2 s poll) the pool `paidUntil` moves past now, the phone drops to level 0 and leaves kiosk mode.
6. Optional: airplane mode keeps the last level ("Syncing"); only 72 h without chain contact lifts it (the fail-open lease).

## Relayer API

See [RELAYER_API.md](RELAYER_API.md). Short version:

- `POST /api/relay/enroll {deviceId, pubX, pubY, attestationChain:[base64…], challenge}` → `{txHash}`
- `POST /api/relay/heartbeat {deviceId, loanId, seq, anchor, state, r, s}` → `{txHash}`
- `deviceId = keccak256(pubX ‖ pubY)` (64 bytes, X then Y, no `0x04`).

## Known limits (say these out loud)

- **Demo vs production.** In the demo our own Device Owner app applies the lock. In production the lock is applied at
  system level by Google Device Lock Controller or Samsung Knox Guard; LOCKSTEP is the decision and evidence layer.
- **Recovery-mode reset removes the app.** `DISALLOW_FACTORY_RESET` blocks only the Settings reset. A reset from
  recovery mode wipes the app and its key, so heartbeats stop. That shows up as a missing heartbeat, not as a lock.
- A heartbeat or lock receipt is evidence of what the phone reported, not proof the screen was unusable.
- Kiosk behaviour of emergency calls differs by OEM. Test on the demo phone: level 3 → Emergency call → the dialer
  opens. Also check the power menu / keyguard emergency button and an incoming call.
- Lock receipts (`HeartbeatHub.lockReceipt`) are not sent yet; only heartbeats (`state` = applied level).
- When a loan closes, the app clears its restrictions but stays Device Owner (production: release the device).
- Attestation is verified by the relayer, not on the phone. Emulators may produce a self-signed one-cert chain.
- Foreground `dataSync` (non-Device-Owner fallback) is time-limited on Android 15+; Device Owner uses `systemExempted`.
