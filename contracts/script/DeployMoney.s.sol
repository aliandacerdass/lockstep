// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Script, console2} from "forge-std/Script.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

import {InvestorRegistry} from "../src/money/InvestorRegistry.sol";
import {OriginatorRegistry} from "../src/money/OriginatorRegistry.sol";
import {LockstepPool} from "../src/money/LockstepPool.sol";
import {SeniorVault} from "../src/money/SeniorVault.sol";
import {JuniorVault} from "../src/money/JuniorVault.sol";
import {LocalNotifier} from "../src/money/LocalNotifier.sol";
import {TeleporterNotifier} from "../src/money/TeleporterNotifier.sol";

/// @notice Deploys the money-chain contracts to Fuji C-Chain. Defaults to the organizers' Fuji test USDC
///         (claimable from the hackathon faucet 0x68Eb26CF201262cAd4cdE1749783027CD0b8b539); override with USDC.
///         Demo wiring: the deployer is admin, KYC admin, originator, servicer, enforcer, distributor,
///         treasury and recovery address. Seeds both vaults if the deployer holds ≥ 2 USDC.
///
///         The pool only knows `ILockstepNotifier`; which notifier it gets is a deploy-time choice:
///         - device contracts on this chain: LocalNotifier → LOCK_REGISTRY (set it later with
///           LocalNotifier.setTarget if unknown), then LockRegistry.setLocalNotifier(notifier, true);
///         - device contracts on the L1: set DEVICE_CHAIN_BLOCKCHAIN_ID (32-byte hex Avalanche
///           blockchain ID of the L1) and LOCK_REGISTRY (its address on the L1). A TeleporterNotifier
///           is deployed; then, on the L1, LockRegistry.setRemote(<this chain's blockchain ID>, notifier).
/// Usage (lead engineer): forge script script/DeployMoney.s.sol --rpc-url fuji --broadcast
contract DeployMoney is Script {
    address internal constant DEFAULT_USDC = 0x4B0a3494DfE605bEDD545c5c16e6282Ad79e562a;
    address internal constant DEFAULT_TELEPORTER = 0x253b2784c75e510dD0fF1da844684a1aC0aa5fcf;
    uint8 internal constant DEMO_PROFILE = 0; // first profile created in LockRegistry
    bytes32 internal constant DEMO_MODEL = keccak256("DEMO-PHONE");

    function run() external {
        uint256 pk = vm.envUint("PRIVATE_KEY");
        address deployer = vm.addr(pk);
        address lockRegistry = vm.envOr("LOCK_REGISTRY", address(0));
        address USDC = vm.envOr("USDC", DEFAULT_USDC);
        bytes32 deviceChain = vm.envOr("DEVICE_CHAIN_BLOCKCHAIN_ID", bytes32(0));
        address teleporter = vm.envOr("TELEPORTER", DEFAULT_TELEPORTER);
        uint256 icmGasLimit = vm.envOr("ICM_GAS_LIMIT", uint256(300_000));

        vm.startBroadcast(pk);

        InvestorRegistry investors = new InvestorRegistry(deployer);
        OriginatorRegistry originators = new OriginatorRegistry(deployer, 1_000); // 10% first loss
        LockstepPool pool = new LockstepPool(
            LockstepPool.Config({
                asset: USDC,
                originatorRegistry: address(originators),
                admin: deployer,
                treasury: deployer,
                recovery: deployer,
                seniorAprBps: 1_200, // 12% target (assumption)
                maxAprBps: 6_000, // rate cap
                originationFeeBps: 50, // 0.5%
                lgdBps: 7_000 // 70% loss given default (stress parameter)
            })
        );
        SeniorVault senior = new SeniorVault(IERC20(USDC), pool, investors);
        JuniorVault junior = new JuniorVault(IERC20(USDC), pool, investors);
        address notifier = deviceChain == bytes32(0)
            ? address(new LocalNotifier(deployer, address(pool), lockRegistry))
            : address(new TeleporterNotifier(deployer, teleporter, address(pool), deviceChain, lockRegistry, icmGasLimit));

        pool.setVaults(address(senior), address(junior));
        pool.setNotifier(notifier);
        pool.grantRole(pool.ORIGINATOR_ROLE(), deployer);
        pool.grantRole(pool.SERVICER_ROLE(), deployer);
        pool.loanNFT().grantRole(pool.loanNFT().ENFORCER_ROLE(), deployer);

        investors.grantRole(investors.KYC_ADMIN_ROLE(), deployer);
        investors.setInvestor(deployer, 2, uint64(block.timestamp + 365 days));

        originators.setOriginator(deployer, 100_000e6);
        originators.setDistributor(deployer, true);
        originators.setModelCap(DEMO_MODEL, 200e6);
        originators.setProfile(DEMO_PROFILE, true);
        originators.setProfile(1, true); // KE-PAYGO
        originators.setProfile(2, true); // IN-RBI

        bool seeded = IERC20(USDC).balanceOf(deployer) >= 2e6;
        if (seeded) {
            IERC20(USDC).approve(address(junior), 1e6);
            junior.seed();
            IERC20(USDC).approve(address(senior), 1e6);
            senior.seed();
        }

        vm.stopBroadcast();

        console2.log("USDC               ", USDC);
        console2.log("InvestorRegistry   ", address(investors));
        console2.log("OriginatorRegistry ", address(originators));
        console2.log("LockstepPool       ", address(pool));
        console2.log("LoanNFT            ", address(pool.loanNFT()));
        console2.log("SeniorVault        ", address(senior));
        console2.log("JuniorVault        ", address(junior));
        console2.log(deviceChain == bytes32(0) ? "LocalNotifier      " : "TeleporterNotifier ", notifier);
        console2.log("Notifier target (LockRegistry)", lockRegistry);
        console2.log("Vaults seeded      ", seeded);
    }
}
