// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {P256} from "@openzeppelin/contracts/utils/cryptography/P256.sol";

/// Toolchain smoke test: OpenZeppelin P256 compiles and rejects an invalid signature.
contract SetupTest is Test {
    function test_P256RejectsGarbage() public view {
        assertFalse(P256.verify(bytes32(uint256(1)), bytes32(uint256(2)), bytes32(uint256(3)), bytes32(uint256(4)), bytes32(uint256(5))));
    }
}
