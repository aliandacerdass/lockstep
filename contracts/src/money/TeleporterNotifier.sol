// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {AccessControlDefaultAdminRules} from
    "@openzeppelin/contracts/access/extensions/AccessControlDefaultAdminRules.sol";
import {ILockstepNotifier} from "../interfaces/ILockstepNotifier.sol";
import {ITeleporterMessenger, TeleporterMessageInput, TeleporterFeeInfo} from "../interfaces/ITeleporter.sol";

/// @title TeleporterNotifier
/// @notice Sends pool messages over ICM (TeleporterMessenger v1) to the device-chain LockRegistry.
///         Any relayer may deliver (empty allowedRelayerAddresses); no relayer fee.
/// @dev The receiving LockRegistry must authorise THIS contract as `originSenderAddress`.
contract TeleporterNotifier is ILockstepNotifier, AccessControlDefaultAdminRules {
    ITeleporterMessenger public immutable messenger;
    address public immutable pool;
    bytes32 public immutable destinationBlockchainID;
    address public immutable lockRegistry;
    uint256 public gasLimit;

    event GasLimitSet(uint256 gasLimit);
    event MessageSent(bytes32 indexed messageId);

    error OnlyPool();

    constructor(
        address admin,
        address messenger_,
        address pool_,
        bytes32 destinationBlockchainID_,
        address lockRegistry_,
        uint256 gasLimit_
    ) AccessControlDefaultAdminRules(1 days, admin) {
        messenger = ITeleporterMessenger(messenger_);
        pool = pool_;
        destinationBlockchainID = destinationBlockchainID_;
        lockRegistry = lockRegistry_;
        gasLimit = gasLimit_;
        emit GasLimitSet(gasLimit_);
    }

    /// @notice Set the gas limit the destination execution requires.
    function setGasLimit(uint256 gasLimit_) external onlyRole(DEFAULT_ADMIN_ROLE) {
        gasLimit = gasLimit_;
        emit GasLimitSet(gasLimit_);
    }

    /// @inheritdoc ILockstepNotifier
    function notify(bytes calldata message) external {
        if (msg.sender != pool) revert OnlyPool();
        bytes32 id = messenger.sendCrossChainMessage(
            TeleporterMessageInput({
                destinationBlockchainID: destinationBlockchainID,
                destinationAddress: lockRegistry,
                feeInfo: TeleporterFeeInfo(address(0), 0),
                requiredGasLimit: gasLimit,
                allowedRelayerAddresses: new address[](0),
                message: message
            })
        );
        emit MessageSent(id);
    }
}
