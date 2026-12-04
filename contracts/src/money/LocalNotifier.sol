// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {AccessControlDefaultAdminRules} from
    "@openzeppelin/contracts/access/extensions/AccessControlDefaultAdminRules.sol";
import {ILockstepNotifier} from "../interfaces/ILockstepNotifier.sol";
import {ILocalReceiver} from "../interfaces/ILocalReceiver.sol";

/// @title LocalNotifier
/// @notice Same-chain fallback: forwards pool messages to LockRegistry.receiveLocal.
contract LocalNotifier is ILockstepNotifier, AccessControlDefaultAdminRules {
    address public immutable pool;
    address public target;

    event TargetSet(address target);

    error OnlyPool();

    constructor(address admin, address pool_, address target_) AccessControlDefaultAdminRules(1 days, admin) {
        pool = pool_;
        target = target_;
        emit TargetSet(target_);
    }

    /// @notice Set the LockRegistry that receives messages.
    function setTarget(address target_) external onlyRole(DEFAULT_ADMIN_ROLE) {
        target = target_;
        emit TargetSet(target_);
    }

    /// @inheritdoc ILockstepNotifier
    function notify(bytes calldata message) external {
        if (msg.sender != pool) revert OnlyPool();
        ILocalReceiver(target).receiveLocal(message);
    }
}
