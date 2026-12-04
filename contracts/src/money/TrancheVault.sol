// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ERC4626} from "@openzeppelin/contracts/token/ERC20/extensions/ERC4626.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";

import {InvestorRegistry} from "./InvestorRegistry.sol";
import {LockstepPool} from "./LockstepPool.sol";

/// @title TrancheVault
/// @notice ERC-4626 tranche over USDC. The pool holds all cash; `totalAssets` is the tranche value
///         the pool reports. Holding, receiving and redeeming shares require a KYC tier.
///         Deposits stay closed until `seed()` mints dead shares (inflation protection, with the
///         6-decimal virtual offset).
abstract contract TrancheVault is ERC4626 {
    address public constant DEAD = 0x000000000000000000000000000000000000dEaD;
    uint256 public constant SEED_ASSETS = 1e6;

    LockstepPool public immutable pool;
    InvestorRegistry public immutable registry;
    bool public seeded;

    event Seeded(address indexed caller, uint256 assets, uint256 shares);

    error AlreadySeeded();
    error NotVerified(address account);

    constructor(IERC20 usdc, LockstepPool pool_, InvestorRegistry registry_, string memory name_, string memory symbol_)
        ERC4626(usdc)
        ERC20(name_, symbol_)
    {
        pool = pool_;
        registry = registry_;
    }

    /// @notice True for the senior tranche.
    function isSenior() public pure virtual returns (bool);

    /// @notice KYC tier required to hold shares.
    function requiredTier() public pure virtual returns (uint8);

    /// @notice One-time setup: deposit SEED_ASSETS from the caller and mint the shares to DEAD.
    function seed() external {
        if (seeded) revert AlreadySeeded();
        seeded = true;
        uint256 shares = previewDeposit(SEED_ASSETS);
        _deposit(msg.sender, DEAD, SEED_ASSETS, shares);
        emit Seeded(msg.sender, SEED_ASSETS, shares);
    }

    /// @notice ERC-7943-style check: would `transfer(from → to, amount)` succeed?
    function canTransfer(address from, address to, uint256 amount) external view returns (bool) {
        uint8 t = requiredTier();
        return to != address(0) && amount <= balanceOf(from) && registry.isVerified(from, t)
            && (to == DEAD || registry.isVerified(to, t));
    }

    /// @inheritdoc ERC4626
    function totalAssets() public view override returns (uint256) {
        return isSenior() ? pool.seniorValue() : pool.juniorValue();
    }

    /// @inheritdoc ERC4626
    /// @dev 0 before seeding or for an unverified receiver; senior is capped by the subordination rule.
    function maxDeposit(address receiver) public view override returns (uint256) {
        if (!seeded || !registry.isVerified(receiver, requiredTier())) return 0;
        // A tranche marked to zero has no share price: a deposit would mint shares for nothing and
        // capture any later recovery from the existing holders.
        if (totalAssets() == 0) return 0;
        return isSenior() ? pool.maxSeniorDeposit() : type(uint256).max;
    }

    /// @inheritdoc ERC4626
    function maxMint(address receiver) public view override returns (uint256) {
        uint256 assets = maxDeposit(receiver);
        return assets == type(uint256).max ? assets : _convertToShares(assets, Math.Rounding.Floor);
    }

    /// @inheritdoc ERC4626
    /// @dev Limited by pool cash (and, for junior, the subordination rule).
    function maxWithdraw(address owner) public view override returns (uint256) {
        if (!registry.isVerified(owner, requiredTier())) return 0;
        return Math.min(super.maxWithdraw(owner), _withdrawLimit());
    }

    /// @inheritdoc ERC4626
    function maxRedeem(address owner) public view override returns (uint256) {
        if (!registry.isVerified(owner, requiredTier())) return 0;
        return Math.min(balanceOf(owner), _convertToShares(_withdrawLimit(), Math.Rounding.Floor));
    }

    function _withdrawLimit() internal view returns (uint256) {
        uint256 c = pool.cash();
        return isSenior() ? c : Math.min(c, pool.maxJuniorWithdraw());
    }

    function _decimalsOffset() internal pure override returns (uint8) {
        return 6;
    }

    /// @dev USDC goes straight from the depositor to the pool.
    function _deposit(address caller, address receiver, uint256 assets, uint256 shares) internal override {
        SafeERC20.safeTransferFrom(IERC20(asset()), caller, address(pool), assets);
        pool.onDeposit(isSenior(), assets);
        _mint(receiver, shares);
        emit Deposit(caller, receiver, assets, shares);
    }

    /// @dev Shares are burned first, then the pool pays the receiver from its cash.
    function _withdraw(address caller, address receiver, address owner, uint256 assets, uint256 shares)
        internal
        override
    {
        if (caller != owner) _spendAllowance(owner, caller, shares);
        _burn(owner, shares);
        pool.onWithdraw(isSenior(), receiver, assets);
        _afterSharesLeft(owner);
        emit Withdraw(caller, receiver, owner, assets, shares);
    }

    /// @dev Hook run after `account`'s share balance went down by a transfer or, once the pool has
    ///      paid out, by a redemption.
    function _afterSharesLeft(address account) internal view virtual {}

    /// @dev Every share holder (sender and receiver) must hold the tranche's KYC tier.
    function _update(address from, address to, uint256 value) internal override {
        uint8 t = requiredTier();
        if (from != address(0) && !registry.isVerified(from, t)) revert NotVerified(from);
        if (to != address(0) && to != DEAD && !registry.isVerified(to, t)) revert NotVerified(to);
        super._update(from, to, value);
        if (from != address(0) && to != address(0)) _afterSharesLeft(from);
    }
}
