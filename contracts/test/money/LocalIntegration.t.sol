// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {MoneyBase} from "./MoneyBase.sol";
import {LocalNotifier} from "../../src/money/LocalNotifier.sol";
import {DeviceRegistry} from "../../src/device/DeviceRegistry.sol";
import {LockRegistry} from "../../src/device/LockRegistry.sol";

/// End to end on one chain: pool → LocalNotifier → device-chain LockRegistry.
contract LocalIntegrationTest is MoneyBase {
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

    function test_paymentUnlocksAndCloseIsTerminal() public {
        uint256 id = _originate(DEV);
        assertEq(locks.loanOfDevice(DEV), id);
        assertEq(locks.lockLevel(id), 0);

        vm.warp(pool.paidUntil(id) + 2 days);
        assertEq(locks.lockLevel(id), 3, "full lock when late");

        _repay(borrower, id, pool.getLoan(id).instalment * 2);
        assertEq(locks.lockLevel(id), 0, "payment unlocks");
        assertEq(locks.loan(id).paidUntil, pool.paidUntil(id));

        vm.prank(borrower);
        pool.openDispute(id);
        assertTrue(locks.loan(id).disputed);

        _repay(borrower, id, pool.payoffAmount(id));
        assertTrue(locks.loan(id).closed);
        vm.warp(block.timestamp + 365 days);
        assertEq(locks.lockLevel(id), 0);
    }

    function test_RevertWhen_OriginateUnenrolledDevice() public {
        vm.prank(originator);
        vm.expectRevert(abi.encodeWithSelector(DeviceRegistry.DeviceNotActive.selector, keccak256("ghost")));
        pool.originate(_params(keccak256("ghost")));
    }
}
