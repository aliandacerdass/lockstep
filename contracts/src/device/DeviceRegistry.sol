// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {AccessControl} from "@openzeppelin/contracts/access/AccessControl.sol";
import {P256} from "@openzeppelin/contracts/utils/cryptography/P256.sol";

/// @title DeviceRegistry
/// @notice Registry of phones enrolled with a hardware-backed P-256 key (Android Keystore, StrongBox/TEE).
///         Key attestation is checked off-chain by the backend, which then calls `enroll` as ENROLLER.
/// @dev No double financing: a key can be registered once ever (`deviceOfKey`), and a device can be bound
///      to at most one active loan (`loanOf`). Binding is done by LockRegistry (BINDER) on ORIGINATED
///      messages and released when the loan closes.
contract DeviceRegistry is AccessControl {
    bytes32 public constant ENROLLER_ROLE = keccak256("ENROLLER_ROLE");
    bytes32 public constant BINDER_ROLE = keccak256("BINDER_ROLE");

    struct Device {
        bytes32 pubX;
        bytes32 pubY;
        bytes32 attestationHash;
        uint256 loanId; // 0 = not bound to an active loan
        bool enrolled;
        bool active;
    }

    mapping(bytes32 deviceId => Device) private _devices;
    /// @notice keccak256(pubX, pubY) => deviceId. Keys are never reusable, even after rotation or revocation.
    mapping(bytes32 pubKeyHash => bytes32 deviceId) public deviceOfKey;

    event DeviceEnrolled(bytes32 indexed deviceId, bytes32 pubKeyHash, bytes32 attestationHash);
    event KeyRotated(bytes32 indexed deviceId, bytes32 pubKeyHash, bytes32 attestationHash);
    event DeviceRevoked(bytes32 indexed deviceId);
    event DeviceBound(bytes32 indexed deviceId, uint256 indexed loanId);
    event DeviceReleased(bytes32 indexed deviceId, uint256 indexed loanId);

    error ZeroDeviceId();
    error AlreadyEnrolled(bytes32 deviceId);
    error InvalidPublicKey();
    error KeyAlreadyUsed(bytes32 pubKeyHash);
    error DeviceNotActive(bytes32 deviceId);
    error DeviceAlreadyBound(bytes32 deviceId, uint256 loanId);
    error ZeroLoanId();

    constructor(address admin) {
        _grantRole(DEFAULT_ADMIN_ROLE, admin);
    }

    /// @notice Register a phone after its key attestation has been verified off-chain.
    /// @param deviceId salted hash identifying the device (no personal data on chain)
    /// @param pubX P-256 public key X coordinate
    /// @param pubY P-256 public key Y coordinate
    /// @param attestationHash hash of the verified attestation certificate chain
    function enroll(bytes32 deviceId, bytes32 pubX, bytes32 pubY, bytes32 attestationHash)
        external
        onlyRole(ENROLLER_ROLE)
    {
        if (deviceId == bytes32(0)) revert ZeroDeviceId();
        Device storage d = _devices[deviceId];
        if (d.enrolled) revert AlreadyEnrolled(deviceId);
        bytes32 kh = _reserveKey(deviceId, pubX, pubY);
        d.pubX = pubX;
        d.pubY = pubY;
        d.attestationHash = attestationHash;
        d.enrolled = true;
        d.active = true;
        emit DeviceEnrolled(deviceId, kh, attestationHash);
    }

    /// @notice Replace the device key with a newly attested one (e.g. a fresh key per loan).
    /// @dev The old key stays reserved forever and can never be registered again.
    function rotateKey(bytes32 deviceId, bytes32 pubX, bytes32 pubY, bytes32 attestationHash)
        external
        onlyRole(ENROLLER_ROLE)
    {
        Device storage d = _devices[deviceId];
        if (!d.active) revert DeviceNotActive(deviceId);
        bytes32 kh = _reserveKey(deviceId, pubX, pubY);
        d.pubX = pubX;
        d.pubY = pubY;
        d.attestationHash = attestationHash;
        emit KeyRotated(deviceId, kh, attestationHash);
    }

    /// @notice Deactivate a device: its heartbeats are rejected and it cannot be bound to a new loan.
    /// @dev Revocation never changes a lock level; that is computed by LockRegistry from payments only.
    function revoke(bytes32 deviceId) external onlyRole(ENROLLER_ROLE) {
        Device storage d = _devices[deviceId];
        if (!d.active) revert DeviceNotActive(deviceId);
        d.active = false;
        emit DeviceRevoked(deviceId);
    }

    /// @notice Bind an active, unbound device to a loan. Called by LockRegistry on ORIGINATED.
    function bind(bytes32 deviceId, uint256 loanId) external onlyRole(BINDER_ROLE) {
        if (loanId == 0) revert ZeroLoanId();
        Device storage d = _devices[deviceId];
        if (!d.active) revert DeviceNotActive(deviceId);
        if (d.loanId != 0) revert DeviceAlreadyBound(deviceId, d.loanId);
        d.loanId = loanId;
        emit DeviceBound(deviceId, loanId);
    }

    /// @notice Release the device from its loan. Called by LockRegistry when the loan closes.
    function release(bytes32 deviceId) external onlyRole(BINDER_ROLE) {
        Device storage d = _devices[deviceId];
        uint256 loanId = d.loanId;
        if (loanId == 0) return;
        d.loanId = 0;
        emit DeviceReleased(deviceId, loanId);
    }

    /// @notice Full device record.
    function device(bytes32 deviceId) external view returns (Device memory) {
        return _devices[deviceId];
    }

    /// @notice Compact read used by HeartbeatHub.
    function keyOf(bytes32 deviceId)
        external
        view
        returns (bytes32 pubX, bytes32 pubY, bool active, uint256 loanId)
    {
        Device storage d = _devices[deviceId];
        return (d.pubX, d.pubY, d.active, d.loanId);
    }

    /// @notice Active loan bound to the device, 0 if none.
    function loanOf(bytes32 deviceId) external view returns (uint256) {
        return _devices[deviceId].loanId;
    }

    function _reserveKey(bytes32 deviceId, bytes32 pubX, bytes32 pubY) private returns (bytes32 kh) {
        if (!P256.isValidPublicKey(pubX, pubY)) revert InvalidPublicKey();
        kh = keccak256(abi.encode(pubX, pubY));
        if (deviceOfKey[kh] != bytes32(0)) revert KeyAlreadyUsed(kh);
        deviceOfKey[kh] = deviceId;
    }
}
