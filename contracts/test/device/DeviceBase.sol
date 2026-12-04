// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {DeviceRegistry} from "../../src/device/DeviceRegistry.sol";
import {HeartbeatHub} from "../../src/device/HeartbeatHub.sol";
import {LockRegistry} from "../../src/device/LockRegistry.sol";
import {LockstepMessages} from "../../src/libraries/LockstepMessages.sol";

/// Shared fixture: device-chain contracts, three profiles, one enrolled phone with a real P-256 key.
/// Signatures come from forge-std `vm.signP256` (present in forge-std v1.17.0), over sha256 of the exact
/// payload bytes, which is what Android `SHA256withECDSA` produces.
abstract contract DeviceBase is Test {
    uint256 internal constant N = 0xFFFFFFFF00000000FFFFFFFFFFFFFFFFBCE6FAADA7179E84F3B9CAC2FC632551;

    address internal admin = makeAddr("admin");
    address internal enroller = makeAddr("enroller");
    address internal unlocker = makeAddr("unlocker");
    address internal teleporter = makeAddr("teleporter");
    address internal notifier = makeAddr("notifier"); // Teleporter notifier on the money chain
    address internal localNotifier = makeAddr("localNotifier");
    address internal relayer = makeAddr("relayer");
    bytes32 internal constant MONEY_CHAIN = keccak256("fuji-c-chain-blockchain-id");

    uint8 internal constant DEMO = 0;
    uint8 internal constant KE_PAYGO = 1;
    uint8 internal constant IN_RBI = 2;

    DeviceRegistry internal registry;
    HeartbeatHub internal hub;
    LockRegistry internal locks;

    uint256 internal pk = 0xA11CE5EED;
    bytes32 internal pubX;
    bytes32 internal pubY;
    bytes32 internal constant DEVICE = keccak256("salt|device-1");

    function setUp() public virtual {
        vm.warp(1_800_000_000);
        vm.roll(10_000);

        registry = new DeviceRegistry(admin);
        hub = new HeartbeatHub(registry);
        locks = new LockRegistry(admin, teleporter, registry);

        vm.startPrank(admin);
        registry.grantRole(registry.ENROLLER_ROLE(), enroller);
        registry.grantRole(registry.BINDER_ROLE(), address(locks));
        locks.grantRole(locks.EMERGENCY_UNLOCKER_ROLE(), unlocker);
        locks.createProfile("DEMO", 0, 30, 60);
        locks.createProfile("KE-PAYGO", 0, 3 days, 7 days);
        locks.createProfile("IN-RBI", 0, 30 days, 60 days);
        locks.setRemote(MONEY_CHAIN, notifier);
        locks.setLocalNotifier(localNotifier, true);
        vm.stopPrank();

        (pubX, pubY) = _pub(pk);
        vm.prank(enroller);
        registry.enroll(DEVICE, pubX, pubY, keccak256("attestation-1"));
    }

    // ------------------------------------------------------------ P-256 helpers

    function _pub(uint256 key) internal pure returns (bytes32, bytes32) {
        (uint256 x, uint256 y) = vm.publicKeyP256(key);
        return (bytes32(x), bytes32(y));
    }

    /// Payload built independently of the contract (8 x 32-byte words).
    function _payload(
        bytes32 typehash,
        uint256 chainId,
        address hubAddr,
        bytes32 id,
        uint256 loanId,
        uint64 seq,
        bytes32 anchorHash,
        uint8 value
    ) internal pure returns (bytes memory) {
        return abi.encode(typehash, chainId, hubAddr, id, loanId, seq, anchorHash, value);
    }

    /// Sign sha256(payload) like Android SHA256withECDSA, then normalise to low-s like the phone must.
    function _signPayload(uint256 key, bytes memory payload) internal pure returns (bytes32 r, bytes32 s) {
        (r, s) = vm.signP256(key, sha256(payload));
        if (uint256(s) > N / 2) s = bytes32(N - uint256(s));
    }

    /// Set a known hash for a recent anchor block and return its number.
    function _anchor() internal returns (uint256 anchor, bytes32 anchorHash) {
        anchor = block.number - 5;
        anchorHash = keccak256(abi.encode("anchor", anchor));
        vm.setBlockhash(anchor, anchorHash);
    }

    function _signHeartbeat(uint64 seq, uint8 state)
        internal
        returns (uint256 anchor, bytes32 r, bytes32 s)
    {
        bytes32 anchorHash;
        (anchor, anchorHash) = _anchor();
        (r, s) = _signPayload(
            pk,
            _payload(
                hub.HB_TYPEHASH(), block.chainid, address(hub), DEVICE, registry.loanOf(DEVICE), seq, anchorHash, state
            )
        );
    }

    // ------------------------------------------------------------ message helpers

    function _msg(uint8 kind, uint256 loanId, uint64 paidUntil, uint64 paidAt, uint64 seq, bool closed, bool disputed)
        internal
        pure
        returns (bytes memory)
    {
        return _msgFull(kind, loanId, DEVICE, DEMO, paidUntil, paidAt, seq, closed, disputed);
    }

    function _msgFull(
        uint8 kind,
        uint256 loanId,
        bytes32 deviceId,
        uint8 profile,
        uint64 paidUntil,
        uint64 paidAt,
        uint64 seq,
        bool closed,
        bool disputed
    ) internal pure returns (bytes memory) {
        return LockstepMessages.encode(
            LockstepMessages.Message(kind, loanId, deviceId, profile, paidUntil, paidAt, seq, closed, disputed)
        );
    }

    function _deliver(bytes memory message) internal {
        vm.prank(teleporter);
        locks.receiveTeleporterMessage(MONEY_CHAIN, notifier, message);
    }

    function _originate(uint256 loanId, bytes32 deviceId, uint8 profile, uint64 paidUntil) internal {
        _deliver(_msgFull(LockstepMessages.KIND_ORIGINATED, loanId, deviceId, profile, paidUntil, 0, 1, false, false));
    }
}
