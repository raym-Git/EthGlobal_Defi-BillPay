
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.19;

import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/token/ERC20/extensions/ERC20Burnable.sol";
import "@openzeppelin/contracts/security/Pausable.sol";
import "@openzeppelin/contracts/access/Ownable.sol";
import "@openzeppelin/contracts/security/ReentrancyGuard.sol";

interface IERC20Extended {
    function transfer(address to, uint256 amount) external returns (bool);
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
    function balanceOf(address account) external view returns (uint256);
}

contract KiteRunnerToken is ERC20, ERC20Burnable, Pausable, Ownable, ReentrancyGuard {
    
    // Supported stablecoins
    mapping(address => bool) public supportedTokens;
    mapping(address => string) public tokenSymbols;
    
    // User profiles for migrant workers
    struct UserProfile {
        string phoneNumber;
        string homeCountry;
        bool isVerified;
        uint256 totalSent;
        uint256 totalReceived;
    }
    
    mapping(address => UserProfile) public userProfiles;
    mapping(string => address) public phoneToAddress;
    
    // Transaction tracking
    struct Transaction {
        address from;
        address to;
        uint256 amount;
        address token;
        string purpose;
        uint256 timestamp;
        bool completed;
    }
    
    Transaction[] public transactions;
    mapping(address => uint256[]) public userTransactions;
    
    // Events
    event ProfileCreated(address indexed user, string phoneNumber, string homeCountry);
    event RemittanceSent(address indexed from, address indexed to, uint256 amount, address token, string purpose);
    event TokenAdded(address indexed token, string symbol);
    event PhoneLinked(address indexed user, string phoneNumber);
    
    // Fee structure (in basis points, 1% = 100)
    uint256 public remittanceFee = 50; // 0.5%
    uint256 public billPaymentFee = 25; // 0.25%
    address public feeCollector;
    
    constructor() ERC20("KiteRunner", "KITE") {
        _mint(msg.sender, 1000000 * 10**decimals()); // Initial supply
        feeCollector = msg.sender;
    }
    
    // User profile management
    function createProfile(string memory _phoneNumber, string memory _homeCountry) external {
        require(bytes(_phoneNumber).length > 0, "Phone number required");
        require(bytes(userProfiles[msg.sender].phoneNumber).length == 0, "Profile already exists");
        require(phoneToAddress[_phoneNumber] == address(0), "Phone number already linked");
        
        userProfiles[msg.sender] = UserProfile({
            phoneNumber: _phoneNumber,
            homeCountry: _homeCountry,
            isVerified: false,
            totalSent: 0,
            totalReceived: 0
        });
        
        phoneToAddress[_phoneNumber] = msg.sender;
        
        emit ProfileCreated(msg.sender, _phoneNumber, _homeCountry);
        emit PhoneLinked(msg.sender, _phoneNumber);
    }
    
    // Add supported stablecoin
    function addSupportedToken(address _token, string memory _symbol) external onlyOwner {
        supportedTokens[_token] = true;
        tokenSymbols[_token] = _symbol;
        emit TokenAdded(_token, _symbol);
    }
    
    // Remove supported stablecoin
    function removeSupportedToken(address _token) external onlyOwner {
        supportedTokens[_token] = false;
        delete tokenSymbols[_token];
    }
    
    // Send remittance using stablecoins
    function sendRemittance(
        address _to,
        uint256 _amount,
        address _token,
        string memory _purpose
    ) external nonReentrant whenNotPaused {
        require(supportedTokens[_token], "Token not supported");
        require(_amount > 0, "Amount must be greater than 0");
        require(_to != address(0), "Invalid recipient");
        require(_to != msg.sender, "Cannot send to yourself");
        
        IERC20Extended token = IERC20Extended(_token);
        require(token.balanceOf(msg.sender) >= _amount, "Insufficient balance");
        
        // Calculate fee
        uint256 fee = (_amount * remittanceFee) / 10000;
        uint256 netAmount = _amount - fee;
        
        // Transfer tokens
        require(token.transferFrom(msg.sender, _to, netAmount), "Transfer failed");
        if (fee > 0) {
            require(token.transferFrom(msg.sender, feeCollector, fee), "Fee transfer failed");
        }
        
        // Update user profiles
        userProfiles[msg.sender].totalSent += _amount;
        userProfiles[_to].totalReceived += netAmount;
        
        // Record transaction
        uint256 txIndex = transactions.length;
        transactions.push(Transaction({
            from: msg.sender,
            to: _to,
            amount: _amount,
            token: _token,
            purpose: _purpose,
            timestamp: block.timestamp,
            completed: true
        }));
        
        userTransactions[msg.sender].push(txIndex);
        userTransactions[_to].push(txIndex);
        
        emit RemittanceSent(msg.sender, _to, _amount, _token, _purpose);
    }
    
    // Send to phone number (requires Fern integration)
    function sendToPhone(
        string memory _phoneNumber,
        uint256 _amount,
        address _token,
        string memory _purpose
    ) external nonReentrant whenNotPaused {
        address recipient = phoneToAddress[_phoneNumber];
        require(recipient != address(0), "Phone number not registered");
        
        sendRemittance(recipient, _amount, _token, _purpose);
    }
    
    // Batch send for multiple recipients
    function batchSend(
        address[] memory _recipients,
        uint256[] memory _amounts,
        address _token,
        string memory _purpose
    ) external nonReentrant whenNotPaused {
        require(_recipients.length == _amounts.length, "Arrays length mismatch");
        require(_recipients.length <= 50, "Too many recipients");
        
        for (uint i = 0; i < _recipients.length; i++) {
            sendRemittance(_recipients[i], _amounts[i], _token, _purpose);
        }
    }
    
    // Get user transaction history
    function getUserTransactions(address _user) external view returns (uint256[] memory) {
        return userTransactions[_user];
    }
    
    // Get transaction details
    function getTransaction(uint256 _index) external view returns (Transaction memory) {
        require(_index < transactions.length, "Transaction does not exist");
        return transactions[_index];
    }
    
    // Get user balance for supported token
    function getUserBalance(address _user, address _token) external view returns (uint256) {
        require(supportedTokens[_token], "Token not supported");
        return IERC20Extended(_token).balanceOf(_user);
    }
    
    // Verify user (only owner can verify)
    function verifyUser(address _user) external onlyOwner {
        require(bytes(userProfiles[_user].phoneNumber).length > 0, "User profile does not exist");
        userProfiles[_user].isVerified = true;
    }
    
    // Update fees
    function updateRemittanceFee(uint256 _newFee) external onlyOwner {
        require(_newFee <= 500, "Fee too high"); // Max 5%
        remittanceFee = _newFee;
    }
    
    function updateBillPaymentFee(uint256 _newFee) external onlyOwner {
        require(_newFee <= 500, "Fee too high"); // Max 5%
        billPaymentFee = _newFee;
    }
    
    // Update fee collector
    function updateFeeCollector(address _newCollector) external onlyOwner {
        require(_newCollector != address(0), "Invalid address");
        feeCollector = _newCollector;
    }
    
    // Emergency functions
    function pause() public onlyOwner {
        _pause();
    }
    
    function unpause() public onlyOwner {
        _unpause();
    }
    
    // Get total number of transactions
    function getTotalTransactions() external view returns (uint256) {
        return transactions.length;
    }
    
    // Check if token is supported
    function isTokenSupported(address _token) external view returns (bool) {
        return supportedTokens[_token];
    }
}
