// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ERC4626} from "@openzeppelin/contracts/token/ERC20/extensions/ERC4626.sol";
import {IAccessControl} from "@openzeppelin/contracts/access/IAccessControl.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuardTransient} from "@openzeppelin/contracts/utils/ReentrancyGuardTransient.sol";

import {MoneyBase, RevertingNotifier} from "./MoneyBase.sol";
import {LockstepPool} from "../../src/money/LockstepPool.sol";
import {ILockstepNotifier} from "../../src/interfaces/ILockstepNotifier.sol";
import {LockstepMessages} from "../../src/libraries/LockstepMessages.sol";
import {MockUSDC} from "../../src/mocks/MockUSDC.sol";
import {JuniorVault} from "../../src/money/JuniorVault.sol";

/// @notice Tries to re-enter the pool while being notified, and records what it saw.
contract ReentrantNotifier is ILockstepNotifier {
    LockstepPool public immutable pool;
    bool public reentered;
    bytes4 public reentryError;
    uint64 public seenPaidUntil;
    uint256 public seenCash;
    uint256 public loanId;

    constructor(LockstepPool pool_, MockUSDC usdc) {
        pool = pool_;
        usdc.approve(address(pool_), type(uint256).max);
    }

    function setLoan(uint256 id) external {
        loanId = id;
    }

    function notify(bytes calldata) external {
        seenPaidUntil = pool.paidUntil(loanId);
        seenCash = pool.cash();
        try pool.repay(loanId, 1) {
            reentered = true;
        } catch (bytes memory err) {
            // forge-lint: disable-next-line(unsafe-typecast)
            reentryError = bytes4(err);
        }
    }
}

