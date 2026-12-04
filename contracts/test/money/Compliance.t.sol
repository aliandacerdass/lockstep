// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ERC4626} from "@openzeppelin/contracts/token/ERC20/extensions/ERC4626.sol";
import {IAccessControl} from "@openzeppelin/contracts/access/IAccessControl.sol";
import {IERC721Errors} from "@openzeppelin/contracts/interfaces/draft-IERC6093.sol";

import {MoneyBase} from "./MoneyBase.sol";
import {TrancheVault} from "../../src/money/TrancheVault.sol";
import {InvestorRegistry} from "../../src/money/InvestorRegistry.sol";
import {LoanNFT} from "../../src/money/LoanNFT.sol";

contract ComplianceTest is MoneyBase {
    bytes32 internal constant DEV1 = keccak256("device-1");

    function setUp() public override {
        super.setUp();
        _fund();
    }

    // ------------------------------------------------------------ InvestorRegistry

    function test_isVerified() public view {
        assertTrue(investors.isVerified(alice, 1));
        assertFalse(investors.isVerified(alice, 2));
        assertTrue(investors.isVerified(bob, 1));
        assertTrue(investors.isVerified(bob, 2));
        assertFalse(investors.isVerified(carol, 1));
        assertFalse(investors.isVerified(carol, 0), "tier 0 is never verified");
    }

    function test_RevertWhen_SetInvestorUnauthorisedOrBadTier() public {
        bytes32 role = investors.KYC_ADMIN_ROLE();
        vm.prank(carol);
        vm.expectRevert(abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, carol, role));
        investors.setInvestor(carol, 2, type(uint64).max);

        vm.prank(admin);
        vm.expectRevert(abi.encodeWithSelector(InvestorRegistry.InvalidTier.selector, 3));
        investors.setInvestor(carol, 3, type(uint64).max);
    }

    // ------------------------------------------------------------ share transfer rules

    function test_seniorTransferBetweenVerified() public {
        uint256 shares = senior.balanceOf(alice) / 2;
        vm.prank(alice);
        assertTrue(senior.transfer(bob, shares)); // tier 2 is also senior-eligible
        assertEq(senior.balanceOf(bob), shares);
    }

    function test_RevertWhen_SeniorToUnverified() public {
        uint256 shares = senior.balanceOf(alice);
        assertFalse(senior.canTransfer(alice, carol, shares));
        vm.prank(alice);
        vm.expectRevert(abi.encodeWithSelector(TrancheVault.NotVerified.selector, carol));
        // forge-lint: disable-next-line(erc20-unchecked-transfer)
        senior.transfer(carol, shares);
    }

    function test_RevertWhen_JuniorToTier1() public {
        uint256 shares = junior.balanceOf(bob);
        assertFalse(junior.canTransfer(bob, alice, shares));
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(TrancheVault.NotVerified.selector, alice));
        // forge-lint: disable-next-line(erc20-unchecked-transfer)
        junior.transfer(alice, shares);
    }

    function test_RevertWhen_JuniorDepositByTier1() public {
        usdc.mint(alice, 1e6);
        vm.startPrank(alice);
        usdc.approve(address(junior), 1e6);
        vm.expectRevert(abi.encodeWithSelector(ERC4626.ERC4626ExceededMaxDeposit.selector, alice, 1e6, 0));
        junior.deposit(1e6, alice);
        vm.stopPrank();
    }

    function test_RevertWhen_KycExpired() public {
        vm.warp(block.timestamp + 731 days);
        uint256 shares = senior.balanceOf(alice);
        assertEq(senior.maxWithdraw(alice), 0);
        assertEq(senior.maxRedeem(alice), 0);
        assertEq(senior.maxDeposit(alice), 0);

        vm.startPrank(alice);
        vm.expectRevert(abi.encodeWithSelector(TrancheVault.NotVerified.selector, alice));
        // forge-lint: disable-next-line(erc20-unchecked-transfer)
        senior.transfer(bob, shares);
        vm.expectRevert(abi.encodeWithSelector(ERC4626.ERC4626ExceededMaxRedeem.selector, alice, shares, 0));
        senior.redeem(shares, alice, alice);
        vm.stopPrank();

        // Renewed KYC restores access.
        vm.prank(admin);
        investors.setInvestor(alice, 1, uint64(block.timestamp + 365 days));
        vm.prank(alice);
        senior.redeem(shares, alice, alice);
        assertGt(usdc.balanceOf(alice), 0);
    }

    function testFuzz_canTransferMatchesOutcome(uint8 tierFrom, uint8 tierTo, bool expiredTo, uint256 amount, bool useJunior)
        public
    {
        TrancheVault v = useJunior ? TrancheVault(address(junior)) : TrancheVault(address(senior));
        address from = makeAddr("from");
        address to = makeAddr("to");
        // `from` gets shares while verified, then its tier is fuzzed.
        vm.prank(admin);
        investors.setInvestor(from, 2, uint64(block.timestamp + 10 days));
        _deposit(address(v), from, 1_000e6);
        uint256 bal = v.balanceOf(from);
        amount = bound(amount, 0, bal * 2);

        vm.startPrank(admin);
        investors.setInvestor(from, uint8(bound(tierFrom, 0, 2)), uint64(block.timestamp + 10 days));
        investors.setInvestor(to, uint8(bound(tierTo, 0, 2)), expiredTo ? uint64(block.timestamp) : uint64(block.timestamp + 1));
        vm.stopPrank();

        bool predicted = v.canTransfer(from, to, amount);
        vm.prank(from);
        (bool ok,) = address(v).call(abi.encodeCall(v.transfer, (to, amount)));
        assertEq(ok, predicted);
    }

    // ------------------------------------------------------------ LoanNFT

    function test_LoanNFT_onlyPoolOrRecovery() public {
        uint256 id = _originate(DEV1);
        address stranger = makeAddr("stranger");

        vm.prank(carol);
        vm.expectRevert(LoanNFT.OnlyPool.selector);
        nft.mint(99, bytes32(0));

        vm.startPrank(address(pool));
        vm.expectRevert(abi.encodeWithSelector(LoanNFT.TransferRestricted.selector, stranger));
        nft.transferFrom(address(pool), stranger, id);
        nft.transferFrom(address(pool), recovery, id);
        vm.stopPrank();
        assertEq(nft.ownerOf(id), recovery);

        vm.startPrank(recovery);
        vm.expectRevert(abi.encodeWithSelector(LoanNFT.TransferRestricted.selector, stranger));
        nft.transferFrom(recovery, stranger, id);
        nft.transferFrom(recovery, address(pool), id);
        vm.stopPrank();
        assertEq(nft.ownerOf(id), address(pool));
    }

    function test_forcedTransfer_onlyEnforcer() public {
        uint256 id = _originate(DEV1);
        address court = makeAddr("court");
        bytes32 role = nft.ENFORCER_ROLE();

        vm.prank(carol);
        vm.expectRevert(abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, carol, role));
        nft.forcedTransfer(address(pool), court, id);

        vm.prank(enforcer);
        vm.expectRevert(abi.encodeWithSelector(IERC721Errors.ERC721IncorrectOwner.selector, carol, id, address(pool)));
        nft.forcedTransfer(carol, court, id);

        vm.prank(enforcer);
        vm.expectEmit(true, true, true, false, address(nft));
        emit LoanNFT.ForcedTransfer(address(pool), court, id);
        nft.forcedTransfer(address(pool), court, id);
        assertEq(nft.ownerOf(id), court);
    }

    // ------------------------------------------------------------ OriginatorRegistry

    function test_RevertWhen_OriginatorRegistryUnauthorised() public {
        vm.startPrank(carol);
        vm.expectRevert();
        origReg.setOriginator(carol, 1);
        vm.expectRevert();
        origReg.setDistributor(carol, true);
        vm.expectRevert();
        origReg.setModelCap(bytes32(0), 1);
        vm.expectRevert();
        origReg.setProfile(1, true);
        vm.stopPrank();
    }
}
