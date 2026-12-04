// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @notice Adapter the pool uses to tell the device chain about loan state changes.
///         Implementations: TeleporterNotifier (ICM to the LOCKSTEP L1) and
///         LocalNotifier (direct call when LockRegistry lives on the same chain).
interface ILockstepNotifier {
    /// @param message bytes produced by LockstepMessages.encode
    function notify(bytes calldata message) external;
}
