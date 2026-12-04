// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {ITeleporterReceiver} from "../interfaces/ITeleporter.sol";
import {ILocalReceiver} from "../interfaces/ILocalReceiver.sol";
import {LockstepMessages} from "../libraries/LockstepMessages.sol";
import {DeviceRegistry} from "./DeviceRegistry.sol";

/// @title LockRegistry
/// @notice Device-chain view of every loan, fed by the money-chain pool, and the single source of the
///         lock level a phone must apply. The level is computed from time, `paidUntil` and the loan's
///         profile; it is never stored, so no role can set it.
///
/// Lock levels:
///   0 OPEN    - no restriction.
///   1 NOTICE  - reminders only; the phone is fully usable.
///   2 PARTIAL - apps are restricted. Calls, SMS and the mobile-money/payment app stay usable.
///   3 FULL    - kiosk mode. The emergency dialer, incoming calls and SMS, government alerts and the
///               mobile-money/payment app stay usable.
///
/// Fail-open (applied by the phone, documented here): the phone reads `deviceView` on this chain AND
/// `ILockstepPoolView.paidUntil` on the money chain and unlocks if EITHER says the loan is paid. If it
/// cannot reach the chain for LEASE_SECONDS (72h), it drops the lock locally. A short airplane-mode
/// trick does not work; a system outage affects a borrower for at most 72 hours.
///
/// Messages arrive via Teleporter (cross-chain ICM) or, when the L1 is not ready, from an allowlisted
/// local notifier on the same chain. Both paths share `_handle`.
contract LockRegistry is AccessControl, ITeleporterReceiver, ILocalReceiver {
    bytes32 public constant EMERGENCY_UNLOCKER_ROLE = keccak256("EMERGENCY_UNLOCKER_ROLE");
    /// @notice The phone drops the lock locally after this long without reaching the chain.
    uint256 public constant LEASE_SECONDS = 72 hours;
    /// @notice A payment must unlock within this window, otherwise `LateUnlock` is emitted.
    uint256 public constant UNLOCK_WINDOW = 1 hours;

    uint8 public constant LEVEL_OPEN = 0;
    uint8 public constant LEVEL_NOTICE = 1;
    uint8 public constant LEVEL_PARTIAL = 2;
    uint8 public constant LEVEL_FULL = 3;

    /// @notice Seconds after `paidUntil` at which each level starts. Immutable once created.
    struct Profile {
        bytes32 name;
        uint32 noticeAfter;
        uint32 partialAfter;
        uint32 fullAfter;
    }

    struct Loan {
        bytes32 deviceId;
        uint64 paidUntil;
        uint64 lastSeq;
        uint8 profile;
        bool exists;
        bool closed;
        bool disputed;
        bool emergencyOpen;
    }

    address public immutable teleporter;
    DeviceRegistry public immutable deviceRegistry;

    /// @notice 32-byte Avalanche blockchain ID of the money chain (not the EVM chainId).
    bytes32 public moneyChainId;
    /// @notice Teleporter notifier contract on the money chain.
    address public notifier;
    /// @notice Same-chain notifiers allowed to call `receiveLocal`.
    mapping(address => bool) public isLocalNotifier;
    /// @notice Global unlock-only switch. There is deliberately no way to clear it.
    bool public emergencyOpenAllActive;

    Profile[] private _profiles;
    mapping(uint256 loanId => Loan) private _loans;
    /// @notice Latest loan a device was bound to (kept after close so the phone can see `closed`).
    mapping(bytes32 deviceId => uint256 loanId) public loanOfDevice;

    event ProfileCreated(uint8 indexed profileId, bytes32 name, uint32 noticeAfter, uint32 partialAfter, uint32 fullAfter);
    event RemoteConfigured(bytes32 moneyChainId, address notifier);
    event LocalNotifierSet(address indexed notifier, bool allowed);
    event LoanBound(uint256 indexed loanId, bytes32 indexed deviceId, uint8 profile, uint64 paidUntil);
    event Unlocked(uint256 indexed loanId, uint64 paidUntil);
    event LateUnlock(uint256 indexed loanId, uint256 delay);
    event LoanClosed(uint256 indexed loanId);
    event DisputeSet(uint256 indexed loanId, bool disputed);
    event EmergencyOpen(uint256 indexed loanId);
    event EmergencyOpenAll();

    error Unauthorised();
    error StaleSeq(uint256 loanId, uint64 seq, uint64 lastSeq);
    error UnknownKind(uint8 kind);
    error UnknownLoan(uint256 loanId);
    error LoanExists(uint256 loanId);
    error LoanIsClosed(uint256 loanId);
    error UnknownProfile(uint8 profile);
    error BadProfile();
    error TooManyProfiles();

    /// @param admin DEFAULT_ADMIN_ROLE holder (operator multisig in production)
    /// @param teleporter_ TeleporterMessenger on this chain
    /// @param deviceRegistry_ registry; this contract must hold its BINDER_ROLE
    constructor(address admin, address teleporter_, DeviceRegistry deviceRegistry_) {
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
        teleporter = teleporter_;
        deviceRegistry = deviceRegistry_;
    }

    // ---------------------------------------------------------------- admin

    /// @notice Add a new lock profile. Existing profiles can never be edited or removed.
    /// @return profileId index used in ORIGINATED messages
    function createProfile(bytes32 name, uint32 noticeAfter, uint32 partialAfter, uint32 fullAfter)
        external
        onlyRole(DEFAULT_ADMIN_ROLE)
        returns (uint8 profileId)
    {
        // Restriction must be gradual: each step strictly later than the one before.
        if (noticeAfter >= partialAfter || partialAfter >= fullAfter) revert BadProfile();
        if (_profiles.length > type(uint8).max) revert TooManyProfiles();
        profileId = uint8(_profiles.length);
        _profiles.push(Profile(name, noticeAfter, partialAfter, fullAfter));
        emit ProfileCreated(profileId, name, noticeAfter, partialAfter, fullAfter);
    }

    /// @notice Set the money chain's blockchain ID and its Teleporter notifier address.
    function setRemote(bytes32 moneyChainId_, address notifier_) external onlyRole(DEFAULT_ADMIN_ROLE) {
        moneyChainId = moneyChainId_;
        notifier = notifier_;
        emit RemoteConfigured(moneyChainId_, notifier_);
    }

    /// @notice Allow or disallow a same-chain notifier for `receiveLocal`.
    function setLocalNotifier(address notifier_, bool allowed) external onlyRole(DEFAULT_ADMIN_ROLE) {
        isLocalNotifier[notifier_] = allowed;
        emit LocalNotifierSet(notifier_, allowed);
    }

    // ------------------------------------------------------------ emergency (unlock only)

    /// @notice Force level 0 for every loan, permanently. Can only lower lock levels.
    function emergencyOpenAll() external onlyRole(EMERGENCY_UNLOCKER_ROLE) {
        emergencyOpenAllActive = true;
        emit EmergencyOpenAll();
    }

    /// @notice Force level 0 for one loan, permanently. Can only lower lock levels.
    function emergencyOpen(uint256 loanId) external onlyRole(EMERGENCY_UNLOCKER_ROLE) {
        if (!_loans[loanId].exists) revert UnknownLoan(loanId);
        _loans[loanId].emergencyOpen = true;
        emit EmergencyOpen(loanId);
    }

    // ---------------------------------------------------------------- receivers

    /// @inheritdoc ITeleporterReceiver
    function receiveTeleporterMessage(bytes32 sourceBlockchainID, address originSenderAddress, bytes calldata message)
        external
    {
        if (
            msg.sender != teleporter || sourceBlockchainID != moneyChainId || originSenderAddress != notifier
                || notifier == address(0)
        ) revert Unauthorised();
        _handle(message);
    }

    /// @inheritdoc ILocalReceiver
    function receiveLocal(bytes calldata message) external {
        if (!isLocalNotifier[msg.sender]) revert Unauthorised();
        _handle(message);
    }

    function _handle(bytes memory data) private {
        LockstepMessages.Message memory m = LockstepMessages.decode(data);
        Loan storage l = _loans[m.loanId];
        if (m.seq <= l.lastSeq) revert StaleSeq(m.loanId, m.seq, l.lastSeq);

        if (m.kind == LockstepMessages.KIND_ORIGINATED) {
            if (l.exists) revert LoanExists(m.loanId);
            if (m.profile >= _profiles.length) revert UnknownProfile(m.profile);
            l.exists = true;
            l.deviceId = m.deviceId;
            l.profile = m.profile;
            l.paidUntil = m.paidUntil;
            l.lastSeq = m.seq;
            loanOfDevice[m.deviceId] = m.loanId;
            // External call last (CEI). Reverts, undoing the writes above, if the device is
            // inactive or already financed.
            deviceRegistry.bind(m.deviceId, m.loanId);
            emit LoanBound(m.loanId, m.deviceId, m.profile, m.paidUntil);
        } else if (m.kind == LockstepMessages.KIND_PAYMENT || m.kind == LockstepMessages.KIND_DISPUTE) {
            // Every message carries the loan's full snapshot and the newest seq wins, so the whole
            // snapshot is applied whatever the kind: a message that overtakes an older one (ICM
            // gives no ordering) cannot lose a dispute or a payment.
            _requireOpenLoan(l, m.loanId);
            l.lastSeq = m.seq;
            // paidUntil never moves backwards, so a message can never raise the lock level.
            bool advanced = m.paidUntil > l.paidUntil;
            if (advanced) l.paidUntil = m.paidUntil;
            if (m.disputed != l.disputed) {
                l.disputed = m.disputed; // the pool clears it with disputed=false when resolved
                emit DisputeSet(m.loanId, m.disputed);
            }
            if (m.closed) {
                l.closed = true; // terminal
                deviceRegistry.release(l.deviceId);
                emit LoanClosed(m.loanId);
            }
            if (advanced || m.closed) {
                emit Unlocked(m.loanId, l.paidUntil);
                // forge-lint: disable-next-line(block-timestamp)
                if (block.timestamp > uint256(m.paidAt) + UNLOCK_WINDOW) {
                    emit LateUnlock(m.loanId, block.timestamp - m.paidAt);
                }
            }
        } else {
            revert UnknownKind(m.kind);
        }
    }

    function _requireOpenLoan(Loan storage l, uint256 loanId) private view {
        if (!l.exists) revert UnknownLoan(loanId);
        if (l.closed) revert LoanIsClosed(loanId);
    }

    // ---------------------------------------------------------------- views

    /// @notice Lock level the phone must apply now (0 open, 1 notice, 2 partial, 3 full).
    /// @dev 0 if the loan is unknown, closed, disputed, emergency-opened, paid up, or emergency-open-all is set.
    function lockLevel(uint256 loanId) public view returns (uint8) {
        return lockLevelAt(loanId, block.timestamp);
    }

    /// @notice Lock level at time `at` (unix seconds). The rule is a pure function of the stored loan
    ///         state and time, so a reader can supply the clock.
    /// @dev An L1 produces blocks only when it has transactions, so `block.timestamp` in a read on an
    ///      idle chain is the time of the last block, not now. Phones and dashboards therefore pass
    ///      the money chain's latest block time, which is also the clock `paidUntil` was set on.
    function lockLevelAt(uint256 loanId, uint256 at) public view returns (uint8) {
        Loan storage l = _loans[loanId];
        if (!l.exists || l.closed || l.disputed || l.emergencyOpen || emergencyOpenAllActive) return LEVEL_OPEN;
        if (at <= l.paidUntil) return LEVEL_OPEN;
        Profile storage p = _profiles[l.profile];
        uint256 late = at - l.paidUntil;
        if (late >= p.fullAfter) return LEVEL_FULL;
        if (late >= p.partialAfter) return LEVEL_PARTIAL;
        if (late >= p.noticeAfter) return LEVEL_NOTICE;
        return LEVEL_OPEN;
    }

    /// @notice Everything the phone needs in one call, at this chain's current block time.
    /// @dev The phone also reads `ILockstepPoolView.paidUntil` on the money chain and unlocks if either
    ///      chain says paid; it drops the lock locally after `leaseSeconds` without chain contact.
    function deviceView(bytes32 deviceId)
        external
        view
        returns (uint256 loanId, uint8 level, uint64 paidUntil, bool closed, bool disputed, uint256 leaseSeconds)
    {
        return deviceViewAt(deviceId, block.timestamp);
    }

    /// @notice `deviceView` with the lock level evaluated at time `at` (see `lockLevelAt`).
    function deviceViewAt(bytes32 deviceId, uint256 at)
        public
        view
        returns (uint256 loanId, uint8 level, uint64 paidUntil, bool closed, bool disputed, uint256 leaseSeconds)
    {
        loanId = loanOfDevice[deviceId];
        Loan storage l = _loans[loanId];
        return (loanId, lockLevelAt(loanId, at), l.paidUntil, l.closed, l.disputed, LEASE_SECONDS);
    }

    /// @notice Stored loan record.
    function loan(uint256 loanId) external view returns (Loan memory) {
        return _loans[loanId];
    }

    /// @notice Profile parameters.
    function profile(uint8 profileId) external view returns (Profile memory) {
        return _profiles[profileId];
    }

    /// @notice Number of profiles created.
    function profileCount() external view returns (uint256) {
        return _profiles.length;
    }
}
