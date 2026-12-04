// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {TrancheVault} from "./TrancheVault.sol";
import {InvestorRegistry} from "./InvestorRegistry.sol";
import {LockstepPool} from "./LockstepPool.sol";

/// @title JuniorVault
/// @notice Junior first-loss tranche (KYC tier 2): receives the residual pool value.
contract JuniorVault is TrancheVault {
    constructor(IERC20 usdc, LockstepPool pool_, InvestorRegistry registry_)
        TrancheVault(usdc, pool_, registry_, "LOCKSTEP Junior", "lsJUNIOR")
    {}

    /// @inheritdoc TrancheVault
    function isSenior() public pure override returns (bool) {
        return false;
    }

    /// @inheritdoc TrancheVault
    function requiredTier() public pure override returns (uint8) {
        return 2;
    }
}
