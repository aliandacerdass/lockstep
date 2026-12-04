// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {TrancheVault} from "./TrancheVault.sol";
import {InvestorRegistry} from "./InvestorRegistry.sol";
import {LockstepPool} from "./LockstepPool.sol";

/// @title JuniorVault
/// @notice Junior first-loss tranche (KYC tier 2): receives the residual pool value.
contract JuniorVault is TrancheVault {
    error FirstLossLocked(address originator);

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

    /// @dev A lender with loans outstanding must keep its first-loss position: it can neither
    ///      transfer nor redeem below the minimum share of pool value it needs to originate.
    function _afterSharesLeft(address account) internal view override {
        if (pool.outstanding(account) == 0) return;
        uint256 minBps = pool.originators().minFirstLossBps();
        if (convertToAssets(balanceOf(account)) * 10_000 < minBps * pool.poolValue()) revert FirstLossLocked(account);
    }
}
