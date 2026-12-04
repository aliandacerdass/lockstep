// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {ERC721} from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import {AccessControlDefaultAdminRules} from
    "@openzeppelin/contracts/access/extensions/AccessControlDefaultAdminRules.sol";

/// @title LoanNFT
/// @notice One ERC-721 per loan (tokenId = loanId). Minted only by the pool; transferable only to
///         the pool or the recovery address; an ENFORCER can force a transfer (ERC-7943 style).
///         Stores only a hash of the device id.
contract LoanNFT is ERC721, AccessControlDefaultAdminRules {
    bytes32 public constant ENFORCER_ROLE = keccak256("ENFORCER_ROLE");

    address public immutable pool;
    address public immutable recovery;

    /// @notice keccak256(abi.encode(deviceId)) per loan.
    mapping(uint256 => bytes32) public deviceIdHash;

    event ForcedTransfer(address indexed from, address indexed to, uint256 indexed tokenId);

    error OnlyPool();
    error TransferRestricted(address to);

    constructor(address pool_, address recovery_, address admin)
        ERC721("LOCKSTEP Loan", "LSLOAN")
        AccessControlDefaultAdminRules(1 days, admin)
    {
        pool = pool_;
        recovery = recovery_;
    }

    /// @notice Mint the loan NFT to the pool. Only the pool.
    function mint(uint256 loanId, bytes32 deviceIdHash_) external {
        if (msg.sender != pool) revert OnlyPool();
        deviceIdHash[loanId] = deviceIdHash_;
        _mint(pool, loanId);
    }

    /// @notice Move a loan NFT to any address, bypassing the destination rule. Only ENFORCER_ROLE.
    function forcedTransfer(address from, address to, uint256 tokenId) external onlyRole(ENFORCER_ROLE) {
        if (to == address(0)) revert ERC721InvalidReceiver(to);
        address previous = ERC721._update(to, tokenId, address(0));
        if (previous != from) revert ERC721IncorrectOwner(from, tokenId, previous);
        emit ForcedTransfer(from, to, tokenId);
    }

    /// @dev Ordinary transfers may only go to the pool or the recovery address.
    function _update(address to, uint256 tokenId, address auth) internal override returns (address) {
        if (_ownerOf(tokenId) != address(0) && to != pool && to != recovery) revert TransferRestricted(to);
        return super._update(to, tokenId, auth);
    }

    function supportsInterface(bytes4 interfaceId)
        public
        view
        override(ERC721, AccessControlDefaultAdminRules)
        returns (bool)
    {
        return super.supportsInterface(interfaceId);
    }
}
