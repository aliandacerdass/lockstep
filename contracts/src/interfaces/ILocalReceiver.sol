// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @notice Same-chain receiver of LockstepMessages bytes (implemented by the device-chain LockRegistry
///         when it lives on the money chain). Called by LocalNotifier.
interface ILocalReceiver {
    /// @param message bytes produced by LockstepMessages.encode
    function receiveLocal(bytes calldata message) external;
}
