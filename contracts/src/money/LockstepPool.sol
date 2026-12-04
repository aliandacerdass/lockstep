// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {AccessControlDefaultAdminRules} from
    "@openzeppelin/contracts/access/extensions/AccessControlDefaultAdminRules.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuardTransient} from "@openzeppelin/contracts/utils/ReentrancyGuardTransient.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {IERC4626} from "@openzeppelin/contracts/interfaces/IERC4626.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {SafeCast} from "@openzeppelin/contracts/utils/math/SafeCast.sol";

import {ILockstepPoolView} from "../interfaces/ILockstepPoolView.sol";
import {ILockstepNotifier} from "../interfaces/ILockstepNotifier.sol";
import {LockstepMessages} from "../libraries/LockstepMessages.sol";
import {OriginatorRegistry} from "./OriginatorRegistry.sol";
import {LoanNFT} from "./LoanNFT.sol";

/// @title LockstepPool
/// @notice Loan book and cash of the LOCKSTEP senior/junior pool.
///         poolValue = cash (internal counter) + NAV - protocol fees owed
///         NAV       = Σ Bᵢ·(1 − pᵢ), Bᵢ = principal + accrued unpaid interest, pᵢ by delinquency bucket
///         senior    = min(seniorClaim(t), poolValue); junior = poolValue − senior (losses hit junior first)
/// @dev No admin path moves funds. Pause stops only new originations.
contract LockstepPool is ILockstepPoolView, AccessControlDefaultAdminRules, Pausable, ReentrancyGuardTransient {
    using SafeERC20 for IERC20;
    using SafeCast for uint256;

    bytes32 public constant ORIGINATOR_ROLE = keccak256("ORIGINATOR_ROLE");
    bytes32 public constant SERVICER_ROLE = keccak256("SERVICER_ROLE");

    uint256 internal constant BPS = 10_000;
    uint256 internal constant YEAR = 365 days;
    /// @notice Gas bound for the NAV loop.
    uint256 public constant MAX_ACTIVE_LOANS = 100;
    uint256 public constant MAX_ORIGINATION_FEE_BPS = 50;
    /// @notice Protocol fee as a share of senior interest.
    uint256 public constant PROTOCOL_FEE_BPS = 1_000;
    /// @notice Subordination floor: junior value must stay ≥ 20% of pool value.
    uint256 public constant MIN_JUNIOR_BPS = 2_000;
    uint256 public constant DEFAULT_AFTER = 90 days;
    uint8 public constant MAX_DISPUTES = 2;
    uint64 public constant DISPUTE_PERIOD = 7 days;
    /// @notice A dispute freezes the lock for at least this long: not even a SERVICER can clear it earlier.
    uint64 public constant DISPUTE_MIN_FREEZE = 1 days;
    /// @notice Longest loan term (period × instalments).
    uint256 public constant MAX_TERM = 5 * 365 days;

    enum Status {
        None,
        Active,
        Defaulted,
        Closed,
        WrittenOff
    }

    struct Loan {
        address borrower;
        uint64 start;
        uint8 profile;
        Status status;
        uint8 disputes;
        address originator;
        uint64 period;
        uint32 instalments;
        uint64 paidUntil;
        uint64 disputeUntil; // 0 = no open dispute
        uint64 seq;
        uint64 lastPaidAt; // time of the last payment (origination time before the first one)
        uint128 principal; // outstanding
        uint128 totalInterest;
        uint128 interestPaid;
        uint128 instalment;
        uint128 paidTotal;
        bytes32 deviceId;
    }

    struct Config {
        address asset;
        address originatorRegistry;
        address admin;
        address treasury;
        address recovery;
        uint16 seniorAprBps;
        uint16 maxAprBps;
        uint16 originationFeeBps;
        uint16 lgdBps;
    }

    struct OriginateParams {
        address borrower;
        address distributor;
        bytes32 deviceId;
        bytes32 modelId;
        uint256 price; // paid to the distributor
        uint16 aprBps;
        uint64 period; // seconds per instalment
        uint32 instalments;
        uint8 profile; // lock profile id on the device chain, immutable per loan
    }

    IERC20 public immutable asset;
    OriginatorRegistry public immutable originators;
    LoanNFT public immutable loanNFT;
    address public immutable treasury;
    uint256 public immutable seniorAprBps;
    uint256 public immutable maxAprBps;
    uint256 public immutable originationFeeBps;
    uint256 public immutable lgdBps;

    address public seniorVault;
    address public juniorVault;
    ILockstepNotifier public notifier;

    /// @notice USDC the pool holds for investors (never read from balanceOf).
    uint256 public cash;
    uint256 internal _seniorClaim;
    uint256 internal _feesOwed;
    uint64 public lastAccrual;
    uint256 public nextLoanId = 1;

    mapping(uint256 => Loan) internal _loans;
    uint256[] internal _active;
    mapping(uint256 => uint256) internal _activeIndex; // index + 1
    /// @notice Loan currently backed by a device (0 = none). Cleared only when the loan closes.
    mapping(bytes32 => uint256) public loanOfDevice;
    /// @notice Outstanding principal per originator.
    mapping(address => uint256) public outstanding;

    event VaultsSet(address seniorVault, address juniorVault);
    event NotifierSet(address notifier);
    event TrancheDeposit(bool indexed senior, uint256 assets);
    event TrancheWithdraw(bool indexed senior, address indexed receiver, uint256 assets);
    event LoanOriginated(
        uint256 indexed loanId,
        address indexed originator,
        address indexed distributor,
        bytes32 deviceId,
        uint256 price,
        uint256 principal,
        uint256 totalInterest,
        uint8 profile
    );
    event InstallmentPaid(
        uint256 indexed loanId, address indexed payer, uint256 interest, uint256 principal, uint64 paidUntil
    );
    event LoanClosed(uint256 indexed loanId);
    event LoanDefaulted(uint256 indexed loanId);
    event LoanWrittenOff(uint256 indexed loanId, uint256 principal);
    event Recovered(uint256 indexed loanId, address indexed payer, uint256 amount);
    event DisputeOpened(uint256 indexed loanId, uint64 until);
    event DisputeResolved(uint256 indexed loanId);
    event FeesCollected(uint256 amount);
    event NotifyFailed(uint256 indexed loanId, uint64 seq);
    event Resynced(uint256 indexed loanId, uint64 seq);

    error OnlyVault();
    error VaultsAlreadySet();
    error InvalidConfig();
    error InsufficientCash();
    error SubordinationBreached();
    error NotifierUnset();
    error NotDistributor(address distributor);
    error InvalidBorrower();
    error UnknownProfile(uint8 profile);
    error PriceAboveCap(uint256 price, uint256 cap);
    error InvalidSchedule();
    error RateCapExceeded(uint256 aprBps, uint256 maxAprBps);
    error CostCapExceeded(uint256 totalInterest, uint256 principal);
    error DeviceAlreadyFinanced(bytes32 deviceId, uint256 loanId);
    error TooManyLoans();
    error OriginatorLimitExceeded();
    error FirstLossTooLow();
    error BadStatus(uint256 loanId, Status status);
    error ZeroAmount();
    error NotLateEnough();
    error NotBorrower();
    error DisputeOpen();
    error NoOpenDispute();
    error DisputeLimitReached();
    error DisputeNotExpired();
    error SeniorImpaired();

    modifier onlyVault(bool senior) {
        if (msg.sender != (senior ? seniorVault : juniorVault)) revert OnlyVault();
        _;
    }

    constructor(Config memory c) AccessControlDefaultAdminRules(1 days, c.admin) {
        if (
            c.asset == address(0) || c.treasury == address(0) || c.recovery == address(0)
                || c.originationFeeBps > MAX_ORIGINATION_FEE_BPS || c.lgdBps > BPS || c.maxAprBps > BPS
        ) revert InvalidConfig();
        asset = IERC20(c.asset);
        originators = OriginatorRegistry(c.originatorRegistry);
        treasury = c.treasury;
        seniorAprBps = c.seniorAprBps;
        maxAprBps = c.maxAprBps;
        originationFeeBps = c.originationFeeBps;
        lgdBps = c.lgdBps;
        lastAccrual = uint64(block.timestamp);
        loanNFT = new LoanNFT(address(this), c.recovery, c.admin);
    }

    // ------------------------------------------------------------------ admin (no fund paths)

    /// @notice One-time wiring of the two tranche vaults.
    function setVaults(address senior, address junior) external onlyRole(DEFAULT_ADMIN_ROLE) {
        if (seniorVault != address(0)) revert VaultsAlreadySet();
        if (senior == address(0) || junior == address(0)) revert InvalidConfig();
        seniorVault = senior;
        juniorVault = junior;
        emit VaultsSet(senior, junior);
    }

    /// @notice Set the notifier adapter (LocalNotifier or TeleporterNotifier).
    /// @dev The device chain only trusts the notifier it was configured with, so a new notifier
    ///      cannot forge messages; a failing notifier can never block repay.
    function setNotifier(address notifier_) external onlyRole(DEFAULT_ADMIN_ROLE) {
        notifier = ILockstepNotifier(notifier_);
        emit NotifierSet(notifier_);
    }

    /// @notice Stop new originations. Repay, withdraw and unlock are never paused.
    function pause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _pause();
    }

    /// @notice Resume originations.
    function unpause() external onlyRole(DEFAULT_ADMIN_ROLE) {
        _unpause();
    }

    // ------------------------------------------------------------------ vault hooks

    /// @notice Called by a vault after it moved `assets` USDC from the depositor into the pool.
    /// @dev Senior deposits must keep junior ≥ 20% of pool value afterwards.
    function onDeposit(bool senior, uint256 assets) external nonReentrant onlyVault(senior) {
        _accrue();
        cash += assets;
        if (senior) {
            _seniorClaim += assets;
            _requireSubordination();
        }
        emit TrancheDeposit(senior, assets);
    }

    /// @notice Called by a vault after burning shares; pays `assets` from pool cash to `receiver`.
    /// @dev Junior withdrawals must keep junior ≥ 20% of pool value afterwards.
    function onWithdraw(bool senior, address receiver, uint256 assets) external nonReentrant onlyVault(senior) {
        _accrue();
        if (assets > cash) revert InsufficientCash();
        if (senior) {
            uint256 claim = _seniorClaim;
            uint256 value = seniorValue();
            // At zero senior value nothing can be withdrawn (assets == 0), so the claim is untouched.
            uint256 cut = value == 0 ? 0 : Math.mulDiv(assets, claim, value, Math.Rounding.Ceil);
            _seniorClaim = claim - Math.min(cut, claim);
        }
        cash -= assets;
        if (!senior) _requireSubordination();
        asset.safeTransfer(receiver, assets);
        emit TrancheWithdraw(senior, receiver, assets);
    }

    // ------------------------------------------------------------------ loans

    /// @notice Originate a loan: principal goes to an allowlisted distributor, a LoanNFT is minted
    ///         to the pool and the device chain is notified (a failed notification reverts).
    /// @dev Cost caps: aprBps ≤ maxAprBps, total interest ≤ principal, origination fee fixed at deploy.
    ///      The fee is financed (added to principal) and paid to the treasury.
    function originate(OriginateParams calldata p)
        external
        nonReentrant
        whenNotPaused
        onlyRole(ORIGINATOR_ROLE)
        returns (uint256 loanId)
    {
        if (address(notifier) == address(0)) revert NotifierUnset();
        (uint256 principal, uint256 interest) = _checkOrigination(p);

        loanId = nextLoanId++;
        Loan storage l = _loans[loanId];
        l.borrower = p.borrower;
        l.start = uint64(block.timestamp);
        l.profile = p.profile;
        l.status = Status.Active;
        l.originator = msg.sender;
        l.period = p.period;
        l.instalments = p.instalments;
        l.paidUntil = uint64(block.timestamp) + p.period;
        l.seq = 1;
        l.lastPaidAt = uint64(block.timestamp);
        l.principal = principal.toUint128();
        l.totalInterest = interest.toUint128();
        l.instalment = Math.ceilDiv(principal + interest, p.instalments).toUint128();
        l.deviceId = p.deviceId;

        outstanding[msg.sender] += principal;
        cash -= principal;
        loanOfDevice[p.deviceId] = loanId;
        _active.push(loanId);
        _activeIndex[loanId] = _active.length;

        loanNFT.mint(loanId, keccak256(abi.encode(p.deviceId)));
        asset.safeTransfer(p.distributor, p.price);
        if (principal > p.price) asset.safeTransfer(treasury, principal - p.price);
        notifier.notify(_message(l, loanId, LockstepMessages.KIND_ORIGINATED));

        emit LoanOriginated(loanId, msg.sender, p.distributor, p.deviceId, p.price, principal, interest, p.profile);
    }

    /// @notice Repay a loan (anyone may pay). Interest first, then principal; early payoff allowed.
    ///         `paidUntil` advances by whole instalments paid; the loan closes (terminal) when the
    ///         principal reaches zero. Pulls at most what is owed. Never paused.
    /// @dev A written-off loan stays repayable, so the borrower can always pay and get the lock
    ///      lifted (a lock is fully reversible). It has already left NAV and the originator's
    ///      outstanding balance, so the payment only adds cash, like a recovery.
    function repay(uint256 loanId, uint256 amount) external nonReentrant {
        Loan storage l = _loans[loanId];
        Status st = l.status;
        if (!_isLive(st)) revert BadStatus(loanId, st);
        bool inBook = st != Status.WrittenOff;

        uint256 owedInterest = _accruedInterest(l) - l.interestPaid;
        uint256 pay = Math.min(amount, owedInterest + l.principal);
        if (pay == 0) revert ZeroAmount();
        uint256 toInterest = Math.min(pay, owedInterest);
        uint256 toPrincipal = pay - toInterest;

        l.interestPaid += toInterest.toUint128();
        l.principal -= toPrincipal.toUint128();
        l.paidTotal += pay.toUint128();
        if (inBook) outstanding[l.originator] -= toPrincipal;
        cash += pay;
        uint256 whole = Math.min(l.paidTotal / l.instalment, l.instalments);
        l.paidUntil = (l.start + uint256(l.period) * (whole + 1)).toUint64();
        l.lastPaidAt = uint64(block.timestamp);
        bool closed = l.principal == 0;
        if (closed) {
            l.status = Status.Closed;
            if (inBook) _removeActive(loanId);
            delete loanOfDevice[l.deviceId];
        } else if (st == Status.Defaulted && block.timestamp <= l.paidUntil) {
            // Cured: current again, so it is valued by its delinquency bucket, not as a default.
            l.status = Status.Active;
        }
        l.seq++;

        asset.safeTransferFrom(msg.sender, address(this), pay);
        _notifySoft(l, loanId, LockstepMessages.KIND_PAYMENT);

        emit InstallmentPaid(loanId, msg.sender, toInterest, toPrincipal, l.paidUntil);
        if (closed) emit LoanClosed(loanId);
    }

    /// @notice Mark a loan defaulted once it is more than 90 days past `paidUntil`.
    function markDefault(uint256 loanId) external onlyRole(SERVICER_ROLE) {
        Loan storage l = _loans[loanId];
        if (l.status != Status.Active) revert BadStatus(loanId, l.status);
        if (block.timestamp <= uint256(l.paidUntil) + DEFAULT_AFTER) revert NotLateEnough();
        l.status = Status.Defaulted;
        emit LoanDefaulted(loanId);
    }

    /// @notice Write off a defaulted loan: it leaves NAV (loss hits junior first) and the LoanNFT
    ///         moves to the recovery address.
    function writeOff(uint256 loanId) external nonReentrant onlyRole(SERVICER_ROLE) {
        Loan storage l = _loans[loanId];
        if (l.status != Status.Defaulted) revert BadStatus(loanId, l.status);
        l.status = Status.WrittenOff;
        outstanding[l.originator] -= l.principal;
        _removeActive(loanId);
        loanNFT.transferFrom(address(this), loanNFT.recovery(), loanId);
        emit LoanWrittenOff(loanId, l.principal);
    }

    /// @notice Pay recovery proceeds (e.g. device resale) for a written-off loan into pool cash.
    ///         Recoveries refill the senior claim first, then junior.
    function recover(uint256 loanId, uint256 amount) external nonReentrant {
        Loan storage l = _loans[loanId];
        if (l.status != Status.WrittenOff) revert BadStatus(loanId, l.status);
        if (amount == 0) revert ZeroAmount();
        cash += amount;
        asset.safeTransferFrom(msg.sender, address(this), amount);
        emit Recovered(loanId, msg.sender, amount);
    }

    /// @notice Borrower opens a dispute: the device chain freezes the lock (level 0) for up to
    ///         DISPUTE_PERIOD. At most MAX_DISPUTES per loan, one at a time.
    function openDispute(uint256 loanId) external {
        Loan storage l = _loans[loanId];
        if (msg.sender != l.borrower) revert NotBorrower();
        if (!_isLive(l.status)) revert BadStatus(loanId, l.status);
        if (l.disputeUntil != 0) revert DisputeOpen();
        if (l.disputes >= MAX_DISPUTES) revert DisputeLimitReached();
        l.disputes++;
        l.disputeUntil = uint64(block.timestamp) + DISPUTE_PERIOD;
        l.seq++;
        _notifySoft(l, loanId, LockstepMessages.KIND_DISPUTE);
        emit DisputeOpened(loanId, l.disputeUntil);
    }

    /// @notice Clear an open dispute: a SERVICER once DISPUTE_MIN_FREEZE has passed, anyone once
    ///         DISPUTE_PERIOD has passed. The borrower always gets the minimum freeze.
    function resolveDispute(uint256 loanId) external {
        Loan storage l = _loans[loanId];
        if (!_isLive(l.status)) revert BadStatus(loanId, l.status);
        if (l.disputeUntil == 0) revert NoOpenDispute();
        uint256 servicerFrom = uint256(l.disputeUntil) - DISPUTE_PERIOD + DISPUTE_MIN_FREEZE;
        bool expired = block.timestamp >= l.disputeUntil;
        if (!expired && !(hasRole(SERVICER_ROLE, msg.sender) && block.timestamp >= servicerFrom)) {
            revert DisputeNotExpired();
        }
        l.disputeUntil = 0;
        l.seq++;
        _notifySoft(l, loanId, LockstepMessages.KIND_DISPUTE);
        emit DisputeResolved(loanId);
    }

    /// @notice Send the loan's current state to the device chain again. Anyone may call it: it
    ///         repairs a lost or failed notification (for example the closing payment's) and can
    ///         only deliver the state this contract already holds.
    function resync(uint256 loanId) external {
        Loan storage l = _loans[loanId];
        if (l.status == Status.None) revert BadStatus(loanId, l.status);
        l.seq++;
        _notifySoft(l, loanId, LockstepMessages.KIND_PAYMENT);
        emit Resynced(loanId, l.seq);
    }

    /// @notice Pay accrued protocol fees (10% of senior interest) from cash to the treasury.
    /// @dev Fees are not paid while the senior tranche is impaired.
    function collectFees() external nonReentrant {
        _accrue();
        if (poolValue() < _seniorClaim) revert SeniorImpaired();
        uint256 amount = Math.min(_feesOwed, cash);
        if (amount == 0) revert ZeroAmount();
        _feesOwed -= amount;
        cash -= amount;
        asset.safeTransfer(treasury, amount);
        emit FeesCollected(amount);
    }

    // ------------------------------------------------------------------ views

    /// @inheritdoc ILockstepPoolView
    function paidUntil(uint256 loanId) external view returns (uint64) {
        return _loans[loanId].paidUntil;
    }

    /// @inheritdoc ILockstepPoolView
    function isClosed(uint256 loanId) external view returns (bool) {
        return _loans[loanId].status == Status.Closed;
    }

    /// @notice Full loan record.
    function getLoan(uint256 loanId) external view returns (Loan memory) {
        return _loans[loanId];
    }

    /// @notice Loans currently in NAV (active or defaulted).
    function activeLoans() external view returns (uint256[] memory) {
        return _active;
    }

    /// @notice Amount needed to close the loan now (accrued unpaid interest + principal).
    function payoffAmount(uint256 loanId) external view returns (uint256) {
        Loan storage l = _loans[loanId];
        if (!_isLive(l.status)) return 0;
        return _accruedInterest(l) - l.interestPaid + l.principal;
    }

    /// @notice Amount the borrower must pay now to be current again (`paidUntil >= block.timestamp`).
    ///         Zero when the loan is current or closed; never more than `payoffAmount`.
    function amountDue(uint256 loanId) external view returns (uint256) {
        Loan storage l = _loans[loanId];
        if (!_isLive(l.status)) return 0;
        if (block.timestamp <= l.paidUntil) return 0;
        // paidUntil = start + period * (whole + 1) >= now  <=>  whole >= ceil((now - start) / period) - 1
        uint256 needWhole = Math.min(Math.ceilDiv(block.timestamp - l.start, l.period) - 1, l.instalments);
        uint256 target = needWhole * l.instalment;
        uint256 due = target > l.paidTotal ? target - l.paidTotal : 0;
        uint256 payoff = _accruedInterest(l) - l.interestPaid + l.principal;
        return Math.min(due, payoff);
    }

    /// @notice Senior claim including interest accrued since the last checkpoint.
    function seniorClaim() public view returns (uint256) {
        return _seniorClaim + _pendingInterest();
    }

    /// @notice Protocol fees owed to the treasury, including pending accrual.
    function feesOwed() public view returns (uint256) {
        return _feesOwed + _pendingInterest() * PROTOCOL_FEE_BPS / BPS;
    }

    /// @notice Σ Bᵢ·(1 − pᵢ) over active and defaulted loans.
    function nav() public view returns (uint256 total) {
        uint256 n = _active.length;
        for (uint256 i; i < n; ++i) {
            total += _loanValue(_loans[_active[i]]);
        }
    }

    /// @notice Value shared by the tranches: cash + NAV − fees owed (floored at 0).
    function poolValue() public view returns (uint256) {
        uint256 gross = cash + nav();
        uint256 fees = feesOwed();
        return gross > fees ? gross - fees : 0;
    }

    /// @notice min(seniorClaim, poolValue).
    function seniorValue() public view returns (uint256) {
        return Math.min(seniorClaim(), poolValue());
    }

    /// @notice poolValue − seniorValue (first loss, gets rounding dust).
    function juniorValue() public view returns (uint256) {
        (uint256 total, uint256 senior) = _values();
        return total - senior;
    }

    /// @notice Largest senior deposit that keeps junior ≥ 20% of pool value.
    function maxSeniorDeposit() external view returns (uint256) {
        (uint256 total, uint256 senior) = _values();
        uint256 j5 = (total - senior) * BPS / MIN_JUNIOR_BPS;
        return j5 > total ? j5 - total : 0;
    }

    /// @notice Largest junior withdrawal that keeps junior ≥ 20% of pool value (ignores cash).
    function maxJuniorWithdraw() external view returns (uint256) {
        (uint256 total, uint256 senior) = _values();
        uint256 j5 = (total - senior) * BPS / MIN_JUNIOR_BPS;
        return j5 > total ? (j5 - total) * MIN_JUNIOR_BPS / (BPS - MIN_JUNIOR_BPS) : 0;
    }

    // ------------------------------------------------------------------ internals

    function _checkOrigination(OriginateParams calldata p) internal view returns (uint256 principal, uint256 interest) {
        OriginatorRegistry r = originators;
        if (!r.isDistributor(p.distributor)) revert NotDistributor(p.distributor);
        if (p.borrower == address(0)) revert InvalidBorrower();
        if (!r.isProfile(p.profile)) revert UnknownProfile(p.profile);
        uint256 cap = r.modelCap(p.modelId);
        if (p.price == 0 || p.price > cap) revert PriceAboveCap(p.price, cap);
        if (p.period == 0 || p.instalments == 0 || uint256(p.period) * p.instalments > MAX_TERM) {
            revert InvalidSchedule();
        }
        if (p.aprBps > maxAprBps) revert RateCapExceeded(p.aprBps, maxAprBps);
        if (loanOfDevice[p.deviceId] != 0) revert DeviceAlreadyFinanced(p.deviceId, loanOfDevice[p.deviceId]);
        if (_active.length >= MAX_ACTIVE_LOANS) revert TooManyLoans();

        principal = p.price + p.price * originationFeeBps / BPS;
        interest = principal * p.aprBps * uint256(p.period) * p.instalments / (BPS * YEAR);
        if (interest > principal) revert CostCapExceeded(interest, principal);
        if (outstanding[msg.sender] + principal > r.originatorLimit(msg.sender)) revert OriginatorLimitExceeded();
        if (principal > cash) revert InsufficientCash();

        IERC4626 jv = IERC4626(juniorVault);
        uint256 firstLoss = jv.convertToAssets(IERC20(address(jv)).balanceOf(msg.sender));
        if (firstLoss * BPS < uint256(r.minFirstLossBps()) * poolValue()) revert FirstLossTooLow();
    }

    function _message(Loan storage l, uint256 loanId, uint8 kind) internal view returns (bytes memory) {
        return LockstepMessages.encode(
            LockstepMessages.Message({
                kind: kind,
                loanId: loanId,
                deviceId: l.deviceId,
                profile: l.profile,
                paidUntil: l.paidUntil,
                paidAt: l.lastPaidAt,
                seq: l.seq,
                closed: l.status == Status.Closed,
                disputed: l.disputeUntil != 0
            })
        );
    }

    /// @dev Payment and dispute notifications never block the state change; the phone also reads
    ///      `paidUntil` here (fail-open).
    function _notifySoft(Loan storage l, uint256 loanId, uint8 kind) internal {
        ILockstepNotifier n = notifier;
        if (address(n) == address(0)) {
            emit NotifyFailed(loanId, l.seq);
            return;
        }
        try n.notify(_message(l, loanId, kind)) {}
        catch {
            emit NotifyFailed(loanId, l.seq);
        }
    }

    /// @dev Still owed by the borrower: repayable and disputable. A written-off loan stays live.
    function _isLive(Status s) internal pure returns (bool) {
        return s == Status.Active || s == Status.Defaulted || s == Status.WrittenOff;
    }

    function _accruedInterest(Loan storage l) internal view returns (uint256) {
        uint256 term = uint256(l.period) * l.instalments;
        uint256 elapsed = Math.min(block.timestamp - l.start, term);
        return uint256(l.totalInterest) * elapsed / term;
    }

    function _loanValue(Loan storage l) internal view returns (uint256) {
        uint256 b = uint256(l.principal) + _accruedInterest(l) - l.interestPaid;
        uint256 p;
        if (l.status == Status.Defaulted) {
            p = lgdBps;
        } else if (block.timestamp <= l.paidUntil) {
            p = 100;
        } else {
            uint256 late = block.timestamp - l.paidUntil;
            p = late <= 30 days ? 500 : late <= 60 days ? 2_500 : late <= 90 days ? 5_000 : lgdBps;
        }
        return b * (BPS - p) / BPS;
    }

    function _values() internal view returns (uint256 total, uint256 senior) {
        total = poolValue();
        senior = Math.min(seniorClaim(), total);
    }

    function _pendingInterest() internal view returns (uint256) {
        return _seniorClaim * seniorAprBps * (block.timestamp - lastAccrual) / (BPS * YEAR);
    }

    function _accrue() internal {
        uint256 interest = _pendingInterest();
        _seniorClaim += interest;
        _feesOwed += interest * PROTOCOL_FEE_BPS / BPS;
        lastAccrual = uint64(block.timestamp);
    }

    function _requireSubordination() internal view {
        (uint256 total, uint256 senior) = _values();
        if (total != 0 && (total - senior) * BPS < MIN_JUNIOR_BPS * total) revert SubordinationBreached();
    }

    function _removeActive(uint256 loanId) internal {
        uint256 idx = _activeIndex[loanId] - 1;
        uint256 last = _active[_active.length - 1];
        _active[idx] = last;
        _activeIndex[last] = idx + 1;
        _active.pop();
        delete _activeIndex[loanId];
    }
}
