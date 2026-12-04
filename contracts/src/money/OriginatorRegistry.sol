// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {AccessControlDefaultAdminRules} from
    "@openzeppelin/contracts/access/extensions/AccessControlDefaultAdminRules.sol";

/// @title OriginatorRegistry
/// @notice Lenders (originators), allowlisted distributors, per-originator limits, the minimum
///         first-loss share and device-model price caps the pool checks at origination.
contract OriginatorRegistry is AccessControlDefaultAdminRules {
    /// @notice Minimum share of pool value (bps) an originator must hold in the junior tranche.
    uint16 public immutable minFirstLossBps;

    /// @notice Maximum outstanding principal per originator; 0 = not an originator.
    mapping(address => uint256) public originatorLimit;
    mapping(address => bool) public isDistributor;
    /// @notice Maximum financed price per device model; 0 = model not allowed.
    mapping(bytes32 => uint256) public modelCap;
    /// @notice Lock profile ids the device chain knows (LockRegistry profile index).
    mapping(uint8 => bool) public isProfile;

    event OriginatorSet(address indexed originator, uint256 limit);
    event DistributorSet(address indexed distributor, bool allowed);
    event ModelCapSet(bytes32 indexed modelId, uint256 cap);
    event ProfileSet(uint8 indexed profile, bool allowed);

    error InvalidBps();

    constructor(address admin, uint16 minFirstLossBps_) AccessControlDefaultAdminRules(1 days, admin) {
        if (minFirstLossBps_ > 10_000) revert InvalidBps();
        minFirstLossBps = minFirstLossBps_;
    }

    /// @notice Register an originator with an outstanding-principal limit (0 removes it).
    function setOriginator(address originator, uint256 limit) external onlyRole(DEFAULT_ADMIN_ROLE) {
        originatorLimit[originator] = limit;
        emit OriginatorSet(originator, limit);
    }

    /// @notice Allow or disallow a distributor to receive loan principal.
    function setDistributor(address distributor, bool allowed) external onlyRole(DEFAULT_ADMIN_ROLE) {
        isDistributor[distributor] = allowed;
        emit DistributorSet(distributor, allowed);
    }

    /// @notice Set the price cap for a device model (0 disallows the model).
    function setModelCap(bytes32 modelId, uint256 cap) external onlyRole(DEFAULT_ADMIN_ROLE) {
        modelCap[modelId] = cap;
        emit ModelCapSet(modelId, cap);
    }

    /// @notice Allow or disallow a lock profile id for new loans.
    function setProfile(uint8 profile, bool allowed) external onlyRole(DEFAULT_ADMIN_ROLE) {
        isProfile[profile] = allowed;
        emit ProfileSet(profile, allowed);
    }
}
