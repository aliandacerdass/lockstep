// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {P256} from "@openzeppelin/contracts/utils/cryptography/P256.sol";
import {HeartbeatHub} from "../../src/device/HeartbeatHub.sol";
import {DeviceBase} from "./DeviceBase.sol";

contract HeartbeatHubTest is DeviceBase {
    address internal constant P256_PRECOMPILE = address(0x100);

    // Real vector from script/p256/lockstep_sign.py (Python `cryptography`, SHA256withECDSA, low-s):
    //   key 0xa11ce...01, chainId 43113, hub 0x…00b0, id 0xdd…dd, loanId 1, seq 1, anchorHash 0xab…ab, state 0.
    // Live Fuji check 2026-12-04 (read-only `cast call 0x…0100 <digest||r||s||x||y>` on
    // https://api.avax-test.network/ext/bc/C/rpc): returned 0x…0001; with the first digest byte changed it
    // returned 0x (empty), i.e. the precompile signals "invalid" with empty data, not a revert.
    bytes32 internal constant PY_DIGEST = 0x4e249c4ec20cf5b365c4cf0ae685c40f8c230a190c5a60fe715e3f018143361b;
    bytes32 internal constant PY_R = 0x8686601cc8b977480e54a8c97260ef6797e62bd52e3617f65dca66caaf6ed603;
    bytes32 internal constant PY_S = 0x6916d82f16c0104005d3ff8ce04d53ed17ae61ff46abf95f0af5b4f718cd1804;
    bytes32 internal constant PY_X = 0xfd7f9e1321e2d39e1d1e42b514d2798e586dd3238c0cee306ad12598b7d12747;
    bytes32 internal constant PY_Y = 0x8ad0e33bdb0508775e822828139f15e476cb90a8466c566643f848c41d3aeb51;

    function test_Heartbeat_realSignature() public {
        (uint256 anchor, bytes32 r, bytes32 s) = _signHeartbeat(1, 0);
        vm.expectEmit(address(hub));
        emit HeartbeatHub.Heartbeat(DEVICE, 0, 1, 0);
        vm.prank(relayer);
        hub.heartbeat(DEVICE, 1, anchor, 0, r, s);

        (uint64 lastSeq, uint64 lastSeen,,,) = hub.status(DEVICE);
        assertEq(lastSeq, 1);
        assertEq(lastSeen, block.timestamp);
        assertTrue(hub.isFresh(DEVICE, 60));
        vm.warp(block.timestamp + 61);
        assertFalse(hub.isFresh(DEVICE, 60));
    }

    function test_Heartbeat_carriesBoundLoanId() public {
        _originate(7, DEVICE, DEMO, uint64(block.timestamp + 100));
        (uint256 anchor, bytes32 r, bytes32 s) = _signHeartbeat(1, 2);
        vm.expectEmit(address(hub));
        emit HeartbeatHub.Heartbeat(DEVICE, 7, 1, 2);
        hub.heartbeat(DEVICE, 1, anchor, 2, r, s);
    }

    function test_LockReceipt_realSignature() public {
        (uint256 anchor, bytes32 anchorHash) = _anchor();
        (bytes32 r, bytes32 s) = _signPayload(
            pk, _payload(hub.LR_TYPEHASH(), block.chainid, address(hub), DEVICE, 0, 1, anchorHash, 3)
        );
        vm.expectEmit(address(hub));
        emit HeartbeatHub.LockReceipt(DEVICE, 0, 1, 3);
        hub.lockReceipt(DEVICE, 1, anchor, 3, r, s);
        (,, uint64 receiptAt,, uint8 level) = hub.status(DEVICE);
        assertEq(receiptAt, block.timestamp);
        assertEq(level, 3);
        assertFalse(hub.isFresh(DEVICE, 1 days)); // receipts are not heartbeats
    }

    function test_PayloadHelperMatchesIndependentEncoding() public view {
        bytes32 a = keccak256("a");
        assertEq(
            hub.payload(hub.HB_TYPEHASH(), DEVICE, 9, 4, a, 1),
            _payload(hub.HB_TYPEHASH(), block.chainid, address(hub), DEVICE, 9, 4, a, 1)
        );
        assertEq(hub.payload(hub.HB_TYPEHASH(), DEVICE, 9, 4, a, 1).length, 256);
    }

    function test_RevertWhen_HeartbeatSeqReused() public {
        (uint256 anchor, bytes32 r, bytes32 s) = _signHeartbeat(1, 0);
        hub.heartbeat(DEVICE, 1, anchor, 0, r, s);
        vm.expectRevert(abi.encodeWithSelector(HeartbeatHub.SeqNotIncreasing.selector, 1, 1));
        hub.heartbeat(DEVICE, 1, anchor, 0, r, s);

        // a lower seq is rejected too, and receipts share the counter
        (anchor, r, s) = _signHeartbeat(5, 0);
        hub.heartbeat(DEVICE, 5, anchor, 0, r, s);
        vm.expectRevert(abi.encodeWithSelector(HeartbeatHub.SeqNotIncreasing.selector, 4, 5));
        hub.lockReceipt(DEVICE, 4, anchor, 0, r, s);
    }

    function test_RevertWhen_StaleAnchor() public {
        uint256 old = block.number - 201;
        bytes32 oldHash = keccak256("old");
        vm.setBlockhash(old, oldHash);
        (bytes32 r, bytes32 s) =
            _signPayload(pk, _payload(hub.HB_TYPEHASH(), block.chainid, address(hub), DEVICE, 0, 1, oldHash, 0));
        vm.expectRevert(abi.encodeWithSelector(HeartbeatHub.StaleAnchor.selector, old));
        hub.heartbeat(DEVICE, 1, old, 0, r, s);

        // exactly 200 blocks old is still accepted
        vm.setBlockhash(old + 1, oldHash);
        hub.heartbeat(DEVICE, 1, old + 1, 0, r, s);

        // the current block (blockhash = 0) and future blocks are rejected: no pre-signing
        vm.expectRevert(abi.encodeWithSelector(HeartbeatHub.StaleAnchor.selector, block.number));
        hub.heartbeat(DEVICE, 2, block.number, 0, r, s);
        vm.expectRevert(abi.encodeWithSelector(HeartbeatHub.StaleAnchor.selector, block.number + 1));
        hub.heartbeat(DEVICE, 2, block.number + 1, 0, r, s);
    }

    function test_RevertWhen_HighS() public {
        (uint256 anchor, bytes32 r, bytes32 s) = _signHeartbeat(1, 0);
        bytes32 highS = bytes32(N - uint256(s)); // mathematically valid, but malleable
        vm.expectRevert(HeartbeatHub.BadSignature.selector);
        hub.heartbeat(DEVICE, 1, anchor, 0, r, highS);
        hub.heartbeat(DEVICE, 1, anchor, 0, r, s); // low-s form passes
    }

    /// Precompile "present but returns empty" (what 0x0100 does for an invalid signature, and what a chain
    /// without the precompile looks like): it must never be read as success.
    function test_FailWhen_PrecompileReturnsEmpty() public {
        vm.etch(P256_PRECOMPILE, hex"00"); // STOP: call succeeds with empty returndata
        (uint256 anchor, bytes32 r, bytes32 s) = _signHeartbeat(1, 0);

        bytes32 badR = bytes32(uint256(r) ^ 1);
        vm.expectRevert(HeartbeatHub.BadSignature.selector);
        hub.heartbeat(DEVICE, 1, anchor, 0, badR, s);

        // OZ treats empty as "precompile absent" and re-checks in Solidity, so a real signature still passes
        hub.heartbeat(DEVICE, 1, anchor, 0, r, s);
    }

    function test_FailWhen_PrecompileReturnsZeroWord() public {
        // returns 32 zero bytes: mstore(0,0) return(0,32)
        vm.etch(P256_PRECOMPILE, hex"600060005260206000f3");
        (uint256 anchor, bytes32 r, bytes32 s) = _signHeartbeat(1, 0);
        vm.expectRevert(HeartbeatHub.BadSignature.selector);
        hub.heartbeat(DEVICE, 1, anchor, 0, bytes32(uint256(r) ^ 1), s);
        hub.heartbeat(DEVICE, 1, anchor, 0, r, s);
    }

    function test_RevertWhen_SigFromOtherDomain() public {
        (uint256 anchor, bytes32 anchorHash) = _anchor();
        bytes32 hb = hub.HB_TYPEHASH();

        // wrong chain id
        (bytes32 r, bytes32 s) = _signPayload(pk, _payload(hb, block.chainid + 1, address(hub), DEVICE, 0, 1, anchorHash, 0));
        vm.expectRevert(HeartbeatHub.BadSignature.selector);
        hub.heartbeat(DEVICE, 1, anchor, 0, r, s);

        // another hub
        HeartbeatHub otherHub = new HeartbeatHub(registry);
        (r, s) = _signPayload(pk, _payload(hb, block.chainid, address(otherHub), DEVICE, 0, 1, anchorHash, 0));
        vm.expectRevert(HeartbeatHub.BadSignature.selector);
        hub.heartbeat(DEVICE, 1, anchor, 0, r, s);
        otherHub.heartbeat(DEVICE, 1, anchor, 0, r, s); // valid on the hub it was signed for

        // heartbeat signature replayed as a lock receipt
        (r, s) = _signPayload(pk, _payload(hb, block.chainid, address(hub), DEVICE, 0, 1, anchorHash, 3));
        vm.expectRevert(HeartbeatHub.BadSignature.selector);
        hub.lockReceipt(DEVICE, 1, anchor, 3, r, s);

        // signed for a different loan id than the device is bound to
        (r, s) = _signPayload(pk, _payload(hb, block.chainid, address(hub), DEVICE, 42, 1, anchorHash, 0));
        vm.expectRevert(HeartbeatHub.BadSignature.selector);
        hub.heartbeat(DEVICE, 1, anchor, 0, r, s);
    }

    function test_RevertWhen_DeviceRevokedOrUnknown() public {
        (uint256 anchor, bytes32 r, bytes32 s) = _signHeartbeat(1, 0);
        vm.prank(enroller);
        registry.revoke(DEVICE);
        vm.expectRevert(abi.encodeWithSelector(HeartbeatHub.DeviceNotActive.selector, DEVICE));
        hub.heartbeat(DEVICE, 1, anchor, 0, r, s);
        vm.expectRevert(abi.encodeWithSelector(HeartbeatHub.DeviceNotActive.selector, bytes32(uint256(5))));
        hub.heartbeat(bytes32(uint256(5)), 1, anchor, 0, r, s);
    }

    function test_RevertWhen_OldKeyAfterRotation() public {
        (uint256 anchor, bytes32 r, bytes32 s) = _signHeartbeat(1, 0);
        (bytes32 x2, bytes32 y2) = _pub(0xB0B);
        vm.prank(enroller);
        registry.rotateKey(DEVICE, x2, y2, keccak256("attestation-2"));
        vm.expectRevert(HeartbeatHub.BadSignature.selector);
        hub.heartbeat(DEVICE, 1, anchor, 0, r, s);
    }

    /// The Python reference signer and the Solidity verifier agree, byte for byte.
    function test_PythonVectorVerifies() public {
        vm.chainId(43113);
        bytes memory payload = _payload(
            hub.HB_TYPEHASH(),
            43113,
            address(0xb0),
            bytes32(0xdddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd),
            1,
            1,
            bytes32(0xabababababababababababababababababababababababababababababababab),
            0
        );
        assertEq(sha256(payload), PY_DIGEST);
        assertTrue(P256.verify(PY_DIGEST, PY_R, PY_S, PY_X, PY_Y));
        assertFalse(P256.verify(PY_DIGEST ^ bytes32(uint256(1) << 248), PY_R, PY_S, PY_X, PY_Y));
    }

    /// Documents the local toolchain: forge 1.7.1 with evm_version = cancun (project default) has no 0x0100
    /// precompile, so local tests verify through OpenZeppelin's Solidity fallback; Fuji and the L1 use the
    /// real precompile. Running `forge test --evm-version osaka` enables 0x0100 (EIP-7951) locally: all
    /// signature tests then pass through the native path, while this test and the two vm.etch tests fail
    /// by design (osaka forbids etching a precompile address).
    function test_LocalEvmHasNoP256Precompile() public view {
        (bool ok, bytes memory ret) =
            P256_PRECOMPILE.staticcall(abi.encode(PY_DIGEST, PY_R, PY_S, PY_X, PY_Y));
        assertTrue(ok);
        assertEq(ret.length, 0);
    }
}
