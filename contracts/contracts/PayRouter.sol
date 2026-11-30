// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

interface IClaimEscrow {
    function depositNative(address sender, bytes32 recipientRef) external payable returns (uint256);
    function depositToken(address sender, address token, uint256 amount, bytes32 recipientRef)
        external
        returns (uint256);
}

/// @title PayRouter
/// @notice Routes every QIEPay payment (pay, tip, split share, request, escrow) and logs it on-chain,
///         so all payment volume can be verified on the explorer. Funds go straight from the payer
///         to the recipient (or to ClaimEscrow) inside a single transaction; this contract never
///         holds a balance and has no owner.
contract PayRouter is ReentrancyGuard {
    using SafeERC20 for IERC20;

    /// @dev Kinds mirror the bot commands. Escrow is set only by payToHandle.
    uint8 public constant KIND_PAY = 0;
    uint8 public constant KIND_TIP = 1;
    uint8 public constant KIND_SPLIT = 2;
    uint8 public constant KIND_REQUEST = 3;
    uint8 public constant KIND_ESCROW = 4;

    uint256 public constant MAX_MEMO_BYTES = 140;
    uint256 public constant MAX_NAME_BYTES = 64;

    IClaimEscrow public immutable escrow;

    struct Payment {
        address to; // resolved recipient wallet
        address token; // address(0) = native QIE
        uint256 amount;
        bytes32 ref; // card reference (hash of chat id + card id), links the tx to the group card
        bytes32 splitId; // non-zero for split shares
        uint8 kind;
        string name; // recipient QIE ID name, e.g. "alex.qie" ("" for tips to a linked wallet)
        string memo;
    }

    struct HandlePayment {
        address token;
        uint256 amount;
        bytes32 ref;
        bytes32 recipientRef; // opaque Telegram recipient reference from the bot
        string handle; // e.g. "@rahul", for the log only
        string memo;
    }

    event PaymentRouted(
        bytes32 indexed ref,
        address indexed from,
        address indexed to,
        address token,
        uint256 amount,
        uint8 kind,
        bytes32 splitId,
        uint256 depositId, // ClaimEscrow deposit id, 0 for direct payments
        string name,
        string memo
    );

    error ZeroAddress();
    error ZeroAmount();
    error BadValue();
    error BadKind();
    error TooLong();
    error NativeTransferFailed();

    constructor(address escrow_) {
        if (escrow_ == address(0)) revert ZeroAddress();
        escrow = IClaimEscrow(escrow_);
    }

    /// @notice Pay a wallet directly. For ERC-20 tokens the payer must approve this contract first.
    function pay(Payment calldata p) external payable nonReentrant {
        if (p.to == address(0)) revert ZeroAddress();
        if (p.amount == 0) revert ZeroAmount();
        if (p.kind > KIND_REQUEST) revert BadKind();
        _checkStrings(p.name, p.memo);

        if (p.token == address(0)) {
            if (msg.value != p.amount) revert BadValue();
            (bool ok,) = p.to.call{value: p.amount}("");
            if (!ok) revert NativeTransferFailed();
        } else {
            if (msg.value != 0) revert BadValue();
            IERC20(p.token).safeTransferFrom(msg.sender, p.to, p.amount);
        }

        emit PaymentRouted(p.ref, msg.sender, p.to, p.token, p.amount, p.kind, p.splitId, 0, p.name, p.memo);
    }

    /// @notice Pay a Telegram user who has no linked QIE ID yet. Funds go to ClaimEscrow.
    function payToHandle(HandlePayment calldata p) external payable nonReentrant returns (uint256 depositId) {
        if (p.amount == 0) revert ZeroAmount();
        _checkStrings(p.handle, p.memo);

        uint256 received;
        if (p.token == address(0)) {
            if (msg.value != p.amount) revert BadValue();
            received = p.amount;
            depositId = escrow.depositNative{value: p.amount}(msg.sender, p.recipientRef);
        } else {
            if (msg.value != 0) revert BadValue();
            IERC20 token = IERC20(p.token);
            uint256 before = token.balanceOf(address(escrow));
            token.safeTransferFrom(msg.sender, address(escrow), p.amount);
            // Record what actually arrived (handles fee-on-transfer tokens).
            received = token.balanceOf(address(escrow)) - before;
            depositId = escrow.depositToken(msg.sender, p.token, received, p.recipientRef);
        }

        emit PaymentRouted(
            p.ref, msg.sender, address(escrow), p.token, received, KIND_ESCROW, bytes32(0), depositId, p.handle, p.memo
        );
    }

    function _checkStrings(string calldata name, string calldata memo) private pure {
        if (bytes(name).length > MAX_NAME_BYTES || bytes(memo).length > MAX_MEMO_BYTES) revert TooLong();
    }
}
