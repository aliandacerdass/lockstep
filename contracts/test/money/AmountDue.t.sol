// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {MoneyBase} from "./MoneyBase.sol";

contract AmountDueTest is MoneyBase {
    function test_amountDue_zeroWhenCurrent() public {
        _fund();
        uint256 id = _originate(keccak256("dev-due-1"));
        assertEq(pool.amountDue(id), 0);
    }

    function test_amountDue_payingItMakesLoanCurrent() public {
        _fund();
        uint256 id = _originate(keccak256("dev-due-2"));
        vm.warp(block.timestamp + uint256(PERIOD) * 3 + 1); // several instalments overdue
        uint256 due = pool.amountDue(id);
        assertGt(due, 0);
        _repay(borrower, id, due);
        assertGe(pool.paidUntil(id), block.timestamp, "still overdue after paying amountDue");
        assertEq(pool.amountDue(id), 0);
    }

    function test_amountDue_neverExceedsPayoff() public {
        _fund();
        uint256 id = _originate(keccak256("dev-due-3"));
        vm.warp(block.timestamp + uint256(PERIOD) * (N + 5));
        assertLe(pool.amountDue(id), pool.payoffAmount(id));
    }
}
