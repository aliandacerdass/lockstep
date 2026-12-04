// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {DeviceRegistry} from "../../src/device/DeviceRegistry.sol";
import {DeviceBase} from "./DeviceBase.sol";

contract DeviceRegistryTest is DeviceBase {
    function test_Enroll() public view {
        DeviceRegistry.Device memory d = registry.device(DEVICE);
        assertEq(d.pubX, pubX);
        assertEq(d.pubY, pubY);
        assertEq(d.attestationHash, keccak256("attestation-1"));
        assertTrue(d.active);
        assertEq(d.loanId, 0);
        assertEq(registry.deviceOfKey(keccak256(abi.encode(pubX, pubY))), DEVICE);
    }

    function test_RevertWhen_NotEnroller() public {
        (bytes32 x, bytes32 y) = _pub(0xD2);
        vm.expectRevert();
        registry.enroll(keccak256("d2"), x, y, 0);
        vm.expectRevert();
        registry.rotateKey(DEVICE, x, y, 0);
        vm.expectRevert();
        registry.revoke(DEVICE);
        vm.expectRevert();
        registry.bind(DEVICE, 1);
    }

    function test_RevertWhen_KeyReused() public {
        vm.startPrank(enroller);
        vm.expectRevert(abi.encodeWithSelector(DeviceRegistry.KeyAlreadyUsed.selector, keccak256(abi.encode(pubX, pubY))));
        registry.enroll(keccak256("d2"), pubX, pubY, 0);

        // a rotated-out key stays reserved
        (bytes32 x2, bytes32 y2) = _pub(0xD2);
        registry.rotateKey(DEVICE, x2, y2, keccak256("attestation-2"));
        vm.expectRevert(abi.encodeWithSelector(DeviceRegistry.KeyAlreadyUsed.selector, keccak256(abi.encode(pubX, pubY))));
        registry.enroll(keccak256("d2"), pubX, pubY, 0);
        vm.stopPrank();
    }

    function test_RevertWhen_DuplicateOrInvalid() public {
        (bytes32 x, bytes32 y) = _pub(0xD2);
        vm.startPrank(enroller);
        vm.expectRevert(abi.encodeWithSelector(DeviceRegistry.AlreadyEnrolled.selector, DEVICE));
        registry.enroll(DEVICE, x, y, 0);
        vm.expectRevert(DeviceRegistry.ZeroDeviceId.selector);
        registry.enroll(bytes32(0), x, y, 0);
        vm.expectRevert(DeviceRegistry.InvalidPublicKey.selector);
        registry.enroll(keccak256("d2"), bytes32(uint256(1)), bytes32(uint256(2)), 0);
        vm.stopPrank();
    }

    function test_RotateKey() public {
        (bytes32 x2, bytes32 y2) = _pub(0xD2);
        vm.prank(enroller);
        registry.rotateKey(DEVICE, x2, y2, keccak256("attestation-2"));
        (bytes32 x, bytes32 y, bool active,) = registry.keyOf(DEVICE);
        assertEq(x, x2);
        assertEq(y, y2);
        assertTrue(active);
    }

    function test_Revoke() public {
        vm.startPrank(enroller);
        registry.revoke(DEVICE);
        assertFalse(registry.device(DEVICE).active);
        (bytes32 x2, bytes32 y2) = _pub(0xD2);
        vm.expectRevert(abi.encodeWithSelector(DeviceRegistry.DeviceNotActive.selector, DEVICE));
        registry.rotateKey(DEVICE, x2, y2, 0);
        vm.expectRevert(abi.encodeWithSelector(DeviceRegistry.DeviceNotActive.selector, DEVICE));
        registry.revoke(DEVICE);
        vm.stopPrank();
    }
}
