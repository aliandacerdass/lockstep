// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @title LockstepMessages
/// @notice Wire format for every notification from the money chain (C-Chain pool)
///         to the device chain (LockRegistry). The same bytes travel over Teleporter
///         (cross-chain ICM) or through a local notifier (same chain fallback).
/// @dev `seq` is strictly increasing per loan across all kinds, so stale or replayed
///      messages are rejected by the receiver.
library LockstepMessages {
    uint8 internal constant KIND_ORIGINATED = 0;
    uint8 internal constant KIND_PAYMENT = 1;
    uint8 internal constant KIND_DISPUTE = 2;

    struct Message {
        uint8 kind;
        uint256 loanId;
        bytes32 deviceId;
        uint8 profile;
        uint64 paidUntil;
        uint64 paidAt;
        uint64 seq;
        bool closed;
        bool disputed;
    }

    function encode(Message memory m) internal pure returns (bytes memory) {
        // All fields are static, so abi.encode(m) is byte-identical to
        // abi.encode(kind, loanId, deviceId, profile, paidUntil, paidAt, seq, closed, disputed)
        // and avoids "stack too deep" without via-ir.
        return abi.encode(m);
    }

    function decode(bytes memory data) internal pure returns (Message memory m) {
        // Same 9-word layout as the flat tuple (uint8, uint256, bytes32, uint8, uint64, uint64, uint64, bool, bool).
        m = abi.decode(data, (Message));
    }
}
