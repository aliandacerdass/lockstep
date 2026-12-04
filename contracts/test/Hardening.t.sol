// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {MoneyBase, RevertingNotifier} from "./money/MoneyBase.sol";
import {DeviceBase} from "./device/DeviceBase.sol";
import {LockstepPool} from "../src/money/LockstepPool.sol";
import {JuniorVault} from "../src/money/JuniorVault.sol";
import {LocalNotifier} from "../src/money/LocalNotifier.sol";
import {DeviceRegistry} from "../src/device/DeviceRegistry.sol";
import {LockRegistry} from "../src/device/LockRegistry.sol";

/// Regression tests for the issues found in the 4 Dec review: impaired-pool accounting, first-loss
/// retention, written-off loans, lost notifications and out-of-order messages.
contract HardeningMoneyTest is MoneyBase {
    bytes32 internal constant DEV1 = keccak256("device-1");
    bytes32 internal constant BIG = keccak256("BIG-MODEL");

    function _recover(uint256 loanId, uint256 amount) internal {
        usdc.mint(recovery, amount);
        vm.startPrank(recovery);
        usdc.approve(address(pool), amount);
        pool.recover(loanId, amount);
        vm.stopPrank();
    }

    function _bigParams(bytes32 dev, uint256 price) internal returns (LockstepPool.OriginateParams memory p) {
        vm.prank(admin);
        origReg.setModelCap(BIG, 1_000_000e6);
        p = _params(dev);
        p.modelId = BIG;
        p.price = price;
        p.aprBps = 0;
    }

    /// Junior 30k, senior 120k, one 100k loan written off: junior is wiped, senior is impaired.
    function _lossBeyondJunior() internal returns (uint256 id) {
        _deposit(address(junior), originator, 30_000e6);
        _deposit(address(senior), alice, 120_000e6);
        id = _originate(_bigParams(DEV1, 100_000e6));
        _defaultAndWriteOff(id);
    }

    function test_juniorDepositsCloseWhileJuniorValueIsZero() public {
        uint256 id = _lossBeyondJunior();
        assertEq(pool.juniorValue(), 0);
        assertEq(junior.maxDeposit(bob), 0, "no deposits into a tranche without a share price");

        usdc.mint(bob, 1e6);
        vm.startPrank(bob);
        usdc.approve(address(junior), 1e6);
        vm.expectRevert();
        junior.deposit(1, bob);
        vm.stopPrank();

        // A recovery that restores junior value goes to the holders who took the loss.
        uint256 shortfall = pool.seniorClaim() - pool.seniorValue();
        _recover(id, shortfall + 10_000e6);
        assertApproxEqAbs(junior.convertToAssets(junior.balanceOf(originator)), 10_000e6, 1e6);
        assertGt(junior.maxDeposit(bob), 0, "deposits reopen once the tranche has value");
    }

    function test_zeroRedeemCannotWipeSeniorClaim() public {
        _deposit(address(junior), originator, 30_000e6);
        _deposit(address(senior), alice, 120_000e6);
        uint256 price = pool.cash() * 10_000 / 10_050;
        uint256 id = _originate(_bigParams(DEV1, price));
        _defaultAndWriteOff(id);
        assertEq(pool.seniorValue(), 0);
        uint256 claimBefore = pool.seniorClaim();

        vm.prank(bob);
        senior.redeem(0, bob, bob);
        assertEq(pool.seniorClaim(), claimBefore, "claim untouched");

        _recover(id, 100_000e6);
        assertGt(pool.seniorValue(), 99_000e6, "recoveries refill senior first");
        assertEq(pool.juniorValue(), 0);
    }

    function test_RevertWhen_LenderTransfersFirstLossAway() public {
        _fund();
        _originate(DEV1);
        uint256 bal = junior.balanceOf(originator);
        vm.prank(originator);
        vm.expectRevert(abi.encodeWithSelector(JuniorVault.FirstLossLocked.selector, originator));
        junior.transfer(bob, bal);
    }

    function test_RevertWhen_LenderRedeemsBelowFirstLoss() public {
        // Junior 40k of a 100k pool: the 20% subordination floor alone would let the lender leave.
        _deposit(address(junior), originator, 20_000e6);
        _deposit(address(junior), bob, 20_000e6);
        _deposit(address(senior), alice, 60_000e6);
        _originate(DEV1);
        uint256 bal = junior.balanceOf(originator);
        assertEq(junior.maxRedeem(originator), bal, "not limited by the subordination floor");

        vm.startPrank(originator);
        vm.expectRevert(abi.encodeWithSelector(JuniorVault.FirstLossLocked.selector, originator));
        junior.redeem(bal, originator, originator);
        // Anything above the minimum stays liquid: 20k held, 10% of a ~100k pool required.
        junior.redeem(bal / 4, originator, originator);
        vm.stopPrank();
        assertGe(junior.convertToAssets(junior.balanceOf(originator)) * 10, pool.poolValue());
    }

    function test_firstLossIsFreeAgainOnceLoansAreRepaid() public {
        _fund();
        uint256 id = _originate(DEV1);
        _repay(borrower, id, pool.payoffAmount(id));
        assertEq(pool.outstanding(originator), 0);
        uint256 bal = junior.balanceOf(originator);
        vm.prank(originator);
        junior.transfer(bob, bal);
        assertEq(junior.balanceOf(originator), 0);
    }

    function test_RevertWhen_CollectFeesWhileSeniorImpaired() public {
        uint256 id = _lossBeyondJunior();
        assertLt(pool.seniorValue(), pool.seniorClaim());
        vm.expectRevert(LockstepPool.SeniorImpaired.selector);
        pool.collectFees();

        _recover(id, pool.seniorClaim() - pool.seniorValue() + 1_000e6);
        pool.collectFees();
        assertGt(usdc.balanceOf(treasury), 0);
    }

    function test_defaultedLoanBecomesActiveWhenCured() public {
        _fund();
        uint256 id = _originate(DEV1);
        vm.warp(pool.paidUntil(id) + 91 days);
        vm.prank(servicer);
        pool.markDefault(id);
        uint256 navDefaulted = pool.nav();

        _repay(borrower, id, pool.amountDue(id));
        assertGe(pool.paidUntil(id), block.timestamp);
        assertEq(uint8(pool.getLoan(id).status), uint8(LockstepPool.Status.Active));
        assertGt(pool.nav(), navDefaulted, "valued as a performing loan again");
    }

    function test_partialPaymentKeepsLoanDefaulted() public {
        _fund();
        uint256 id = _originate(DEV1);
        vm.warp(pool.paidUntil(id) + 91 days);
        vm.prank(servicer);
        pool.markDefault(id);
        _repay(borrower, id, 1e6);
        assertEq(uint8(pool.getLoan(id).status), uint8(LockstepPool.Status.Defaulted));
    }

    function test_RevertWhen_TermAboveMax() public {
        _fund();
        LockstepPool.OriginateParams memory p = _params(DEV1);
        p.period = 365 days;
        p.instalments = 6;
        p.aprBps = 0;
        vm.prank(originator);
        vm.expectRevert(LockstepPool.InvalidSchedule.selector);
        pool.originate(p);
    }
}

