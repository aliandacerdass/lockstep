// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {P256} from "@openzeppelin/contracts/utils/cryptography/P256.sol";
import {DeviceRegistry} from "./DeviceRegistry.sol";

/// @title HeartbeatHub
/// @notice Accepts P-256 signed heartbeats and lock receipts from enrolled phones, relayed by anyone.
/// @dev The phone cannot send EVM transactions (Android Keystore has no secp256k1), so it signs with its
///      hardware P-256 key and a relayer submits. The contract builds the signed payload itself; a
///      precomputed digest is never accepted:
///
///        payload = abi.encode(TYPEHASH, block.chainid, address(this), id, loanId, seq, blockhash(anchor), stateOrLevel)
///        digest  = sha256(payload)
///
///      Every field is a 32-byte big-endian word (256 bytes in total). Android signs `SHA256withECDSA`
///      over the raw payload, which hashes it with SHA-256 internally, so (r, s) verifies against
///      `sha256(payload)`. The phone must normalise s to low-s (s <= N/2, else s = N - s).
///
///      Replay protection: `seq` is strictly increasing per device, shared by heartbeats and lock
///      receipts. Pre-signing protection: `anchor` must be one of the last 200 blocks.
///
///      Verification uses OpenZeppelin `P256.verify`: rejects high-s, calls the 0x0100 precompile
///      (ACP-204 on Avalanche) and falls back to a Solidity implementation when the precompile is absent.
///      An invalid signature makes 0x0100 return empty data (it does not revert); OZ treats empty as
///      "false or absent" and re-checks, so an empty return can never be read as success.
///
///      Live Fuji check (2026-12-04, read-only `cast call 0x…0100` on
///      https://api.avax-test.network/ext/bc/C/rpc) with a real vector produced by
///      script/p256/lockstep_sign.py: valid signature returned
///      0x0000000000000000000000000000000000000000000000000000000000000001, the same input with one
///      digest byte flipped returned 0x (empty).
contract HeartbeatHub {
    bytes32 public constant HB_TYPEHASH = keccak256("LOCKSTEP_HEARTBEAT_V1");
    bytes32 public constant LR_TYPEHASH = keccak256("LOCKSTEP_LOCK_RECEIPT_V1");
    /// @notice Maximum age of the anchor block, in blocks.
    uint256 public constant MAX_ANCHOR_AGE = 200;

    DeviceRegistry public immutable registry;

    struct Status {
        uint64 lastSeq;
        uint64 lastSeen; // timestamp of the last accepted heartbeat
        uint64 lastReceiptAt; // timestamp of the last accepted lock receipt
        uint8 lastState;
        uint8 lastAppliedLevel;
    }

    mapping(bytes32 deviceId => Status) public status;

    event Heartbeat(bytes32 indexed deviceId, uint256 indexed loanId, uint64 seq, uint8 state);
    event LockReceipt(bytes32 indexed deviceId, uint256 indexed loanId, uint64 seq, uint8 appliedLevel);

    error DeviceNotActive(bytes32 deviceId);
    error SeqNotIncreasing(uint64 seq, uint64 lastSeq);
    error StaleAnchor(uint256 anchor);
    error BadSignature();

    constructor(DeviceRegistry registry_) {
        registry = registry_;
    }

    /// @notice Record a signed liveness heartbeat.
    /// @param id device id
    /// @param seq strictly increasing per device (shared with lock receipts)
    /// @param anchor a block number within the last 200 blocks; its hash is part of the signed payload
    /// @param state phone-reported state code (opaque to the contract, e.g. currently applied level)
    /// @param r signature r
    /// @param s signature s (low-s)
    function heartbeat(bytes32 id, uint64 seq, uint256 anchor, uint8 state, bytes32 r, bytes32 s) external {
        uint256 loanId = _verify(HB_TYPEHASH, id, seq, anchor, state, r, s);
        Status storage st = status[id];
        st.lastSeen = uint64(block.timestamp);
        st.lastState = state;
        emit Heartbeat(id, loanId, seq, state);
    }

    /// @notice Record a signed receipt of the lock level the phone actually applied.
    /// @dev Same signing scheme as `heartbeat`, with LR_TYPEHASH. A receipt is evidence the phone
    ///      reported a level; on its own it does not prove the screen was unusable.
    /// @param appliedLevel 0 open, 1 notice, 2 partial, 3 full (see LockRegistry)
    function lockReceipt(bytes32 id, uint64 seq, uint256 anchor, uint8 appliedLevel, bytes32 r, bytes32 s)
        external
    {
        uint256 loanId = _verify(LR_TYPEHASH, id, seq, anchor, appliedLevel, r, s);
        Status storage st = status[id];
        st.lastReceiptAt = uint64(block.timestamp);
        st.lastAppliedLevel = appliedLevel;
        emit LockReceipt(id, loanId, seq, appliedLevel);
    }

    /// @notice True if the device sent an accepted heartbeat within the last `maxAge` seconds.
    function isFresh(bytes32 id, uint256 maxAge) external view returns (bool) {
        uint64 seen = status[id].lastSeen;
        // forge-lint: disable-next-line(block-timestamp)
        return seen != 0 && block.timestamp - seen <= maxAge;
    }

    /// @notice The exact bytes the phone signs (before SHA-256). Helper for relayers and the app.
    function payload(bytes32 typehash, bytes32 id, uint256 loanId, uint64 seq, bytes32 anchorHash, uint8 value)
        public
        view
        returns (bytes memory)
    {
        return abi.encode(typehash, block.chainid, address(this), id, loanId, seq, anchorHash, value);
    }

    function _verify(bytes32 typehash, bytes32 id, uint64 seq, uint256 anchor, uint8 value, bytes32 r, bytes32 s)
        private
        returns (uint256 loanId)
    {
        Status storage st = status[id];
        if (seq <= st.lastSeq) revert SeqNotIncreasing(seq, st.lastSeq);
        if (anchor >= block.number || block.number - anchor > MAX_ANCHOR_AGE) revert StaleAnchor(anchor);
        loanId = _checkSig(typehash, id, seq, blockhash(anchor), value, r, s);
        st.lastSeq = seq;
    }

    function _checkSig(bytes32 typehash, bytes32 id, uint64 seq, bytes32 anchorHash, uint8 value, bytes32 r, bytes32 s)
        private
        view
        returns (uint256 loanId)
    {
        bytes32 x;
        bytes32 y;
        bool active;
        (x, y, active, loanId) = registry.keyOf(id);
        if (!active) revert DeviceNotActive(id);
        bytes32 h = sha256(payload(typehash, id, loanId, seq, anchorHash, value));
        if (!P256.verify(h, r, s, x, y)) revert BadSignature();
    }
}
