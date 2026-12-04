// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Vm} from "forge-std/Vm.sol";
import {IAccessControl} from "@openzeppelin/contracts/access/IAccessControl.sol";
import {DeviceRegistry} from "../../src/device/DeviceRegistry.sol";
import {LockRegistry} from "../../src/device/LockRegistry.sol";
import {LockstepMessages} from "../../src/libraries/LockstepMessages.sol";
import {DeviceBase} from "./DeviceBase.sol";

contract LockRegistryTest is DeviceBase {
    uint8 internal constant ORIG = 0;
    uint8 internal constant PAY = 1;
    uint8 internal constant DISP = 2;
    uint256 internal constant LOAN = 1;

    function _now() internal view returns (uint64) {
        return uint64(block.timestamp);
    }

    // ---------------------------------------------------------------- receive paths

    function test_ICM_originatesAndBinds() public {
        uint64 due = _now() + 1 days;
        vm.expectEmit(address(locks));
        emit LockRegistry.LoanBound(LOAN, DEVICE, KE_PAYGO, due);
        _originate(LOAN, DEVICE, KE_PAYGO, due);

        LockRegistry.Loan memory l = locks.loan(LOAN);
        assertTrue(l.exists);
        assertEq(l.deviceId, DEVICE);
        assertEq(l.profile, KE_PAYGO);
        assertEq(l.paidUntil, due);
        assertEq(registry.loanOf(DEVICE), LOAN);
        assertEq(locks.lockLevel(LOAN), 0);
    }

    function test_RevertWhen_ICMUnauthorised() public {
        bytes memory m = _msg(ORIG, LOAN, _now(), 0, 1, false, false);

        // wrong msg.sender
        vm.prank(makeAddr("notTeleporter"));
        vm.expectRevert(LockRegistry.Unauthorised.selector);
        locks.receiveTeleporterMessage(MONEY_CHAIN, notifier, m);

        // wrong source chain
        vm.prank(teleporter);
        vm.expectRevert(LockRegistry.Unauthorised.selector);
        locks.receiveTeleporterMessage(keccak256("other-chain"), notifier, m);

        // wrong origin sender
        vm.prank(teleporter);
        vm.expectRevert(LockRegistry.Unauthorised.selector);
        locks.receiveTeleporterMessage(MONEY_CHAIN, makeAddr("attacker"), m);

        // unconfigured remote (notifier = 0) rejects everything
        vm.prank(admin);
        locks.setRemote(MONEY_CHAIN, address(0));
        vm.prank(teleporter);
        vm.expectRevert(LockRegistry.Unauthorised.selector);
        locks.receiveTeleporterMessage(MONEY_CHAIN, address(0), m);

        assertFalse(locks.loan(LOAN).exists);
    }

    function test_ICMReplay_paySeq() public {
        _originate(LOAN, DEVICE, DEMO, _now());
        bytes memory pay2 = _msg(PAY, LOAN, _now() + 100, _now(), 2, false, false);
        _deliver(pay2);

        // exact replay
        vm.prank(teleporter);
        vm.expectRevert(abi.encodeWithSelector(LockRegistry.StaleSeq.selector, LOAN, 2, 2));
        locks.receiveTeleporterMessage(MONEY_CHAIN, notifier, pay2);

        // older seq, even with a different body
        vm.prank(teleporter);
        vm.expectRevert(abi.encodeWithSelector(LockRegistry.StaleSeq.selector, LOAN, 1, 2));
        locks.receiveTeleporterMessage(MONEY_CHAIN, notifier, _msg(PAY, LOAN, _now() + 999, _now(), 1, true, false));

        // replay through the local path is rejected by the same counter
        vm.prank(localNotifier);
        vm.expectRevert(abi.encodeWithSelector(LockRegistry.StaleSeq.selector, LOAN, 2, 2));
        locks.receiveLocal(pay2);

        // ORIGINATED replay with a higher seq cannot rebind
        vm.expectRevert(abi.encodeWithSelector(LockRegistry.LoanExists.selector, LOAN));
        vm.prank(teleporter);
        locks.receiveTeleporterMessage(MONEY_CHAIN, notifier, _msg(ORIG, LOAN, 0, 0, 9, false, false));

        assertEq(locks.loan(LOAN).lastSeq, 2);
        assertEq(locks.loan(LOAN).paidUntil, _now() + 100);
    }

    function test_LocalReceiverOnlyAllowlisted() public {
        bytes memory m = _msg(ORIG, LOAN, _now(), 0, 1, false, false);

        vm.prank(makeAddr("stranger"));
        vm.expectRevert(LockRegistry.Unauthorised.selector);
        locks.receiveLocal(m);

        vm.prank(teleporter); // the Teleporter address is not a local notifier either
        vm.expectRevert(LockRegistry.Unauthorised.selector);
        locks.receiveLocal(m);

        vm.prank(localNotifier);
        locks.receiveLocal(m);
        assertTrue(locks.loan(LOAN).exists);

        vm.prank(admin);
        locks.setLocalNotifier(localNotifier, false);
        vm.prank(localNotifier);
        vm.expectRevert(LockRegistry.Unauthorised.selector);
        locks.receiveLocal(_msg(PAY, LOAN, _now() + 1, _now(), 2, false, false));

        // only the admin manages the allowlist
        vm.prank(localNotifier);
        vm.expectRevert(
            abi.encodeWithSelector(
                IAccessControl.AccessControlUnauthorizedAccount.selector, localNotifier, bytes32(0)
            )
        );
        locks.setLocalNotifier(localNotifier, true);
    }

    function test_RevertWhen_UnknownKindOrLoanOrProfile() public {
        vm.expectRevert(abi.encodeWithSelector(LockRegistry.UnknownKind.selector, 3));
        _deliver(_msg(3, LOAN, 0, 0, 1, false, false));
        vm.expectRevert(abi.encodeWithSelector(LockRegistry.UnknownLoan.selector, LOAN));
        _deliver(_msg(PAY, LOAN, 0, 0, 1, false, false));
        vm.expectRevert(abi.encodeWithSelector(LockRegistry.UnknownProfile.selector, 3));
        _deliver(_msgFull(ORIG, LOAN, DEVICE, 3, 0, 0, 1, false, false));
        vm.expectRevert(DeviceRegistry.ZeroLoanId.selector);
        _deliver(_msgFull(ORIG, 0, DEVICE, DEMO, 0, 0, 1, false, false));
    }

    // ---------------------------------------------------------------- double financing

    function test_RevertWhen_DeviceDoubleFinanced() public {
        _originate(LOAN, DEVICE, DEMO, _now());
        vm.expectRevert(abi.encodeWithSelector(DeviceRegistry.DeviceAlreadyBound.selector, DEVICE, LOAN));
        _originate(2, DEVICE, DEMO, _now());

        // an unenrolled or revoked device cannot be financed
        vm.expectRevert(abi.encodeWithSelector(DeviceRegistry.DeviceNotActive.selector, bytes32("ghost")));
        _originate(3, bytes32("ghost"), DEMO, _now());

        // after the loan closes, the device may back a new loan
        _deliver(_msg(PAY, LOAN, _now(), _now(), 2, true, false));
        assertEq(registry.loanOf(DEVICE), 0);
        _originate(2, DEVICE, DEMO, _now());
        assertEq(registry.loanOf(DEVICE), 2);
        (uint256 loanId,,,,,) = locks.deviceView(DEVICE);
        assertEq(loanId, 2);
    }

    // ---------------------------------------------------------------- lock ladder

    function test_LockLadder_profileTimes() public {
        bytes32 dev2 = keccak256("salt|device-2");
        bytes32 dev3 = keccak256("salt|device-3");
        _enroll(dev2, 0xD2);
        _enroll(dev3, 0xD3);
        uint64 due = _now();
        _originate(1, DEVICE, DEMO, due);
        _originate(2, dev2, KE_PAYGO, due);
        _originate(3, dev3, IN_RBI, due);

        // at or before paidUntil: open
        assertEq(locks.lockLevel(1), 0);
        assertEq(locks.lockLevel(2), 0);
        assertEq(locks.lockLevel(3), 0);

        _checkLadder(1, due, 30, 60);
        _checkLadder(2, due, 3 days, 7 days);
        _checkLadder(3, due, 30 days, 60 days);
    }

    function _checkLadder(uint256 loanId, uint64 due, uint256 partialAfter, uint256 fullAfter) internal {
        vm.warp(due + 1);
        assertEq(locks.lockLevel(loanId), 1, "notice right after due");
        vm.warp(due + partialAfter - 1);
        assertEq(locks.lockLevel(loanId), 1, "notice before partial");
        vm.warp(due + partialAfter);
        assertEq(locks.lockLevel(loanId), 2, "partial");
        vm.warp(due + fullAfter - 1);
        assertEq(locks.lockLevel(loanId), 2, "partial before full");
        vm.warp(due + fullAfter);
        assertEq(locks.lockLevel(loanId), 3, "full");
        vm.warp(due + fullAfter + 365 days);
        assertEq(locks.lockLevel(loanId), 3, "stays full");
        vm.warp(due);
    }

    function test_PaymentUnlocks() public {
        uint64 due = _now();
        _originate(LOAN, DEVICE, DEMO, due);
        vm.warp(due + 61);
        assertEq(locks.lockLevel(LOAN), 3);

        vm.expectEmit(address(locks));
        emit LockRegistry.Unlocked(LOAN, _now() + 30);
        vm.prank(localNotifier);
        locks.receiveLocal(_msg(PAY, LOAN, _now() + 30, _now(), 2, false, false));
        assertEq(locks.lockLevel(LOAN), 0);
    }

    function test_LateUnlockEmitted() public {
        uint64 due = _now();
        _originate(LOAN, DEVICE, DEMO, due);
        uint64 paidAt = _now();
        vm.warp(paidAt + 1 hours + 15 minutes); // relayer outage

        vm.expectEmit(address(locks));
        emit LockRegistry.LateUnlock(LOAN, 1 hours + 15 minutes);
        _deliver(_msg(PAY, LOAN, _now() + 1 days, paidAt, 2, false, false));
    }

    function test_NoLateUnlockWithinOneHour() public {
        _originate(LOAN, DEVICE, DEMO, _now());
        uint64 paidAt = _now();
        vm.warp(paidAt + 1 hours);
        vm.recordLogs();
        _deliver(_msg(PAY, LOAN, _now() + 1 days, paidAt, 2, false, false));
        Vm.Log[] memory logs = vm.getRecordedLogs();
        assertEq(logs.length, 1);
        assertEq(logs[0].topics[0], LockRegistry.Unlocked.selector);
    }

    // ---------------------------------------------------------------- terminal / dispute

    function test_ClosedIsTerminal() public {
        uint64 due = _now();
        _originate(LOAN, DEVICE, DEMO, due);
        _deliver(_msg(PAY, LOAN, due, _now(), 2, true, false));
        assertTrue(locks.loan(LOAN).closed);
        assertEq(locks.lockLevel(LOAN), 0);

        // no later message can reopen, re-dispute or move the loan
        vm.expectRevert(abi.encodeWithSelector(LockRegistry.LoanIsClosed.selector, LOAN));
        _deliver(_msg(PAY, LOAN, due, _now(), 3, false, false));
        vm.expectRevert(abi.encodeWithSelector(LockRegistry.LoanIsClosed.selector, LOAN));
        _deliver(_msg(DISP, LOAN, due, _now(), 3, false, true));

        vm.warp(due + 10 * 365 days);
        assertEq(locks.lockLevel(LOAN), 0);
        (, uint8 level,, bool closed,,) = locks.deviceView(DEVICE);
        assertEq(level, 0);
        assertTrue(closed);
    }

    function test_DisputeFreezesLock() public {
        uint64 due = _now();
        _originate(LOAN, DEVICE, DEMO, due);
        vm.warp(due + 45);
        assertEq(locks.lockLevel(LOAN), 2);

        _deliver(_msg(DISP, LOAN, 0, 0, 2, false, true));
        assertEq(locks.lockLevel(LOAN), 0);
        vm.warp(due + 30 days);
        assertEq(locks.lockLevel(LOAN), 0, "frozen while disputed");

        // the pool resolves the dispute; the computed ladder resumes
        _deliver(_msg(DISP, LOAN, 0, 0, 3, false, false));
        assertEq(locks.lockLevel(LOAN), 3);
    }

    // ---------------------------------------------------------------- v1.1

    function test_ProfileImmutableAfterOrigination() public {
        uint64 due = _now();
        _originate(LOAN, DEVICE, KE_PAYGO, due);
        LockRegistry.Profile memory before = locks.profile(KE_PAYGO);

        // admin can only append profiles; nothing edits an existing one
        vm.prank(admin);
        uint8 harsh = locks.createProfile("HARSH", 0, 1, 2);
        assertEq(harsh, 3);
        LockRegistry.Profile memory afterP = locks.profile(KE_PAYGO);
        assertEq(afterP.partialAfter, before.partialAfter);
        assertEq(afterP.fullAfter, before.fullAfter);

        // a later message carrying a different profile id does not change the loan's profile
        _deliver(_msgFull(PAY, LOAN, DEVICE, harsh, due, _now(), 2, false, false));
        assertEq(locks.loan(LOAN).profile, KE_PAYGO);

        vm.warp(due + 2 days);
        assertEq(locks.lockLevel(LOAN), 1, "KE-PAYGO timing, not HARSH");

        // invalid ladders are refused
        vm.prank(admin);
        vm.expectRevert(LockRegistry.BadProfile.selector);
        locks.createProfile("BAD", 10, 5, 20);
    }

    function test_EmergencyUnlockerCannotLock() public {
        uint64 due = _now();
        _originate(LOAN, DEVICE, DEMO, due);

        // the emergency role has no admin or messaging power
        vm.startPrank(unlocker);
        vm.expectRevert(LockRegistry.Unauthorised.selector);
        locks.receiveLocal(_msg(PAY, LOAN, 0, 0, 2, false, false));
        vm.expectRevert();
        locks.createProfile("X", 0, 0, 0);
        vm.expectRevert();
        locks.setRemote(MONEY_CHAIN, unlocker);
        vm.expectRevert();
        locks.setLocalNotifier(unlocker, true);
        vm.stopPrank();
        assertEq(locks.lockLevel(LOAN), 0, "paid-up loan stays open");

        // emergencyOpen lowers a locked loan and it stays open forever
        vm.warp(due + 60);
        assertEq(locks.lockLevel(LOAN), 3);
        vm.prank(unlocker);
        locks.emergencyOpen(LOAN);
        assertEq(locks.lockLevel(LOAN), 0);
        vm.warp(due + 365 days);
        assertEq(locks.lockLevel(LOAN), 0);

        // a payment message with an older paidUntil cannot raise the level either
        bytes32 dev2 = keccak256("salt|device-2");
        _enroll(dev2, 0xD2);
        _originate(2, dev2, DEMO, _now() + 1 days);
        _deliver(_msgFull(PAY, 2, dev2, DEMO, _now() - 1 days, _now(), 2, false, false));
        assertEq(locks.loan(2).paidUntil, _now() + 1 days);
        assertEq(locks.lockLevel(2), 0);

        // only the role holder can use the emergency functions
        vm.expectRevert();
        locks.emergencyOpen(2);
        vm.expectRevert();
        locks.emergencyOpenAll();
    }

    function test_EmergencyOpenAllZeroesLevels() public {
        bytes32 dev2 = keccak256("salt|device-2");
        _enroll(dev2, 0xD2);
        uint64 due = _now();
        _originate(1, DEVICE, DEMO, due);
        _originate(2, dev2, KE_PAYGO, due);
        vm.warp(due + 8 days);
        assertEq(locks.lockLevel(1), 3);
        assertEq(locks.lockLevel(2), 3);

        vm.expectEmit(address(locks));
        emit LockRegistry.EmergencyOpenAll();
        vm.prank(unlocker);
        locks.emergencyOpenAll();

        assertEq(locks.lockLevel(1), 0);
        assertEq(locks.lockLevel(2), 0);
        (, uint8 level,,,,) = locks.deviceView(dev2);
        assertEq(level, 0);
        vm.warp(due + 1000 days);
        assertEq(locks.lockLevel(1), 0);
    }

    function test_DeviceView() public {
        uint64 due = _now() + 10;
        _originate(LOAN, DEVICE, DEMO, due);
        vm.warp(due + 31);
        (uint256 loanId, uint8 level, uint64 paidUntil, bool closed, bool disputed, uint256 lease) =
            locks.deviceView(DEVICE);
        assertEq(loanId, LOAN);
        assertEq(level, 2);
        assertEq(paidUntil, due);
        assertFalse(closed);
        assertFalse(disputed);
        assertEq(lease, 72 hours);

        (loanId, level,,,, lease) = locks.deviceView(keccak256("unknown"));
        assertEq(loanId, 0);
        assertEq(level, 0);
        assertEq(lease, 72 hours);
    }

    /// The struct-based encode/decode is byte-identical to the flat 9-field tuple (wire format unchanged).
    function test_MessageWireFormat() public pure {
        bytes memory flat = abi.encode(uint8(1), uint256(7), DEVICE, uint8(2), uint64(11), uint64(12), uint64(13), true, false);
        bytes memory viaLib = _msgFull(1, 7, DEVICE, 2, 11, 12, 13, true, false);
        assertEq(viaLib, flat);
        LockstepMessages.Message memory m = LockstepMessages.decode(flat);
        assertEq(m.loanId, 7);
        assertEq(m.seq, 13);
        assertTrue(m.closed);
    }

    function _enroll(bytes32 id, uint256 key) internal {
        (bytes32 x, bytes32 y) = _pub(key);
        vm.prank(enroller);
        registry.enroll(id, x, y, keccak256(abi.encode(id)));
    }
}