/// Pool → LocalNotifier → LockRegistry on one chain.
contract HardeningLocalTest is MoneyBase {
    bytes32 internal constant DEV = keccak256("salt|device-1");
    DeviceRegistry internal devices;
    LockRegistry internal locks;
    LocalNotifier internal local;

    function setUp() public override {
        super.setUp();
        _fund();
        devices = new DeviceRegistry(admin);
        locks = new LockRegistry(admin, address(0), devices);
        local = new LocalNotifier(admin, address(pool), address(locks));
        (uint256 px, uint256 py) = vm.publicKeyP256(0xA11CE);
        vm.startPrank(admin);
        devices.grantRole(devices.ENROLLER_ROLE(), admin);
        devices.grantRole(devices.BINDER_ROLE(), address(locks));
        locks.createProfile("DEMO", 0, 1 days, 2 days);
        locks.setLocalNotifier(address(local), true);
        devices.enroll(DEV, bytes32(px), bytes32(py), keccak256("att"));
        pool.setNotifier(address(local));
        vm.stopPrank();
    }

    function test_writtenOffLoanCanStillBePaidAndUnlocks() public {
        uint256 id = _originate(DEV);
        _defaultAndWriteOff(id);
        assertEq(locks.lockLevel(id), 3);
        assertEq(pool.outstanding(originator), 0, "left the originator's book at write-off");
        uint256 cashBefore = pool.cash();
        uint256 navBefore = pool.nav();

        uint256 payoff = pool.payoffAmount(id);
        assertGt(payoff, 0);
        _repay(borrower, id, payoff);

        assertTrue(pool.isClosed(id));
        assertEq(pool.cash(), cashBefore + payoff, "the payment is a recovery");
        assertEq(pool.nav(), navBefore, "the loan was already out of NAV");
        assertEq(pool.outstanding(originator), 0);
        assertEq(pool.loanOfDevice(DEV), 0);
        assertTrue(locks.loan(id).closed);
        assertEq(devices.loanOf(DEV), 0, "device released");
        vm.warp(block.timestamp + 3650 days);
        assertEq(locks.lockLevel(id), 0, "closed is terminal");
    }

    function test_partialPaymentOnWrittenOffLoanMovesPaidUntil() public {
        uint256 id = _originate(DEV);
        _defaultAndWriteOff(id);
        _repay(borrower, id, pool.amountDue(id));
        assertEq(uint8(pool.getLoan(id).status), uint8(LockstepPool.Status.WrittenOff));
        assertEq(locks.lockLevel(id), 0, "current again, so unlocked");
    }

    function test_disputeOpenAtWriteOffCanStillBeResolved() public {
        uint256 id = _originate(DEV);
        vm.warp(pool.paidUntil(id) + 91 days);
        vm.prank(borrower);
        pool.openDispute(id);
        vm.startPrank(servicer);
        pool.markDefault(id);
        pool.writeOff(id);
        vm.stopPrank();
        assertEq(locks.lockLevel(id), 0, "frozen by the dispute");

        vm.warp(block.timestamp + pool.DISPUTE_PERIOD());
        pool.resolveDispute(id);
        assertFalse(locks.loan(id).disputed);
        assertEq(locks.lockLevel(id), 3);
    }

    function test_resyncDeliversALostCloseNotification() public {
        uint256 id = _originate(DEV);
        RevertingNotifier down = new RevertingNotifier();
        vm.prank(admin);
        pool.setNotifier(address(down));
        _repay(borrower, id, pool.payoffAmount(id));
        assertTrue(pool.isClosed(id));
        assertFalse(locks.loan(id).closed, "device chain missed it");

        vm.prank(admin);
        pool.setNotifier(address(local));
        vm.warp(block.timestamp + 2 hours);
        vm.expectEmit(true, false, false, true, address(locks));
        emit LockRegistry.LateUnlock(id, 2 hours);
        vm.prank(carol); // anyone
        pool.resync(id);

        assertTrue(locks.loan(id).closed);
        assertEq(devices.loanOf(DEV), 0);
        // The device can back a new loan again.
        uint256 id2 = _originate(DEV);
        assertEq(locks.loanOfDevice(DEV), id2);
    }

    function test_resyncCannotChangeState() public {
        uint256 id = _originate(DEV);
        vm.warp(pool.paidUntil(id) + 3 days);
        assertEq(locks.lockLevel(id), 3);
        pool.resync(id);
        assertEq(locks.lockLevel(id), 3);
        assertEq(locks.loan(id).paidUntil, pool.paidUntil(id));
        vm.expectRevert(abi.encodeWithSelector(LockstepPool.BadStatus.selector, 99, LockstepPool.Status.None));
        pool.resync(99);
    }

    function test_RevertWhen_ServicerResolvesDisputeBeforeMinimumFreeze() public {
        uint256 id = _originate(DEV);
        vm.warp(pool.paidUntil(id) + 3 days);
        vm.prank(borrower);
        pool.openDispute(id);
        assertEq(locks.lockLevel(id), 0);

        vm.prank(servicer);
        vm.expectRevert(LockstepPool.DisputeNotExpired.selector);
        pool.resolveDispute(id);

        vm.warp(block.timestamp + pool.DISPUTE_MIN_FREEZE());
        vm.prank(carol);
        vm.expectRevert(LockstepPool.DisputeNotExpired.selector);
        pool.resolveDispute(id);
        vm.prank(servicer);
        pool.resolveDispute(id);
        assertEq(locks.lockLevel(id), 3);
    }
}

