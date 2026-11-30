// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {EIP712} from "@openzeppelin/contracts/utils/cryptography/EIP712.sol";
import {ECDSA} from "@openzeppelin/contracts/utils/cryptography/ECDSA.sol";
import {Ownable, Ownable2Step} from "@openzeppelin/contracts/access/Ownable2Step.sol";
import {Pausable} from "@openzeppelin/contracts/utils/Pausable.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @title ClaimEscrow
/// @notice Holds payments sent to Telegram users who have not linked a QIE ID yet.
///
/// Security model:
///  - Only PayRouter can create deposits, so every escrowed payment is also a logged PayRouter payment.
///  - A deposit is released to a wallet only with an EIP-712 approval signed by the bot's claim signer.
///    The bot signs only after verifying the claimant's Telegram identity from Mini App initData.
///  - The sender can always refund an unclaimed deposit after it expires. Refunds cannot be paused.
///  - Every token has a per-deposit cap and a rolling daily claim limit, so a leaked signer key can
///    drain at most one day's limit per token before the owner pauses claims and rotates the key.
///  - The owner cannot move deposited funds.
contract ClaimEscrow is EIP712, Ownable2Step, Pausable, ReentrancyGuard {
    using SafeERC20 for IERC20;

    enum Status {
        None,
        Open,
        Claimed,
        Refunded
    }

    struct Deposit {
        address sender;
        uint64 expiry;
        Status status;
        address token; // address(0) = native QIE
        uint256 amount;
        bytes32 recipientRef; // opaque reference to the Telegram recipient, set by the bot
    }

    struct TokenLimits {
        uint128 maxPerDeposit; // 0 = token not accepted
        uint128 dailyClaimLimit; // max total claimed per UTC day
    }

    bytes32 public constant CLAIM_TYPEHASH =
        keccak256("Claim(uint256 depositId,address recipient,uint256 deadline)");

    /// @notice How long the recipient has to claim before the sender may refund.
    uint64 public immutable claimWindow;

    address public router;
    address public claimSigner;
    uint256 public nextDepositId = 1;

    mapping(uint256 => Deposit) public deposits;
    mapping(address => TokenLimits) public tokenLimits;
    /// @dev token => day number (timestamp / 1 days) => amount claimed that day
    mapping(address => mapping(uint256 => uint256)) public claimedOnDay;

    event Deposited(
        uint256 indexed depositId,
        address indexed sender,
        bytes32 indexed recipientRef,
        address token,
        uint256 amount,
        uint64 expiry
    );
    event Claimed(uint256 indexed depositId, address indexed recipient, address token, uint256 amount);
    event Refunded(uint256 indexed depositId, address indexed sender, address token, uint256 amount);
    event RouterSet(address router);
    event ClaimSignerSet(address signer);
    event TokenLimitsSet(address indexed token, uint128 maxPerDeposit, uint128 dailyClaimLimit);

    error NotRouter();
    error RouterAlreadySet();
    error ZeroAddress();
    error ZeroAmount();
    error TokenNotAccepted(address token);
    error AboveDepositCap(uint256 amount, uint256 cap);
    error DailyClaimLimitReached(address token);
    error NotOpen(uint256 depositId);
    error SignatureExpired();
    error InvalidSignature();
    error NotSender();
    error NotExpired(uint64 expiry);
    error NativeTransferFailed();

    modifier onlyRouter() {
        if (msg.sender != router) revert NotRouter();
        _;
    }

    constructor(address owner_, address claimSigner_, uint64 claimWindow_)
        EIP712("QIEPay ClaimEscrow", "1")
        Ownable(owner_)
    {
        if (claimSigner_ == address(0)) revert ZeroAddress();
        claimSigner = claimSigner_;
        claimWindow = claimWindow_;
        emit ClaimSignerSet(claimSigner_);
    }

    // ------------------------------------------------------------------ deposits (router only)

    /// @notice Record a native QIE deposit. The value arrives with the call.
    function depositNative(address sender, bytes32 recipientRef)
        external
        payable
        onlyRouter
        returns (uint256 depositId)
    {
        return _record(sender, address(0), msg.value, recipientRef);
    }

    /// @notice Record an ERC-20 deposit. The router has already transferred `amount` to this contract.
    function depositToken(address sender, address token, uint256 amount, bytes32 recipientRef)
        external
        onlyRouter
        returns (uint256 depositId)
    {
        if (token == address(0)) revert ZeroAddress();
        return _record(sender, token, amount, recipientRef);
    }

    function _record(address sender, address token, uint256 amount, bytes32 recipientRef)
        private
        returns (uint256 depositId)
    {
        if (sender == address(0)) revert ZeroAddress();
        if (amount == 0) revert ZeroAmount();
        uint256 cap = tokenLimits[token].maxPerDeposit;
        if (cap == 0) revert TokenNotAccepted(token);
        if (amount > cap) revert AboveDepositCap(amount, cap);

        depositId = nextDepositId++;
        uint64 expiry = uint64(block.timestamp) + claimWindow;
        deposits[depositId] = Deposit({
            sender: sender,
            expiry: expiry,
            status: Status.Open,
            token: token,
            amount: amount,
            recipientRef: recipientRef
        });
        emit Deposited(depositId, sender, recipientRef, token, amount, expiry);
    }

    // ------------------------------------------------------------------ claim / refund

    /// @notice Claim a deposit with an approval signed by the bot.
    /// @dev Anyone may submit the transaction (e.g. a relayer), but funds only go to `recipient`,
    ///      which is part of the signed message.
    function claim(uint256 depositId, address recipient, uint256 deadline, bytes calldata signature)
        external
        nonReentrant
        whenNotPaused
    {
        if (block.timestamp > deadline) revert SignatureExpired();
        if (recipient == address(0)) revert ZeroAddress();
        Deposit storage d = deposits[depositId];
        if (d.status != Status.Open) revert NotOpen(depositId);

        bytes32 digest = _hashTypedDataV4(keccak256(abi.encode(CLAIM_TYPEHASH, depositId, recipient, deadline)));
        if (ECDSA.recover(digest, signature) != claimSigner) revert InvalidSignature();

        uint256 day = block.timestamp / 1 days;
        uint256 claimedToday = claimedOnDay[d.token][day] + d.amount;
        if (claimedToday > tokenLimits[d.token].dailyClaimLimit) revert DailyClaimLimitReached(d.token);
        claimedOnDay[d.token][day] = claimedToday;

        d.status = Status.Claimed;
        emit Claimed(depositId, recipient, d.token, d.amount);
        _send(d.token, recipient, d.amount);
    }

    /// @notice Return an unclaimed deposit to its sender after expiry. Works even while paused.
    function refund(uint256 depositId) external nonReentrant {
        Deposit storage d = deposits[depositId];
        if (d.status != Status.Open) revert NotOpen(depositId);
        if (msg.sender != d.sender) revert NotSender();
        if (block.timestamp < d.expiry) revert NotExpired(d.expiry);

        d.status = Status.Refunded;
        emit Refunded(depositId, d.sender, d.token, d.amount);
        _send(d.token, d.sender, d.amount);
    }

    function _send(address token, address to, uint256 amount) private {
        if (token == address(0)) {
            (bool ok,) = to.call{value: amount}("");
            if (!ok) revert NativeTransferFailed();
        } else {
            IERC20(token).safeTransfer(to, amount);
        }
    }

    // ------------------------------------------------------------------ views

    function claimDigest(uint256 depositId, address recipient, uint256 deadline) external view returns (bytes32) {
        return _hashTypedDataV4(keccak256(abi.encode(CLAIM_TYPEHASH, depositId, recipient, deadline)));
    }

    function getDeposit(uint256 depositId) external view returns (Deposit memory) {
        return deposits[depositId];
    }

    // ------------------------------------------------------------------ admin

    /// @notice One-time wiring to the PayRouter (which needs this contract's address at construction).
    function setRouter(address router_) external onlyOwner {
        if (router != address(0)) revert RouterAlreadySet();
        if (router_ == address(0)) revert ZeroAddress();
        router = router_;
        emit RouterSet(router_);
    }

    function setClaimSigner(address signer) external onlyOwner {
        if (signer == address(0)) revert ZeroAddress();
        claimSigner = signer;
        emit ClaimSignerSet(signer);
    }

    function setTokenLimits(address token, uint128 maxPerDeposit, uint128 dailyClaimLimit) external onlyOwner {
        tokenLimits[token] = TokenLimits(maxPerDeposit, dailyClaimLimit);
        emit TokenLimitsSet(token, maxPerDeposit, dailyClaimLimit);
    }

    function pause() external onlyOwner {
        _pause();
    }

    function unpause() external onlyOwner {
        _unpause();
    }
}
