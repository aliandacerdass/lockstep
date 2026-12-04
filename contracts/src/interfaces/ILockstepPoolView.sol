// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// @notice Read-only view the phone and the data room use on the money chain.
///         Fail-open rule: the phone unlocks if EITHER this pool or the device-chain
///         LockRegistry says the loan is paid up.
interface ILockstepPoolView {
    function paidUntil(uint256 loanId) external view returns (uint64);
    function isClosed(uint256 loanId) external view returns (bool);
}