contract LockstepPoolTest is MoneyBase {
    bytes32 internal constant DEV1 = keccak256("device-1");
    bytes32 internal constant DEV2 = keccak256("device-2");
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

    // ------------------------------------------------------------ vault economics

    function test_inflationAttack_unprofitable() public {
        address attacker = bob;
        uint256 attackerShares = _deposit(address(junior), attacker, 1);
        uint256 before = junior.totalAssets();

        // Classic donation: send USDC straight to the pool. Cash is an internal counter, so nothing moves.
        usdc.mint(attacker, 10_000e6);
        vm.prank(attacker);
        assertTrue(usdc.transfer(address(pool), 10_000e6));
        assertEq(junior.totalAssets(), before, "donation moved totalAssets");

        uint256 victimShares = _deposit(address(junior), originator, 10_000e6);
        assertGt(victimShares, 0);
        assertApproxEqAbs(junior.convertToAssets(victimShares), 10_000e6, 1, "victim diluted");

        vm.prank(attacker);
        uint256 out = junior.redeem(attackerShares, attacker, attacker);
        assertLe(out, 1, "attacker profited");
    }

    function test_RevertWhen_DepositBeforeSeed() public {
        JuniorVault fresh = new JuniorVault(usdc, pool, investors);
        assertEq(fresh.maxDeposit(bob), 0);
        usdc.mint(bob, 1e6);
        vm.startPrank(bob);
        usdc.approve(address(fresh), 1e6);
        vm.expectRevert(abi.encodeWithSelector(ERC4626.ERC4626ExceededMaxDeposit.selector, bob, 1e6, 0));
        fresh.deposit(1e6, bob);
        vm.stopPrank();
    }

    function test_RevertWhen_SeedTwice() public {
        vm.expectRevert(bytes4(keccak256("AlreadySeeded()")));
        junior.seed();
    }

    function testFuzz_roundTrip(uint256 amount) public {
        _fund();
        amount = bound(amount, 1, 50_000e6);
        uint256 shares = _deposit(address(senior), alice, amount);
        vm.prank(alice);
        uint256 out = senior.redeem(shares, alice, alice);
        assertLe(out, amount, "round trip profit");
        assertGe(out + 1, amount, "round trip loss > 1 wei");

        uint256 jShares = _deposit(address(junior), bob, amount);
        vm.prank(bob);
        uint256 jOut = junior.redeem(jShares, bob, bob);
        assertLe(jOut, amount);
        assertGe(jOut + 1, amount);
    }

    function test_seniorAccrues() public {
        _fund();
        uint256 claim0 = pool.seniorClaim();
        uint256 aliceShares = senior.balanceOf(alice);
        vm.warp(block.timestamp + 365 days);

        uint256 interest = claim0 * SENIOR_APR / 10_000;
        assertEq(pool.seniorClaim(), claim0 + interest);
        assertEq(pool.feesOwed(), interest / 10, "protocol fee = 10% of senior interest");
        assertEq(senior.totalAssets(), claim0 + interest);
        assertEq(junior.totalAssets(), pool.poolValue() - pool.seniorValue());
        assertApproxEqAbs(senior.convertToAssets(aliceShares), 168_000e6, 1e6);

        pool.collectFees();
        assertEq(usdc.balanceOf(treasury), interest / 10);
        assertEq(pool.feesOwed(), 0);

        vm.prank(alice);
        uint256 out = senior.redeem(aliceShares, alice, alice);
        assertApproxEqAbs(out, 168_000e6, 1e6);
        _assertValuesSum();
    }

    function test_RevertWhen_CollectFeesNothingOwed() public {
        vm.expectRevert(LockstepPool.ZeroAmount.selector);
        pool.collectFees();
    }

    function test_subordinationBlocks() public {
        _fund();
        // J = 50_001, P = 200_002 → senior may add 5J − P = 50_003.
        assertEq(senior.maxDeposit(alice), 50_003e6);
        usdc.mint(alice, 50_004e6);
        vm.startPrank(alice);
        usdc.approve(address(senior), 50_004e6);
        vm.expectRevert(
            abi.encodeWithSelector(ERC4626.ERC4626ExceededMaxDeposit.selector, alice, 50_004e6, 50_003e6)
        );
        senior.deposit(50_004e6, alice);
        senior.deposit(50_003e6, alice); // exactly 20% junior
        vm.stopPrank();

        assertEq(junior.maxWithdraw(bob), 0);
        vm.prank(bob);
        vm.expectRevert(abi.encodeWithSelector(ERC4626.ERC4626ExceededMaxWithdraw.selector, bob, 1, 0));
        junior.withdraw(1, bob, bob);

        // Any loss now pushes junior below 20%: both doors stay shut.
        _originate(DEV1);
        assertLt(pool.juniorValue() * 10_000, 2_000 * pool.poolValue());
        assertEq(senior.maxDeposit(alice), 0);
        assertEq(junior.maxWithdraw(bob), 0);
    }

    function test_juniorWithdrawWithinSubordination() public {
        _fund();
        // (5J − P) / 4 = (250_005 − 200_002) / 4 = 12_500.75
        assertEq(junior.maxWithdraw(bob), 12_500_750_000);
        vm.startPrank(bob);
        vm.expectRevert(
            abi.encodeWithSelector(ERC4626.ERC4626ExceededMaxWithdraw.selector, bob, 12_500_750_001, 12_500_750_000)
        );
        junior.withdraw(12_500_750_001, bob, bob);
        junior.withdraw(12_500_750_000, bob, bob);
        vm.stopPrank();
        assertEq(usdc.balanceOf(bob), 12_500_750_000);
        assertGe(pool.juniorValue() * 10_000, 2_000 * pool.poolValue());
    }

    function test_withdrawLimitedByCash() public {
        _fund();
        _originate(_bigParams(DEV1, 190_000e6));
        uint256 c = pool.cash();
        assertEq(c, 200_002e6 - 190_950e6);
        assertEq(senior.maxWithdraw(alice), c);

        vm.startPrank(alice);
        vm.expectRevert(abi.encodeWithSelector(ERC4626.ERC4626ExceededMaxWithdraw.selector, alice, c + 1, c));
        senior.withdraw(c + 1, alice, alice);
        senior.withdraw(c, alice, alice);
        vm.stopPrank();
        assertEq(usdc.balanceOf(alice), c);
        assertEq(pool.cash(), 0);
        assertEq(senior.maxWithdraw(alice), 0);
        assertEq(senior.maxRedeem(alice), 0);
        assertGe(usdc.balanceOf(address(pool)), pool.cash());
    }

    function test_RevertWhen_HookNotVault() public {
        vm.expectRevert(LockstepPool.OnlyVault.selector);
        pool.onDeposit(true, 1);
        vm.expectRevert(LockstepPool.OnlyVault.selector);
        pool.onWithdraw(false, carol, 1);
    }

    function test_RevertWhen_SetVaultsTwice() public {
        vm.prank(admin);
        vm.expectRevert(LockstepPool.VaultsAlreadySet.selector);
        pool.setVaults(carol, carol);
    }

    // ------------------------------------------------------------ origination

    function test_originate() public {
        _fund();
        uint256 cash0 = pool.cash();
        uint256 id = _originate(DEV1);
        assertEq(id, 1);
        uint256 principal = PRICE + PRICE * ORIG_FEE / 10_000;
        assertEq(usdc.balanceOf(distributor), PRICE);
        assertEq(usdc.balanceOf(treasury), principal - PRICE);
        assertEq(pool.cash(), cash0 - principal);
        assertEq(pool.outstanding(originator), principal);
        assertEq(pool.loanOfDevice(DEV1), id);
        assertEq(nft.ownerOf(id), address(pool));
        assertEq(nft.deviceIdHash(id), keccak256(abi.encode(DEV1)));

        LockstepPool.Loan memory l = pool.getLoan(id);
        uint256 interest = principal * APR * PERIOD * N / (10_000 * 365 days);
        assertEq(l.principal, principal);
        assertEq(l.totalInterest, interest);
        assertEq(l.instalment, (principal + interest + N - 1) / N);
        assertEq(l.paidUntil, block.timestamp + PERIOD);
        assertEq(l.profile, DEMO);

        LockstepMessages.Message memory m = notifier.last();
        assertEq(m.kind, LockstepMessages.KIND_ORIGINATED);
        assertEq(m.loanId, id);
        assertEq(m.deviceId, DEV1);
        assertEq(m.paidUntil, l.paidUntil);
        assertEq(m.seq, 1);
        assertFalse(m.closed);
        assertFalse(m.disputed);
    }

    function test_RevertWhen_DeviceDoubleFinanced() public {
        _fund();
        _originate(DEV1);
        vm.prank(originator);
        vm.expectRevert(abi.encodeWithSelector(LockstepPool.DeviceAlreadyFinanced.selector, DEV1, 1));
        pool.originate(_params(DEV1));
    }

    function test_RevertWhen_CostCapExceeded() public {
        _fund();
        LockstepPool.OriginateParams memory p = _params(DEV1);
        p.aprBps = MAX_APR + 1;
        vm.prank(originator);
        vm.expectRevert(abi.encodeWithSelector(LockstepPool.RateCapExceeded.selector, MAX_APR + 1, MAX_APR));
        pool.originate(p);

        // 60% APR over 24 × 30 days ⇒ interest ≈ 118% of principal > principal.
        p.aprBps = MAX_APR;
        p.instalments = 24;
        uint256 principal = PRICE + PRICE * ORIG_FEE / 10_000;
        uint256 interest = principal * MAX_APR * PERIOD * 24 / (10_000 * 365 days);
        vm.prank(originator);
        vm.expectRevert(abi.encodeWithSelector(LockstepPool.CostCapExceeded.selector, interest, principal));
        pool.originate(p);
    }

    function test_RevertWhen_OriginateChecksFail() public {
        _fund();
        LockstepPool.OriginateParams memory p;

        bytes32 role = pool.ORIGINATOR_ROLE();
        p = _params(DEV1);
        vm.prank(carol);
        vm.expectRevert(abi.encodeWithSelector(IAccessControl.AccessControlUnauthorizedAccount.selector, carol, role));
        pool.originate(p);

        p = _params(DEV1);
        p.distributor = carol;
        vm.prank(originator);
        vm.expectRevert(abi.encodeWithSelector(LockstepPool.NotDistributor.selector, carol));
        pool.originate(p);

        p = _params(DEV1);
        p.price = 200e6 + 1;
        vm.prank(originator);
        vm.expectRevert(abi.encodeWithSelector(LockstepPool.PriceAboveCap.selector, 200e6 + 1, 200e6));
        pool.originate(p);

        p = _params(DEV1);
        p.profile = 7;
        vm.prank(originator);
        vm.expectRevert(abi.encodeWithSelector(LockstepPool.UnknownProfile.selector, 7));
        pool.originate(p);

        p = _params(DEV1);
        p.instalments = 0;
        vm.prank(originator);
        vm.expectRevert(LockstepPool.InvalidSchedule.selector);
        pool.originate(p);

        p = _params(DEV1);
        p.borrower = address(0);
        vm.prank(originator);
        vm.expectRevert(LockstepPool.InvalidBorrower.selector);
        pool.originate(p);

        vm.prank(admin);
        origReg.setOriginator(originator, 100e6);
        vm.prank(originator);
        vm.expectRevert(LockstepPool.OriginatorLimitExceeded.selector);
        pool.originate(_params(DEV1));
        vm.prank(admin);
        origReg.setOriginator(originator, 1_000_000e6);

        p = _bigParams(DEV1, 300_000e6);
        vm.prank(originator);
        vm.expectRevert(LockstepPool.InsufficientCash.selector);
        pool.originate(p);
    }

    function test_RevertWhen_FirstLossTooLow() public {
        // Originator has no junior position.
        _deposit(address(junior), bob, 50_000e6);
        vm.prank(originator);
        vm.expectRevert(LockstepPool.FirstLossTooLow.selector);
        pool.originate(_params(DEV1));
    }

    function test_RevertWhen_NotifierUnsetOrFailsOnOriginate() public {
        _fund();
        vm.prank(admin);
        pool.setNotifier(address(0));
        vm.prank(originator);
        vm.expectRevert(LockstepPool.NotifierUnset.selector);
        pool.originate(_params(DEV1));

        address down = address(new RevertingNotifier());
        vm.prank(admin);
        pool.setNotifier(down);
        vm.prank(originator);
        vm.expectRevert(bytes("down"));
        pool.originate(_params(DEV1));
    }

    // ------------------------------------------------------------ repay

    function test_repayWaterfall() public {
        _fund();
        uint256 id = _originate(DEV1);
        LockstepPool.Loan memory l = pool.getLoan(id);
        vm.warp(l.start + PERIOD);
        uint256 accrued = uint256(l.totalInterest) * PERIOD / (uint256(PERIOD) * N);

        // A payment smaller than accrued interest goes entirely to interest; paidUntil holds.
        _repay(borrower, id, 1e6);
        LockstepPool.Loan memory a = pool.getLoan(id);
        assertEq(a.interestPaid, 1e6);
        assertEq(a.principal, l.principal);
        assertEq(a.paidUntil, l.start + PERIOD);

        // Completing one instalment: rest of interest, then principal; paidUntil +1 period.
        uint256 cash0 = pool.cash();
        _repay(borrower, id, l.instalment - 1e6);
        LockstepPool.Loan memory b = pool.getLoan(id);
        assertEq(b.interestPaid, accrued);
        assertEq(b.principal, l.principal - (l.instalment - accrued));
        assertEq(b.paidUntil, l.start + 2 * PERIOD);
        assertEq(pool.cash(), cash0 + l.instalment - 1e6);
        assertEq(pool.outstanding(originator), b.principal);

        // Early payoff: only what is owed is pulled; the loan closes.
        uint256 payoff = pool.payoffAmount(id);
        usdc.mint(borrower, payoff + 100e6);
        vm.startPrank(borrower);
        usdc.approve(address(pool), payoff + 100e6);
        pool.repay(id, payoff + 100e6);
        vm.stopPrank();
        assertEq(usdc.balanceOf(borrower), 100e6);
        assertTrue(pool.isClosed(id));
        assertEq(pool.outstanding(originator), 0);
        assertEq(pool.activeLoans().length, 0);
        _assertValuesSum();
    }

    function test_RevertWhen_RepayInvalid() public {
        _fund();
        uint256 id = _originate(DEV1);
        vm.expectRevert(LockstepPool.ZeroAmount.selector);
        pool.repay(id, 0);
        vm.expectRevert(abi.encodeWithSelector(LockstepPool.BadStatus.selector, 99, LockstepPool.Status.None));
        pool.repay(99, 1e6);
        // No allowance: the transfer fails and nothing changes.
        vm.prank(carol);
        vm.expectRevert();
        pool.repay(id, 1e6);
        assertEq(pool.getLoan(id).paidTotal, 0);
    }

    function test_ClosedIsTerminal_pool() public {
        _fund();
        uint256 id = _originate(DEV1);
        _repay(borrower, id, pool.payoffAmount(id));
        assertTrue(pool.isClosed(id));
        assertEq(pool.loanOfDevice(DEV1), 0);
        assertTrue(notifier.last().closed);

        usdc.mint(borrower, 1e6);
        vm.prank(borrower);
        vm.expectRevert(abi.encodeWithSelector(LockstepPool.BadStatus.selector, id, LockstepPool.Status.Closed));
        pool.repay(id, 1e6);
        vm.prank(borrower);
        vm.expectRevert(abi.encodeWithSelector(LockstepPool.BadStatus.selector, id, LockstepPool.Status.Closed));
        pool.openDispute(id);
        vm.prank(servicer);
        vm.expectRevert(abi.encodeWithSelector(LockstepPool.BadStatus.selector, id, LockstepPool.Status.Closed));
        pool.markDefault(id);
    }

    function test_PauseKeepsRepayAndUnlock() public {
        _fund();
        uint256 id = _originate(DEV1);

        vm.prank(carol);
        vm.expectRevert();
        pool.pause();
        vm.prank(admin);
        pool.pause();

        vm.prank(originator);
        vm.expectRevert(Pausable.EnforcedPause.selector);
        pool.originate(_params(DEV2));

        uint256 count0 = notifier.count();
        _repay(borrower, id, 20e6);
        assertEq(notifier.count(), count0 + 1, "unlock message sent while paused");
        assertEq(notifier.last().kind, LockstepMessages.KIND_PAYMENT);
        assertEq(notifier.last().paidUntil, pool.paidUntil(id));

        vm.prank(alice);
        senior.withdraw(1_000e6, alice, alice);
        assertEq(usdc.balanceOf(alice), 1_000e6);

        vm.prank(admin);
        pool.unpause();
        _originate(DEV2);
    }

    function test_repayNeverBlockedByNotifier() public {
        _fund();
        uint256 id = _originate(DEV1);
        address down = address(new RevertingNotifier());
        vm.prank(admin);
        pool.setNotifier(down);
        usdc.mint(borrower, 20e6);
        vm.startPrank(borrower);
        usdc.approve(address(pool), 20e6);
        vm.expectEmit(true, false, false, true, address(pool));
        emit LockstepPool.NotifyFailed(id, 2);
        pool.repay(id, 20e6);
        vm.stopPrank();
        assertEq(pool.getLoan(id).paidTotal, 20e6);
    }

    function testFuzz_RepayNoReentrancy(uint256 amount) public {
        _fund();
        uint256 id = _originate(DEV1);
        amount = bound(amount, 1, pool.payoffAmount(id));
        ReentrantNotifier rn = new ReentrantNotifier(pool, usdc);
        usdc.mint(address(rn), 1_000e6);
        rn.setLoan(id);
        vm.prank(admin);
        pool.setNotifier(address(rn));

        vm.warp(block.timestamp + 10 days);
        _repay(borrower, id, amount);

        assertFalse(rn.reentered(), "re-entered repay");
        assertEq(rn.reentryError(), ReentrancyGuardTransient.ReentrancyGuardReentrantCall.selector);
        // CEI: state was final before the external call.
        assertEq(rn.seenPaidUntil(), pool.paidUntil(id));
        assertEq(rn.seenCash(), pool.cash());
        assertEq(pool.getLoan(id).paidTotal, amount);
        assertEq(usdc.balanceOf(address(rn)), 1_000e6);
    }

    // ------------------------------------------------------------ messages

    function test_notifierMessagesEncodedWithIncreasingSeq() public {
        _fund();
        uint256 id1 = _originate(DEV1);
        uint256 id2 = _originate(DEV2);
        _repay(borrower, id1, 20e6);
        uint256 t0 = block.timestamp;
        vm.prank(borrower);
        pool.openDispute(id1);
        vm.warp(t0 + pool.DISPUTE_MIN_FREEZE());
        vm.prank(servicer);
        pool.resolveDispute(id1);
        _repay(borrower, id1, pool.payoffAmount(id1));

        assertEq(notifier.count(), 6);
        uint8[6] memory kinds = [0, 0, 1, 2, 2, 1];
        uint256[6] memory ids = [id1, id2, id1, id1, id1, id1];
        uint64[6] memory seqs = [uint64(1), 1, 2, 3, 4, 5];
        bool[6] memory disputed = [false, false, false, true, false, false];
        bool[6] memory closed = [false, false, false, false, false, true];
        for (uint256 i; i < 6; ++i) {
            LockstepMessages.Message memory m = notifier.decoded(i);
            assertEq(m.kind, kinds[i]);
            assertEq(m.loanId, ids[i]);
            assertEq(m.seq, seqs[i]);
            assertEq(m.disputed, disputed[i]);
            assertEq(m.closed, closed[i]);
            // paidAt is the time of the loan's last payment, not of the message.
            assertEq(m.paidAt, i == 5 ? block.timestamp : t0);
            assertEq(m.deviceId, ids[i] == id1 ? DEV1 : DEV2);
            assertEq(m.profile, DEMO);
            assertEq(notifier.messages(i), LockstepMessages.encode(m), "wire format");
        }
        assertEq(notifier.decoded(2).paidUntil, pool.getLoan(id1).start + 2 * PERIOD);
    }

    // ------------------------------------------------------------ disputes

    function test_disputeLimits() public {
        _fund();
        uint256 id = _originate(DEV1);

        vm.prank(carol);
        vm.expectRevert(LockstepPool.NotBorrower.selector);
        pool.openDispute(id);

        vm.prank(borrower);
        pool.openDispute(id);
        assertTrue(notifier.last().disputed);
        vm.prank(borrower);
        vm.expectRevert(LockstepPool.DisputeOpen.selector);
        pool.openDispute(id);

        // Only a servicer can resolve before the time limit; anyone after it.
        vm.prank(carol);
        vm.expectRevert(LockstepPool.DisputeNotExpired.selector);
        pool.resolveDispute(id);
        vm.warp(block.timestamp + pool.DISPUTE_PERIOD());
        vm.prank(carol);
        pool.resolveDispute(id);
        assertFalse(notifier.last().disputed);
        vm.expectRevert(LockstepPool.NoOpenDispute.selector);
        pool.resolveDispute(id);

        vm.prank(borrower);
        pool.openDispute(id);
        // A servicer can resolve early, but only after the minimum freeze.
        vm.prank(servicer);
        vm.expectRevert(LockstepPool.DisputeNotExpired.selector);
        pool.resolveDispute(id);
        vm.warp(block.timestamp + pool.DISPUTE_MIN_FREEZE());
        vm.prank(servicer);
        pool.resolveDispute(id);

        vm.prank(borrower);
        vm.expectRevert(LockstepPool.DisputeLimitReached.selector);
        pool.openDispute(id);
        assertEq(pool.getLoan(id).disputes, 2);
    }

    // ------------------------------------------------------------ default, write-off, recovery

    function test_RevertWhen_DefaultInvalid() public {
        _fund();
        uint256 id = _originate(DEV1);
        vm.prank(carol);
        vm.expectRevert();
        pool.markDefault(id);

        vm.warp(pool.paidUntil(id) + 90 days);
        vm.prank(servicer);
        vm.expectRevert(LockstepPool.NotLateEnough.selector);
        pool.markDefault(id);

        vm.prank(servicer);
        vm.expectRevert(abi.encodeWithSelector(LockstepPool.BadStatus.selector, id, LockstepPool.Status.Active));
        pool.writeOff(id);

        vm.expectRevert(abi.encodeWithSelector(LockstepPool.BadStatus.selector, id, LockstepPool.Status.Active));
        pool.recover(id, 1e6);
    }

    function test_defaultJuniorAbsorbs() public {
        _fund();
        uint256 id = _originate(DEV1);
        uint256 juniorBefore = pool.juniorValue();
        _defaultAndWriteOff(id);

        assertEq(uint8(pool.getLoan(id).status), uint8(LockstepPool.Status.WrittenOff));
        assertEq(nft.ownerOf(id), recovery);
        assertEq(pool.nav(), 0);
        assertEq(pool.outstanding(originator), 0);
        assertEq(pool.seniorValue(), pool.seniorClaim(), "senior untouched");
        assertEq(pool.juniorValue(), pool.cash() - pool.seniorClaim() - pool.feesOwed());
        assertLt(pool.juniorValue(), juniorBefore - PRICE, "junior absorbed the loss");
        _assertValuesSum();
    }

    function _lossBeyondJunior() internal returns (uint256 id) {
        _deposit(address(junior), originator, 30_000e6);
        _deposit(address(senior), alice, 120_000e6);
        id = _originate(_bigParams(DEV1, 100_000e6));
        _defaultAndWriteOff(id);
    }

    function test_lossExceedsJunior() public {
        _lossBeyondJunior();
        assertEq(pool.juniorValue(), 0, "junior wiped out");
        assertEq(junior.convertToAssets(junior.balanceOf(originator)), 0);
        assertEq(pool.seniorValue(), pool.poolValue());
        assertLt(pool.seniorValue(), pool.seniorClaim());
        assertLt(senior.convertToAssets(senior.balanceOf(alice)), 120_000e6, "senior takes the remainder");
        assertEq(senior.maxDeposit(alice), 0);
        _assertValuesSum();
    }

    function test_recoverySeniorFirst() public {
        uint256 id = _lossBeyondJunior();
        uint256 shortfall = pool.seniorClaim() - pool.seniorValue();
        uint256 s0 = pool.seniorValue();

        _recover(id, shortfall / 2);
        assertEq(pool.seniorValue(), s0 + shortfall / 2);
        assertEq(pool.juniorValue(), 0);

        _recover(id, shortfall - shortfall / 2 + 10_000e6);
        assertEq(pool.seniorValue(), pool.seniorClaim(), "senior made whole first");
        assertEq(pool.juniorValue(), 10_000e6, "rest to junior");
        assertGe(usdc.balanceOf(address(pool)), pool.cash());

        vm.expectRevert(LockstepPool.ZeroAmount.selector);
        pool.recover(id, 0);
    }
}

