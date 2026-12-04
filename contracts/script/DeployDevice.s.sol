// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Script, console} from "forge-std/Script.sol";
import {DeviceRegistry} from "../src/device/DeviceRegistry.sol";
import {HeartbeatHub} from "../src/device/HeartbeatHub.sol";
import {LockRegistry} from "../src/device/LockRegistry.sol";

/// @notice Deploys the device-chain contracts and the three lock profiles.
/// Env: PRIVATE_KEY (required), TELEPORTER (default Fuji/L1 TeleporterMessenger v1),
///      MONEY_CHAIN_BLOCKCHAIN_ID (bytes32, optional), LOCAL_NOTIFIER (optional).
/// Profile ids: 0 DEMO (1 day = 30 s), 1 KE-PAYGO, 2 IN-RBI.
/// Demo only: the deployer receives ENROLLER and EMERGENCY_UNLOCKER. The Teleporter notifier address is
/// set later with `LockRegistry.setRemote(moneyChainId, notifier)` once the money chain is deployed.
contract DeployDevice is Script {
    address internal constant DEFAULT_TELEPORTER = 0x253b2784c75e510dD0fF1da844684a1aC0aa5fcf;

    function run() external returns (DeviceRegistry registry, HeartbeatHub hub, LockRegistry locks) {
        uint256 pk = vm.envUint("PRIVATE_KEY");
        address deployer = vm.addr(pk);
        address teleporter = vm.envOr("TELEPORTER", DEFAULT_TELEPORTER);
        bytes32 moneyChainId = vm.envOr("MONEY_CHAIN_BLOCKCHAIN_ID", bytes32(0));
        address localNotifier = vm.envOr("LOCAL_NOTIFIER", address(0));

        vm.startBroadcast(pk);
        registry = new DeviceRegistry(deployer);
        hub = new HeartbeatHub(registry);
        locks = new LockRegistry(deployer, teleporter, registry);

        registry.grantRole(registry.BINDER_ROLE(), address(locks));
        registry.grantRole(registry.ENROLLER_ROLE(), deployer);
        locks.grantRole(locks.EMERGENCY_UNLOCKER_ROLE(), deployer);

        locks.createProfile("DEMO", 0, 30, 60);
        locks.createProfile("KE-PAYGO", 0, 3 days, 7 days);
        locks.createProfile("IN-RBI", 0, 30 days, 60 days);

        if (moneyChainId != bytes32(0)) locks.setRemote(moneyChainId, address(0));
        if (localNotifier != address(0)) locks.setLocalNotifier(localNotifier, true);
        vm.stopBroadcast();

        console.log("DeviceRegistry:", address(registry));
        console.log("HeartbeatHub:  ", address(hub));
        console.log("LockRegistry:  ", address(locks));
        console.log("Teleporter:    ", teleporter);
        console.log("LocalNotifier: ", localNotifier);
        console.logBytes32(moneyChainId);
    }
}
