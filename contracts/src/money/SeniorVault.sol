// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {TrancheVault} from "./TrancheVault.sol";
import {InvestorRegistry} from "./InvestorRegistry.sol";
import {LockstepPool} from "./LockstepPool.sol";

/// @title SeniorVault
/// @notice Senior tranche (KYC tier ≥ 1): claim accrues at the pool's target APR, paid before junior.
contract SeniorVault is TrancheVault {
    constructor(IERC20 usdc, LockstepPool pool_, InvestorRegistry registry_)
        TrancheVault(usdc, pool_, registry_, "LOCKSTEP Senior", "lsSENIOR")
    {}

    /// @inheritdoc TrancheVault
    function isSenior() public pure override returns (bool) {
        return true;
    }

    /// @inheritdoc TrancheVault
    function requiredTier() public pure override returns (uint8) {
        return 1;
    }
}
