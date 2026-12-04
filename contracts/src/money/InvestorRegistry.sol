// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {AccessControlDefaultAdminRules} from
    "@openzeppelin/contracts/access/extensions/AccessControlDefaultAdminRules.sol";

/// @title InvestorRegistry
/// @notice KYC tier and expiry per investor address. Tier 1 = senior-eligible, tier 2 = qualified
///         (junior and senior). The KYC provider is mocked: a KYC_ADMIN sets tiers manually.
contract InvestorRegistry is AccessControlDefaultAdminRules {
    bytes32 public constant KYC_ADMIN_ROLE = keccak256("KYC_ADMIN_ROLE");

    uint8 public constant TIER_NONE = 0;
    uint8 public constant TIER_SENIOR = 1;
    uint8 public constant TIER_JUNIOR = 2;

    struct Investor {
        uint8 tier;
        uint64 expiry;
    }

    mapping(address => Investor) public investors;

    event InvestorSet(address indexed investor, uint8 tier, uint64 expiry);

    error InvalidTier(uint8 tier);

    constructor(address admin) AccessControlDefaultAdminRules(1 days, admin) {}

    /// @notice Set (or clear with tier 0) an investor's KYC tier and expiry timestamp.
    function setInvestor(address investor, uint8 tier, uint64 expiry) external onlyRole(KYC_ADMIN_ROLE) {
        if (tier > TIER_JUNIOR) revert InvalidTier(tier);
        investors[investor] = Investor(tier, expiry);
        emit InvestorSet(investor, tier, expiry);
    }

    /// @notice True if `investor` holds at least `minTier` (≥1) and the KYC has not expired.
    function isVerified(address investor, uint8 minTier) public view returns (bool) {
        Investor memory i = investors[investor];
        return minTier != TIER_NONE && i.tier >= minTier && block.timestamp < i.expiry;
    }
}
