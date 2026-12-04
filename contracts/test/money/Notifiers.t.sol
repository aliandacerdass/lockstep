// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";

import {LocalNotifier} from "../../src/money/LocalNotifier.sol";
import {TeleporterNotifier} from "../../src/money/TeleporterNotifier.sol";
import {ILocalReceiver} from "../../src/interfaces/ILocalReceiver.sol";
import {TeleporterMessageInput} from "../../src/interfaces/ITeleporter.sol";

contract MockReceiver is ILocalReceiver {
    bytes public lastMessage;
    address public lastSender;

    function receiveLocal(bytes calldata message) external {
        lastMessage = message;
        lastSender = msg.sender;
    }
}

contract MockMessenger {
    TeleporterMessageInput internal _last;

    function sendCrossChainMessage(TeleporterMessageInput calldata input) external returns (bytes32) {
        _last = input;
        return keccak256(input.message);
    }

    function last() external view returns (TeleporterMessageInput memory) {
        return _last;
    }
}

contract NotifiersTest is Test {
    address internal admin = makeAddr("admin");
    address internal pool = makeAddr("pool");
    bytes32 internal constant L1_ID = keccak256("lockstep-l1");
    address internal lockRegistry = makeAddr("lockRegistry");

    function test_localNotifierForwards() public {
        MockReceiver r = new MockReceiver();
        LocalNotifier n = new LocalNotifier(admin, pool, address(0));

        vm.prank(admin);
        n.setTarget(address(r));
        vm.prank(pool);
        n.notify(hex"c0ffee");
        assertEq(r.lastMessage(), hex"c0ffee");
        assertEq(r.lastSender(), address(n));
    }

    function test_RevertWhen_LocalNotifierCallerNotPool() public {
        LocalNotifier n = new LocalNotifier(admin, pool, address(new MockReceiver()));
        vm.expectRevert(LocalNotifier.OnlyPool.selector);
        n.notify(hex"01");
        vm.expectRevert();
        n.setTarget(address(1));
    }

    function test_teleporterNotifierSends() public {
        MockMessenger m = new MockMessenger();
        TeleporterNotifier n = new TeleporterNotifier(admin, address(m), pool, L1_ID, lockRegistry, 300_000);

        vm.prank(admin);
        n.setGasLimit(400_000);
        vm.prank(pool);
        n.notify(hex"beef");

        TeleporterMessageInput memory input = m.last();
        assertEq(input.destinationBlockchainID, L1_ID);
        assertEq(input.destinationAddress, lockRegistry);
        assertEq(input.feeInfo.feeTokenAddress, address(0));
        assertEq(input.feeInfo.amount, 0);
        assertEq(input.requiredGasLimit, 400_000);
        assertEq(input.allowedRelayerAddresses.length, 0);
        assertEq(input.message, hex"beef");
    }

    function test_RevertWhen_TeleporterNotifierCallerNotPool() public {
        TeleporterNotifier n =
            new TeleporterNotifier(admin, address(new MockMessenger()), pool, L1_ID, lockRegistry, 300_000);
        vm.expectRevert(TeleporterNotifier.OnlyPool.selector);
        n.notify(hex"01");
        vm.expectRevert();
        n.setGasLimit(1);
    }
}