contract HardeningDeviceTest is DeviceBase {
    uint8 internal constant PAY = 1;
    uint8 internal constant DISP = 2;

    function test_newerPaymentMessageCarriesTheDispute() public {
        uint64 due = uint64(block.timestamp);
        _originate(1, DEVICE, DEMO, due);
        vm.warp(due + 120);
        uint64 t = uint64(block.timestamp);
        // seq 3 (a partial payment sent while a dispute is open) overtakes seq 2 (the dispute).
        _deliver(_msg(PAY, 1, due, t, 3, false, true));
        assertTrue(locks.loan(1).disputed);
        assertEq(locks.lockLevel(1), 0, "the freeze is not lost");

        vm.prank(teleporter);
        vm.expectRevert(abi.encodeWithSelector(LockRegistry.StaleSeq.selector, 1, 2, 3));
        locks.receiveTeleporterMessage(MONEY_CHAIN, notifier, _msg(DISP, 1, due, t, 2, false, true));
    }

    function test_newerDisputeMessageCarriesThePayment() public {
        uint64 due = uint64(block.timestamp);
        _originate(1, DEVICE, DEMO, due);
        vm.warp(due + 120);
        uint64 t = uint64(block.timestamp);
        // seq 3 (dispute resolved) overtakes seq 2 (the payment that moved paidUntil).
        _deliver(_msg(DISP, 1, due + 1 days, t, 3, false, false));
        assertEq(locks.loan(1).paidUntil, due + 1 days);
        assertEq(locks.lockLevel(1), 0, "the payment is not lost");
    }

    function test_disputeMessageNeverMovesPaidUntilBackwards() public {
        uint64 due = uint64(block.timestamp) + 1 days;
        _originate(1, DEVICE, DEMO, due);
        _deliver(_msg(DISP, 1, due - 1 hours, uint64(block.timestamp), 2, false, false));
        assertEq(locks.loan(1).paidUntil, due);
    }

    /// On an idle chain a read sees the last block's time; the caller-supplied clock does not.
    function test_lockLevelAtUsesTheSuppliedClock() public {
        uint64 due = uint64(block.timestamp) + 100;
        _originate(1, DEVICE, DEMO, due);
        assertEq(locks.lockLevel(1), 0, "this chain's clock has not moved");
        assertEq(locks.lockLevelAt(1, due), 0);
        assertEq(locks.lockLevelAt(1, due + 1), 1);
        assertEq(locks.lockLevelAt(1, due + 30), 2);
        assertEq(locks.lockLevelAt(1, due + 60), 3);
        (uint256 loanId, uint8 level, uint64 paidUntil,,,) = locks.deviceViewAt(DEVICE, due + 60);
        assertEq(loanId, 1);
        assertEq(level, 3);
        assertEq(paidUntil, due);

        vm.warp(due + 60);
        assertEq(locks.lockLevel(1), locks.lockLevelAt(1, block.timestamp));
        // A dispute, a close or the emergency switch still wins over any supplied time.
        _deliver(_msg(DISP, 1, due, uint64(block.timestamp), 2, false, true));
        assertEq(locks.lockLevelAt(1, due + 365 days), 0);
    }

    function test_RevertWhen_ProfileIsNotGradual() public {
        vm.startPrank(admin);
        vm.expectRevert(LockRegistry.BadProfile.selector);
        locks.createProfile("INSTANT", 0, 0, 0);
        vm.expectRevert(LockRegistry.BadProfile.selector);
        locks.createProfile("NO-PARTIAL", 0, 60, 60);
        vm.stopPrank();
    }
}
