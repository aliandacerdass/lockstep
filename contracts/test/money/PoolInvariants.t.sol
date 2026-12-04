// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";

import {MoneyBase} from "./MoneyBase.sol";
import {MockUSDC} from "../../src/mocks/MockUSDC.sol";
import {LockstepPool} from "../../src/money/LockstepPool.sol";
import {TrancheVault} from "../../src/money/TrancheVault.sol";

contract PoolHandler is Test {
    LockstepPool internal pool;
    MockUSDC internal usdc;
    TrancheVault internal senior;
    TrancheVault internal junior;
    address internal alice;
    address internal bob;
    address internal originator;
    address internal servicer;
    LockstepPool.OriginateParams internal base;
    uint256 internal devices;

    constructor(
        LockstepPool pool_,
        MockUSDC usdc_,
        TrancheVault senior_,
        TrancheVault junior_,
        address[4] memory actors,
        LockstepPool.OriginateParams memory base_
    ) {
        pool = pool_;
        usdc = usdc_;
        senior = senior_;
        junior = junior_;
        (alice, bob, originator, servicer) = (actors[0], actors[1], actors[2], actors[3]);
        base = base_;
    }

    function deposit(bool isSenior, uint256 amount) external {
        TrancheVault v = isSenior ? senior : junior;
        address who = isSenior ? alice : bob;
        amount = bound(amount, 1, 100_000e6);
        if (amount > v.maxDeposit(who)) return;
        usdc.mint(who, amount);
        vm.startPrank(who);
        usdc.approve(address(v), amount);
        v.deposit(amount, who);
        vm.stopPrank();
    }

    function withdraw(bool isSenior, uint256 amount) external {
        TrancheVault v = isSenior ? senior : junior;
        address who = isSenior ? alice : bob;
        uint256 max = v.maxWithdraw(who);
        if (max == 0) return;
        amount = bound(amount, 1, max);
        vm.prank(who);
        v.withdraw(amount, who, who);
    }

    function originate(uint256 price) external {
        LockstepPool.OriginateParams memory p = base;
        p.deviceId = keccak256(abi.encode(++devices));
        p.price = bound(price, 1e6, 200e6);
        vm.prank(originator);
        try pool.originate(p) {} catch {}
    }

    function repay(uint256 idx, uint256 amount) external {
        uint256[] memory active = pool.activeLoans();
        if (active.length == 0) return;
        uint256 id = active[idx % active.length];
        amount = bound(amount, 1, pool.payoffAmount(id));
        usdc.mint(address(this), amount);
        usdc.approve(address(pool), amount);
        pool.repay(id, amount);
    }

    function writeOff(uint256 idx) external {
        uint256[] memory active = pool.activeLoans();
        if (active.length == 0) return;
        uint256 id = active[idx % active.length];
        uint256 due = uint256(pool.paidUntil(id)) + 91 days;
        if (block.timestamp < due) vm.warp(due);
        vm.startPrank(servicer);
        if (uint8(pool.getLoan(id).status) == uint8(LockstepPool.Status.Active)) pool.markDefault(id);
        pool.writeOff(id);
        vm.stopPrank();
    }

    function recover(uint256 id, uint256 amount) external {
        id = bound(id, 1, pool.nextLoanId());
        if (uint8(pool.getLoan(id).status) != uint8(LockstepPool.Status.WrittenOff)) return;
        amount = bound(amount, 1, 1_000e6);
        usdc.mint(address(this), amount);
        usdc.approve(address(pool), amount);
        pool.recover(id, amount);
    }

    function warp(uint256 dt) external {
        vm.warp(block.timestamp + bound(dt, 1, 60 days));
    }

    function collectFees() external {
        if (pool.feesOwed() == 0 || pool.cash() == 0) return;
        pool.collectFees();
    }

    function donate(uint256 amount) external {
        usdc.mint(address(pool), bound(amount, 1, 10_000e6));
    }
}

contract PoolInvariantsTest is MoneyBase {
    PoolHandler internal handler;

    function setUp() public override {
        super.setUp();
        _fund();
        handler = new PoolHandler(pool, usdc, senior, junior, [alice, bob, originator, servicer], _params(bytes32(0)));
        targetContract(address(handler));
    }

    function invariant_valuesSumToPool() public view {
        _assertValuesSum();
        assertLe(pool.seniorValue(), pool.seniorClaim());
    }

    function invariant_balanceCoversCash() public view {
        assertGe(usdc.balanceOf(address(pool)), pool.cash());
    }
}
