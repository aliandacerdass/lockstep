// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";

import {MockUSDC} from "../../src/mocks/MockUSDC.sol";
import {InvestorRegistry} from "../../src/money/InvestorRegistry.sol";
import {OriginatorRegistry} from "../../src/money/OriginatorRegistry.sol";
import {LockstepPool} from "../../src/money/LockstepPool.sol";
import {SeniorVault} from "../../src/money/SeniorVault.sol";
import {JuniorVault} from "../../src/money/JuniorVault.sol";
import {LoanNFT} from "../../src/money/LoanNFT.sol";
import {ILockstepNotifier} from "../../src/interfaces/ILockstepNotifier.sol";
import {LockstepMessages} from "../../src/libraries/LockstepMessages.sol";

/// @notice Records every message the pool sends.
contract MockNotifier is ILockstepNotifier {
    bytes[] public messages;

    function notify(bytes calldata message) external {
        messages.push(message);
    }

    function count() external view returns (uint256) {
        return messages.length;
    }

    function decoded(uint256 i) external view returns (LockstepMessages.Message memory) {
        return LockstepMessages.decode(messages[i]);
    }

    function last() external view returns (LockstepMessages.Message memory) {
        return LockstepMessages.decode(messages[messages.length - 1]);
    }
}

contract RevertingNotifier is ILockstepNotifier {
    function notify(bytes calldata) external pure {
        revert("down");
    }
}

abstract contract MoneyBase is Test {
    uint16 internal constant SENIOR_APR = 1_200; // 12%
    uint16 internal constant MAX_APR = 6_000; // 60%
    uint16 internal constant ORIG_FEE = 50; // 0.5%
    uint16 internal constant LGD = 7_000; // 70%
    uint8 internal constant DEMO = 0;
    bytes32 internal constant MODEL = keccak256("TECNO-SPARK-20");
    uint256 internal constant PRICE = 150e6;
    uint64 internal constant PERIOD = 30 days;
    uint32 internal constant N = 12;
    uint16 internal constant APR = 3_000;

    address internal admin = makeAddr("admin");
    address internal treasury = makeAddr("treasury");
    address internal recovery = makeAddr("recovery");
    address internal originator = makeAddr("originator");
    address internal servicer = makeAddr("servicer");
    address internal distributor = makeAddr("distributor");
    address internal borrower = makeAddr("borrower");
    address internal enforcer = makeAddr("enforcer");
    address internal alice = makeAddr("alice"); // tier 1, senior
    address internal bob = makeAddr("bob"); // tier 2, junior
    address internal carol = makeAddr("carol"); // no KYC

    MockUSDC internal usdc;
    InvestorRegistry internal investors;
    OriginatorRegistry internal origReg;
    LockstepPool internal pool;
    SeniorVault internal senior;
    JuniorVault internal junior;
    LoanNFT internal nft;
    MockNotifier internal notifier;

    function setUp() public virtual {
        vm.warp(1_780_000_000);
        usdc = new MockUSDC();
        investors = new InvestorRegistry(admin);
        origReg = new OriginatorRegistry(admin, 1_000);
        pool = new LockstepPool(
            LockstepPool.Config({
                asset: address(usdc),
                originatorRegistry: address(origReg),
                admin: admin,
                treasury: treasury,
                recovery: recovery,
                seniorAprBps: SENIOR_APR,
                maxAprBps: MAX_APR,
                originationFeeBps: ORIG_FEE,
                lgdBps: LGD
            })
        );
        nft = pool.loanNFT();
        senior = new SeniorVault(usdc, pool, investors);
        junior = new JuniorVault(usdc, pool, investors);
        notifier = new MockNotifier();

        vm.startPrank(admin);
        pool.setVaults(address(senior), address(junior));
        pool.setNotifier(address(notifier));
        pool.grantRole(pool.ORIGINATOR_ROLE(), originator);
        pool.grantRole(pool.SERVICER_ROLE(), servicer);
        nft.grantRole(nft.ENFORCER_ROLE(), enforcer);
        investors.grantRole(investors.KYC_ADMIN_ROLE(), admin);
        uint64 exp = uint64(block.timestamp + 730 days);
        investors.setInvestor(alice, 1, exp);
        investors.setInvestor(bob, 2, exp);
        investors.setInvestor(originator, 2, exp);
        origReg.setOriginator(originator, 1_000_000e6);
        origReg.setDistributor(distributor, true);
        origReg.setModelCap(MODEL, 200e6);
        origReg.setProfile(DEMO, true);
        vm.stopPrank();

        _seed();
    }

    function _seed() internal {
        usdc.mint(admin, 2e6);
        vm.startPrank(admin);
        usdc.approve(address(junior), 1e6);
        junior.seed();
        usdc.approve(address(senior), 1e6);
        senior.seed();
        vm.stopPrank();
    }

    function _deposit(address vault, address who, uint256 amount) internal returns (uint256 shares) {
        usdc.mint(who, amount);
        vm.startPrank(who);
        usdc.approve(vault, amount);
        shares = JuniorVault(vault).deposit(amount, who);
        vm.stopPrank();
    }

    /// Junior 50k (originator 30k, bob 20k), senior 150k (alice).
    function _fund() internal {
        _deposit(address(junior), originator, 30_000e6);
        _deposit(address(junior), bob, 20_000e6);
        _deposit(address(senior), alice, 150_000e6);
    }

    function _params(bytes32 deviceId) internal view returns (LockstepPool.OriginateParams memory) {
        return LockstepPool.OriginateParams({
            borrower: borrower,
            distributor: distributor,
            deviceId: deviceId,
            modelId: MODEL,
            price: PRICE,
            aprBps: APR,
            period: PERIOD,
            instalments: N,
            profile: DEMO
        });
    }

    function _originate(bytes32 deviceId) internal returns (uint256) {
        vm.prank(originator);
        return pool.originate(_params(deviceId));
    }

    function _originate(LockstepPool.OriginateParams memory p) internal returns (uint256) {
        vm.prank(originator);
        return pool.originate(p);
    }

    function _repay(address payer, uint256 loanId, uint256 amount) internal {
        usdc.mint(payer, amount);
        vm.startPrank(payer);
        usdc.approve(address(pool), amount);
        pool.repay(loanId, amount);
        vm.stopPrank();
    }

    function _defaultAndWriteOff(uint256 loanId) internal {
        vm.warp(pool.paidUntil(loanId) + 91 days);
        vm.startPrank(servicer);
        pool.markDefault(loanId);
        pool.writeOff(loanId);
        vm.stopPrank();
    }

    function _assertValuesSum() internal view {
        assertEq(pool.seniorValue() + pool.juniorValue(), pool.poolValue(), "values != pool");
    }
}
