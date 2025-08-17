// KiteRunner Application - Blockchain & Fern Integration
class KiteRunnerApp {
    constructor() {
        this.provider = null;
        this.signer = null;
        this.userAddress = null;
        this.fernAPIKey = null; // Will be loaded from environment
        this.fernBaseURL = 'https://api.fernhq.com/'; // FernHQ API URL
        this.fernClient = null;

        // Contract addresses for different networks
        this.contracts = {
            // Sepolia testnet contracts
            sepolia: {
                USDC: '0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238',
                PYUSD: '0x6c3ea9036406852006290770BEdFcAbA0e23A0e8',
                SepoliaETH: 'native'
            },
            // Ethereum mainnet contracts
            mainnet: {
                USDC: '0xA0b86a33E6Fe17C9E4F0103CACa2E1F4D8b2afA9', // Actual USDC on mainnet
                PYUSD: '0x6c3ea9036406852006290770BEdFcAbA0e23A0e8', // Actual PYUSD on mainnet
                ETH: 'native'
            }
        };

        // Network configurations
        this.networks = {
            sepolia: {
                chainId: '0xaa36a7', // 11155111 in hex
                chainName: 'Sepolia Test Network',
                nativeCurrency: {
                    name: 'SepoliaETH',
                    symbol: 'ETH',
                    decimals: 18
                },
                rpcUrls: ['https://sepolia.infura.io/v3/'],
                blockExplorerUrls: ['https://sepolia.etherscan.io/']
            },
            mainnet: {
                chainId: '0x1', // 1 in hex
                chainName: 'Ethereum Mainnet',
                nativeCurrency: {
                    name: 'ETH',
                    symbol: 'ETH',
                    decimals: 18
                },
                rpcUrls: ['https://mainnet.infura.io/v3/'],
                blockExplorerUrls: ['https://etherscan.io/']
            }
        };

        this.currentNetwork = 'sepolia'; // Default to sepolia

        this.init();
    }

    async init() {
        // Initialize the app
        this.setupEventListeners();
        await this.checkWalletConnection();
        this.loadFernAPIKey();

        // Initialize Fern client if API key is available
        if (this.fernAPIKey) {
            this.fernClient = new FernAPIClient(this.fernAPIKey, this.fernBaseURL);
        }
    }

    setupEventListeners() {
        // Navigation
        document.querySelectorAll('nav a').forEach(link => {
            link.addEventListener('click', (e) => {
                e.preventDefault();
                const target = e.target.getAttribute('href').substring(1);
                this.showSection(target);
            });
        });

        // Transfer form
        const transferForm = document.getElementById('transfer-form');
        if (transferForm) {
            transferForm.addEventListener('submit', (e) => {
                e.preventDefault();
                this.handleTransfer();
            });
        }
    }

    showSection(sectionId) {
        // Hide all sections
        document.querySelectorAll('main section').forEach(section => {
            section.classList.add('hidden');
        });

        // Show target section
        const targetSection = document.getElementById(sectionId);
        if (targetSection) {
            targetSection.classList.remove('hidden');
        }
    }

    async connectWallet() {
        try {
            console.log('Starting wallet connection...');

            // Check if MetaMask is installed
            if (typeof window.ethereum === 'undefined') {
                this.updateWalletStatus('MetaMask not detected');
                alert('MetaMask is required. Please install it from metamask.io and refresh the page.');
                return;
            }

            this.updateWalletStatus('Connecting wallet...');
            console.log('MetaMask detected, requesting accounts...');

            // Request account access with timeout
            const accounts = await Promise.race([
                window.ethereum.request({ method: 'eth_requestAccounts' }),
                new Promise((_, reject) => 
                    setTimeout(() => reject(new Error('Connection timeout')), 30000)
                )
            ]);

            console.log('Accounts received:', accounts);

            if (!accounts || accounts.length === 0) {
                throw new Error('No accounts returned from wallet');
            }

            // Initialize ethers provider
            this.provider = new ethers.providers.Web3Provider(window.ethereum);
            this.signer = this.provider.getSigner();
            this.userAddress = accounts[0];

            console.log('Provider initialized, user address:', this.userAddress);

            // Detect current network after provider is ready
            await this.detectCurrentNetwork();

            // Set up event listeners
            this.setupWalletEventListeners();

            this.updateWalletStatus(`Connected: ${this.userAddress.substring(0, 6)}...${this.userAddress.substring(38)}`);

            // Load balances and show dashboard
            await this.loadBalances();
            this.showSection('dashboard');
            
            // Initialize network button states with current network
            this.updateNetworkButtonStates();

            console.log('Wallet connection successful');

        } catch (error) {
            console.error('Wallet connection error:', error);

            let errorMessage = 'Connection failed';

            if (error.code === 4001) {
                errorMessage = 'Connection rejected by user';
            } else if (error.code === -32002) {
                errorMessage = 'Connection request pending in MetaMask';
            } else if (error.message.includes('User rejected')) {
                errorMessage = 'Connection rejected by user';
            } else if (error.message.includes('timeout')) {
                errorMessage = 'Connection timeout - please try again';
            } else {
                errorMessage = `Connection failed: ${error.message}`;
            }

            this.updateWalletStatus(errorMessage);
            alert(errorMessage);
        }
    }

    async switchToNetwork(networkName) {
        const network = this.networks[networkName];
        if (!network) {
            throw new Error(`Network ${networkName} not supported`);
        }

        try {
            // Try to switch to the requested network
            await window.ethereum.request({
                method: 'wallet_switchEthereumChain',
                params: [{ chainId: network.chainId }],
            });
            this.currentNetwork = networkName;
            
            // Update UI after successful network switch
            await this.loadBalances();
            this.updateNetworkButtonStates();
            
        } catch (switchError) {
            // If network is not added, add it (only for testnets)
            if (switchError.code === 4902 && networkName === 'sepolia') {
                try {
                    await window.ethereum.request({
                        method: 'wallet_addEthereumChain',
                        params: [network],
                    });
                    this.currentNetwork = networkName;
                    
                    // Update UI after successful network addition
                    await this.loadBalances();
                    this.updateNetworkButtonStates();
                    
                } catch (addError) {
                    console.error(`Failed to add ${networkName} network:`, addError);
                    throw new Error(`Please add ${networkName} network to MetaMask`);
                }
            } else {
                console.error(`Failed to switch to ${networkName}:`, switchError);
                throw new Error(`Please switch to ${networkName} network in MetaMask`);
            }
        }
    }

    async switchToSepolia() {
        try {
            await this.switchToNetwork('sepolia');
        } catch (error) {
            alert(error.message);
        }
    }

    async switchToMainnet() {
        try {
            await this.switchToNetwork('mainnet');
        } catch (error) {
            alert(error.message);
        }
    }

    async detectCurrentNetwork() {
        try {
            // Use ethereum directly if provider is not ready
            let chainId;
            if (this.provider) {
                const network = await this.provider.getNetwork();
                chainId = network.chainId;
                console.log('Current network via provider:', network);
            } else if (window.ethereum) {
                chainId = parseInt(await window.ethereum.request({ method: 'eth_chainId' }), 16);
                console.log('Current network via ethereum:', chainId);
            } else {
                console.warn('No ethereum provider available');
                this.currentNetwork = 'sepolia';
                return;
            }
            
            if (chainId === 1) {
                this.currentNetwork = 'mainnet';
            } else if (chainId === 11155111) {
                this.currentNetwork = 'sepolia';
            } else {
                console.warn(`Unknown network chainId: ${chainId}, defaulting to sepolia`);
                this.currentNetwork = 'sepolia';
            }
            
            console.log('Set current network to:', this.currentNetwork);
        } catch (error) {
            console.error('Error detecting network:', error);
            this.currentNetwork = 'sepolia';
        }
    }

    setupWalletEventListeners() {
        if (!window.ethereum) return;

        // Remove existing listeners
        window.ethereum.removeAllListeners('accountsChanged');
        window.ethereum.removeAllListeners('chainChanged');

        // Add new listeners
        window.ethereum.on('accountsChanged', (accounts) => {
            console.log('Accounts changed:', accounts);
            if (!accounts || accounts.length === 0) {
                this.disconnectWallet();
            } else {
                this.userAddress = accounts[0];
                this.updateWalletStatus(`Connected: ${this.userAddress.substring(0, 6)}...${this.userAddress.substring(38)}`);
                this.loadBalances();
            }
        });

        window.ethereum.on('chainChanged', async (chainId) => {
            console.log('Network changed:', chainId);
            await this.detectCurrentNetwork();
            await this.loadBalances();
        });
    }

    disconnectWallet() {
        // Clean up wallet event listeners
        if (window.ethereum) {
            window.ethereum.removeAllListeners('accountsChanged');
            window.ethereum.removeAllListeners('chainChanged');
        }

        // Reset wallet state
        this.provider = null;
        this.signer = null;
        this.userAddress = null;

        // Update UI
        this.updateWalletStatus('Wallet disconnected');

        // Clear any cached data
        this.clearDashboardData();

        // Return to home page
        this.showSection('home');

        console.log('Wallet disconnected successfully');
    }

    clearDashboardData() {
        // Reset balance displays
        document.getElementById('total-balance').textContent = '$0.00';
        document.getElementById('usdc-balance').textContent = '$0.00';
        document.getElementById('pyusd-balance').textContent = '$0.00';
        document.getElementById('eth-balance').textContent = '0.0000 SepoliaETH';

        // Clear transaction list
        const transactionList = document.getElementById('transaction-list');
        if (transactionList) {
            transactionList.innerHTML = '<p>Connect wallet to view transactions</p>';
        }
    }

    async checkWalletConnection() {
        try {
            if (typeof window.ethereum !== 'undefined') {
                const accounts = await window.ethereum.request({ method: 'eth_accounts' });
                if (accounts && accounts.length > 0) {
                    this.provider = new ethers.providers.Web3Provider(window.ethereum);
                    this.signer = this.provider.getSigner();
                    this.userAddress = accounts[0];

                    // Detect network after provider is ready
                    await this.detectCurrentNetwork();

                    this.setupWalletEventListeners();
                    this.updateWalletStatus(`Connected: ${this.userAddress.substring(0, 6)}...${this.userAddress.substring(38)}`);
                    await this.loadBalances();
                } else {
                    this.updateWalletStatus('Wallet not connected');
                }
            } else {
                this.updateWalletStatus('MetaMask not installed');
            }
        } catch (error) {
            console.error('Error checking wallet connection:', error);
            this.updateWalletStatus('Error checking wallet connection');
        }
    }

    updateWalletStatus(message) {
        const statusElement = document.getElementById('wallet-status');
        if (statusElement) {
            statusElement.textContent = message;
        }
    }

    async loadBalances() {
        try {
            if (!this.provider || !this.userAddress) {
                console.log('Provider or user address not available for balance loading');
                return;
            }

            // Detect current network first
            await this.detectCurrentNetwork();
            
            console.log(`Loading balances for network: ${this.currentNetwork}`);
            
            // Get balances for current network
            const ethBalance = await this.getETHBalance();
            const ethLabel = this.currentNetwork === 'mainnet' ? 'ETH' : 'SepoliaETH';
            const networkLabel = this.currentNetwork === 'mainnet' ? 'Mainnet' : 'Sepolia Testnet';
            
            console.log(`${ethLabel} balance: ${ethBalance}`);
            
            // Always show ETH balance
            document.getElementById('eth-balance').textContent = `${ethBalance.toFixed(6)} ${ethLabel}`;

            if (this.currentNetwork === 'mainnet') {
                // On mainnet, show USDC and PYUSD balances
                let usdcBalance = 0;
                let pyusdBalance = 0;
                
                try {
                    usdcBalance = await this.getTokenBalance('USDC');
                } catch (error) {
                    console.log(`USDC contract error on ${this.currentNetwork}:`, error.message);
                }
                
                try {
                    pyusdBalance = await this.getTokenBalance('PYUSD');
                } catch (error) {
                    console.log(`PYUSD contract error on ${this.currentNetwork}:`, error.message);
                }

                // Show all balances on mainnet
                document.getElementById('usdc-balance').textContent = `${usdcBalance.toFixed(6)} USDC (${networkLabel})`;
                document.getElementById('pyusd-balance').textContent = `${pyusdBalance.toFixed(6)} PYUSD (${networkLabel})`;
                document.getElementById('total-balance').textContent = `${ethBalance.toFixed(6)} ${ethLabel} + ${usdcBalance.toFixed(2)} USDC + ${pyusdBalance.toFixed(2)} PYUSD`;
                
                // Show USDC and PYUSD balance containers
                document.querySelector('#usdc-balance').parentElement.style.display = 'block';
                document.querySelector('#pyusd-balance').parentElement.style.display = 'block';
            } else {
                // On Sepolia, only show SepoliaETH balance - hide USDC and PYUSD completely
                document.getElementById('total-balance').textContent = `${ethBalance.toFixed(6)} ${ethLabel}`;
                
                // Hide USDC and PYUSD balance containers entirely
                document.querySelector('#usdc-balance').parentElement.style.display = 'none';
                document.querySelector('#pyusd-balance').parentElement.style.display = 'none';
            }

            // Update network indicator
            this.updateNetworkIndicator();
            
            await this.loadTransactionHistory();

        } catch (error) {
            console.error('Error loading balances:', error);
            // Set default values if balance loading fails
            document.getElementById('total-balance').textContent = 'Error loading balances';
            document.getElementById('usdc-balance').textContent = '0 USDC';
            document.getElementById('pyusd-balance').textContent = '0 PYUSD';
            document.getElementById('eth-balance').textContent = '0 ETH';
        }
    }

    updateNetworkIndicator() {
        const networkName = this.currentNetwork === 'mainnet' ? 'Ethereum Mainnet' : 'Sepolia Testnet';
        const networkColor = this.currentNetwork === 'mainnet' ? '#27AE60' : '#F39C12';
        
        // Update wallet status to include network
        const currentStatus = document.getElementById('wallet-status').textContent;
        if (currentStatus.includes('Connected')) {
            this.updateWalletStatus(`${currentStatus} | ${networkName}`);
        }

        // Update network button active states
        this.updateNetworkButtonStates();

        // Update currency dropdown options based on network
        this.updateCurrencyOptions();
    }

    updateNetworkButtonStates() {
        // Dashboard buttons
        const mainnetBtn = document.getElementById('mainnet-btn');
        const sepoliaBtn = document.getElementById('sepolia-btn');
        
        // Transfer page buttons
        const transferMainnetBtn = document.getElementById('transfer-mainnet-btn');
        const transferSepoliaBtn = document.getElementById('transfer-sepolia-btn');

        // Update dashboard buttons
        if (mainnetBtn && sepoliaBtn) {
            // Remove all state classes from both buttons
            mainnetBtn.classList.remove('active', 'inactive');
            sepoliaBtn.classList.remove('active', 'inactive');

            // Set button states based on current network
            if (this.currentNetwork === 'mainnet') {
                mainnetBtn.classList.add('active');
                sepoliaBtn.classList.add('inactive');
                mainnetBtn.textContent = 'EthMainnet';
                sepoliaBtn.textContent = 'Sepolia';
            } else {
                sepoliaBtn.classList.add('active');
                mainnetBtn.classList.add('inactive');
                sepoliaBtn.textContent = 'Sepolia';
                mainnetBtn.textContent = 'EthMainnet';
            }
        }

        // Update transfer page buttons
        if (transferMainnetBtn && transferSepoliaBtn) {
            // Remove all state classes from both buttons
            transferMainnetBtn.classList.remove('active', 'inactive');
            transferSepoliaBtn.classList.remove('active', 'inactive');

            // Set button states based on current network
            if (this.currentNetwork === 'mainnet') {
                transferMainnetBtn.classList.add('active');
                transferSepoliaBtn.classList.add('inactive');
                transferMainnetBtn.textContent = 'EthMainnet';
                transferSepoliaBtn.textContent = 'Sepolia';
            } else {
                transferSepoliaBtn.classList.add('active');
                transferMainnetBtn.classList.add('inactive');
                transferSepoliaBtn.textContent = 'Sepolia';
                transferMainnetBtn.textContent = 'EthMainnet';
            }
        }
    }

    updateCurrencyOptions() {
        const currencySelect = document.getElementById('currency');
        if (!currencySelect) return;

        if (this.currentNetwork === 'mainnet') {
            currencySelect.innerHTML = `
                <option value="ETH">ETH (Mainnet)</option>
                <option value="USDC">USDC</option>
                <option value="PYUSD">PYUSD</option>
            `;
        } else {
            currencySelect.innerHTML = `
                <option value="SepoliaETH">SepoliaETH (Test)</option>
            `;
        }
    }

    async getTokenBalance(tokenSymbol) {
        // ERC-20 ABI for balance checking
        const erc20ABI = [
            "function balanceOf(address owner) view returns (uint256)",
            "function decimals() view returns (uint8)"
        ];

        try {
            const contractAddress = this.contracts[this.currentNetwork][tokenSymbol];
            if (!contractAddress || contractAddress === 'native') {
                return 0;
            }

            const contract = new ethers.Contract(contractAddress, erc20ABI, this.provider);
            const balance = await contract.balanceOf(this.userAddress);
            const decimals = await contract.decimals();

            return parseFloat(ethers.utils.formatUnits(balance, decimals));
        } catch (error) {
            console.error(`Error getting ${tokenSymbol} balance on ${this.currentNetwork}:`, error);
            return 0;
        }
    }

    async getETHBalance() {
        try {
            if (!this.provider || !this.userAddress) {
                console.log('Provider or user address not available');
                return 0;
            }

            const balance = await this.provider.getBalance(this.userAddress);
            const ethBalance = parseFloat(ethers.utils.formatEther(balance));
            
            try {
                const network = await this.provider.getNetwork();
                const ethType = network.chainId === 1 ? 'Mainnet ETH' : 'Sepolia ETH';
                console.log(`${ethType} balance: ${ethBalance} ETH`);
                console.log(`Connected to network: ${network.name} (chainId: ${network.chainId})`);
            } catch (networkError) {
                console.log(`Current network (${this.currentNetwork}) ETH balance: ${ethBalance} ETH`);
            }
            
            return ethBalance;
        } catch (error) {
            console.error(`Error getting ETH balance on ${this.currentNetwork}:`, error);
            return 0;
        }
    }

    async handleTransfer() {
        const recipient = document.getElementById('recipient').value;
        const amount = parseFloat(document.getElementById('amount').value);
        const currency = document.getElementById('currency').value;
        const purpose = document.getElementById('purpose').value;

        try {
            // Validate inputs
            if (!recipient || !amount || amount <= 0) {
                alert('Please enter valid recipient and amount');
                return;
            }

            // Verify we're on Sepolia network
            const network = await this.provider.getNetwork();
            if (network.chainId !== 11155111) {
                alert('Please switch to Sepolia testnet in MetaMask to use test coins');
                await this.switchToSepolia();
                return;
            }

            // Check if recipient is a phone number (for Fern integration)
            if (this.isPhoneNumber(recipient)) {
                await this.sendViaFern(recipient, amount, currency, purpose);
            } else {
                await this.sendViaBlockchain(recipient, amount, currency);
            }

        } catch (error) {
            console.error('Transfer error:', error);
            alert('Transfer failed. Please try again.');
        }
    }

    isPhoneNumber(input) {
        const phoneRegex = /^\+?[\d\s\-\(\)]+$/;
        return phoneRegex.test(input) && input.replace(/\D/g, '').length >= 10;
    }

    async sendViaFern(phoneNumber, amount, currency, purpose) {
        try {
            // Integrate with Fern API for phone-based transfers
            const fernResponse = await fetch(`${this.fernBaseURL}/transfer`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${this.fernAPIKey}`
                },
                body: JSON.stringify({
                    recipient_phone: phoneNumber,
                    amount: amount,
                    currency: currency,
                    purpose: purpose,
                    sender_address: this.userAddress
                })
            });

            if (fernResponse.ok) {
                const result = await fernResponse.json();
                alert('Transfer initiated successfully via Fern!');
                this.recordTransaction('fern_transfer', amount, currency, phoneNumber);
                await this.loadBalances();
            } else {
                throw new Error('Fern API error');
            }
        } catch (error) {
            console.error('Fern transfer error:', error);
            alert('Fern transfer failed. Please try blockchain transfer.');
        }
    }

    async sendViaBlockchain(address, amount, currency) {
        try {
            let tx;

            // Verify network and currency compatibility
            const network = await this.provider.getNetwork();
            await this.detectCurrentNetwork();
            
            // Check if currency is compatible with current network
            if (currency === 'ETH' && this.currentNetwork !== 'mainnet') {
                throw new Error('Please switch to Ethereum Mainnet to send ETH');
            }
            if (currency === 'SepoliaETH' && this.currentNetwork !== 'sepolia') {
                throw new Error('Please switch to Sepolia testnet to send SepoliaETH');
            }

            console.log(`Initiating ${currency} transfer of ${amount} to ${address} on ${this.currentNetwork}`);

            if (currency === 'SepoliaETH' || currency === 'ETH') {
                // Check if user has enough Sepolia ETH
                const balance = await this.getETHBalance();
                if (balance < amount) {
                    throw new Error(`Insufficient Sepolia ETH. You have ${balance.toFixed(6)} ETH, but trying to send ${amount} ETH`);
                }

                // Handle native Sepolia ETH transfer
                const transferAmount = ethers.utils.parseEther(amount.toString());
                
                console.log(`Sending ${ethers.utils.formatEther(transferAmount)} Sepolia ETH`);
                
                tx = await this.signer.sendTransaction({
                    to: address,
                    value: transferAmount,
                    gasLimit: 21000 // Standard ETH transfer
                });
            } else {
                // Handle ERC-20 token transfer
                const erc20ABI = [
                    "function transfer(address to, uint256 amount) returns (bool)",
                    "function balanceOf(address owner) view returns (uint256)",
                    "function decimals() view returns (uint8)"
                ];

                const contractAddress = this.contracts[this.currentNetwork][currency];
                if (!contractAddress || contractAddress === 'native') {
                    throw new Error(`${currency} contract not available on ${this.currentNetwork}`);
                }
                
                const contract = new ethers.Contract(contractAddress, erc20ABI, this.signer);
                
                // Get token decimals
                const decimals = await contract.decimals();
                const transferAmount = ethers.utils.parseUnits(amount.toString(), decimals);
                
                // Check token balance
                const tokenBalance = await contract.balanceOf(this.userAddress);
                if (tokenBalance.lt(transferAmount)) {
                    const readableBalance = ethers.utils.formatUnits(tokenBalance, decimals);
                    throw new Error(`Insufficient ${currency}. You have ${readableBalance} ${currency}, but trying to send ${amount} ${currency}`);
                }

                console.log(`Sending ${amount} ${currency} tokens`);
                
                tx = await contract.transfer(address, transferAmount);
            }

            console.log('Transaction sent, waiting for confirmation...');
            const receipt = await tx.wait();
            console.log('Transaction confirmed:', receipt.transactionHash);

            alert(`${currency} transfer successful! Transaction: ${receipt.transactionHash}`);
            this.recordTransaction('blockchain_transfer', amount, currency, address, receipt.transactionHash);
            await this.loadBalances();

        } catch (error) {
            console.error('Blockchain transfer error:', error);
            
            let errorMessage = 'Transfer failed: ';
            if (error.message.includes('Insufficient')) {
                errorMessage = error.message;
            } else if (error.code === 'INSUFFICIENT_FUNDS') {
                errorMessage = 'Insufficient funds for gas fees';
            } else if (error.code === 'USER_REJECTED') {
                errorMessage = 'Transaction rejected by user';
            } else {
                errorMessage += error.message;
            }
            
            alert(errorMessage);
            throw error;
        }
    }

    async recordTransaction(type, amount, currency, recipient, txHash = null) {
        try {
            const transactionData = {
                txHash: txHash,
                fromAddress: this.userAddress,
                toAddress: this.isPhoneNumber(recipient) ? null : recipient,
                toPhone: this.isPhoneNumber(recipient) ? recipient : null,
                amount: amount,
                currency: currency,
                transactionType: type,
                purpose: 'transfer',
                status: 'completed'
            };

            const response = await fetch('/api/transactions', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(transactionData)
            });

            if (!response.ok) {
                throw new Error('Failed to record transaction');
            }

            return await response.json();
        } catch (error) {
            console.error('Error recording transaction:', error);
            // Fallback to localStorage if API fails
            const transactions = JSON.parse(localStorage.getItem('transactions') || '[]');
            transactions.unshift({
                id: Date.now(),
                type: type,
                amount: amount,
                currency: currency,
                recipient: recipient,
                timestamp: new Date().toISOString(),
                status: 'completed'
            });
            localStorage.setItem('transactions', JSON.stringify(transactions));
        }
    }

    async loadTransactionHistory() {
        try {
            const response = await fetch(`/api/transactions/${this.userAddress}`);
            let transactions = [];

            if (response.ok) {
                transactions = await response.json();
            } else {
                // Fallback to localStorage
                transactions = JSON.parse(localStorage.getItem('transactions') || '[]');
            }

            const transactionList = document.getElementById('transaction-list');

            if (transactions.length === 0) {
                transactionList.innerHTML = '<p>No transactions yet</p>';
                return;
            }

            transactionList.innerHTML = transactions.slice(0, 10).map(tx => `
                <div class="transaction-item">
                    <div class="transaction-info">
                        <span class="transaction-type">${(tx.transaction_type || tx.type || '').replace('_', ' ').toUpperCase()}</span>
                        <span class="transaction-amount">-$${tx.amount} ${tx.currency}</span>
                    </div>
                    <div class="transaction-details">
                        <span class="transaction-recipient">${this.formatRecipient(tx.to_phone || tx.to_address || tx.recipient)}</span>
                        <span class="transaction-date">${new Date(tx.created_at || tx.timestamp).toLocaleDateString()}</span>
                    </div>
                </div>
            `).join('');
        } catch (error) {
            console.error('Error loading transaction history:', error);
        }
    }

    formatRecipient(recipient) {
        if (this.isPhoneNumber(recipient)) {
            return `Phone: ${recipient}`;
        }
        return `${recipient.substring(0, 6)}...${recipient.substring(38)}`;
    }

    loadFernAPIKey() {
        // Load FERN API key from environment variables (Replit Secrets)
        this.fernAPIKey = process.env.FERN_API_KEY;
        if (!this.fernAPIKey) {
            console.warn('FERN_API_KEY not found in environment variables');
        }
    }

    generateWalletConnectURI() {
        // Generate a WalletConnect-style URI for mobile wallets
        const uri = `https://${window.location.host}/mobile-connect?ref=${Date.now()}`;
        return uri;
    }

    generateQRCode(text) {
        // Simple QR code generation using QR Server API
        const qrUrl = `https://api.qrserver.com/v1/create-qr-code/?size=200x200&data=${encodeURIComponent(text)}`;
        return qrUrl;
    }

    showMobileLogin() {
        const modal = document.getElementById('mobile-login-modal');
        const qrContainer = document.getElementById('qr-code-container');

        // Generate connection URI
        const connectURI = this.generateWalletConnectURI();
        const qrCodeUrl = this.generateQRCode(connectURI);

        // Display QR code
        qrContainer.innerHTML = `<img src="${qrCodeUrl}" alt="QR Code for Mobile Wallet Connection" />`;

        modal.classList.remove('hidden');

        // Start polling for mobile connection
        this.pollForMobileConnection();
    }

    closeMobileLogin() {
        const modal = document.getElementById('mobile-login-modal');
        modal.classList.add('hidden');
        this.stopPollingMobile = true;
    }

    async pollForMobileConnection() {
        this.stopPollingMobile = false;
        let attempts = 0;
        const maxAttempts = 60; // 1 minute timeout

        const pollInterval = setInterval(async () => {
            attempts++;

            if (this.stopPollingMobile || attempts > maxAttempts) {
                clearInterval(pollInterval);
                return;
            }

            // Check if wallet got connected
            if (typeof window.ethereum !== 'undefined') {
                try {
                    const accounts = await window.ethereum.request({ method: 'eth_accounts' });
                    if (accounts.length > 0) {
                        clearInterval(pollInterval);
                        this.closeMobileLogin();
                        await this.connectWallet();
                    }
                } catch (error) {
                    console.log('Polling for connection...');
                }
            }
        }, 1000);
    }

    showTransferForm() {
        this.showSection('transfer');
        // Update network button states when showing transfer form
        this.updateNetworkButtonStates();
        // Update currency options based on current network
        this.updateCurrencyOptions();
    }

    showTopUpForm() {
        alert('Top-up functionality coming soon! Please use your wallet to add funds.');
    }

    showBillPayForm() {
        alert('Bill payment integration coming soon!');
    }

    showBillScannerForm() {
        this.showSection('bill-scanner');
        this.loadPendingBillRequests();
    }

    async loadPendingBillRequests() {
        try {
            const userPhone = this.getUserPhone();
            if (!userPhone) return;

            const response = await fetch(`/api/bill-requests/${userPhone}`);
            let pendingRequests = [];

            if (response.ok) {
                pendingRequests = await response.json();
            } else {
                // Fallback to localStorage
                const allRequests = JSON.parse(localStorage.getItem('billPaymentRequests') || '[]');
                pendingRequests = allRequests.filter(req => req.payerPhone === userPhone && req.status === 'pending');
            }

            this.displayPendingRequests(pendingRequests);
        } catch (error) {
            console.error('Error loading pending bill requests:', error);
        }
    }

    getUserPhone() {
        // Get user's phone number from profile or localStorage
        return localStorage.getItem('userPhone') || null;
    }

    displayPendingRequests(requests) {
        const requestsList = document.getElementById('requests-list');

        if (requests.length === 0) {
            requestsList.innerHTML = '<p>No pending requests</p>';
            return;
        }

        requestsList.innerHTML = requests.map(request => `
            <div class="request-item urgency-${request.urgency}">
                <div class="request-header">
                    <span class="request-amount">$${request.amount}</span>
                    <span class="request-urgency">${request.urgency.toUpperCase()}</span>
                </div>
                <div class="request-details">
                    <p><strong>Bill Type:</strong> ${request.billInfo.billType}</p>
                    <p><strong>Provider:</strong> ${request.billInfo.provider || 'Unknown'}</p>
                    <p><strong>Due Date:</strong> ${request.dueDate ? new Date(request.dueDate).toLocaleDateString() : 'Unknown'}</p>
                    <p><strong>From:</strong> ${request.requesterPhone || 'Family Member'}</p>
                </div>
                <div class="request-actions">
                    <button class="pay-btn" onclick="payBillRequest('${request.id}')">Pay Bill</button>
                    <button class="reject-btn" onclick="rejectBillRequest('${request.id}')">Reject</button>
                </div>
            </div>
        `).join('');
    }

    async payBillRequest(requestId) {
        try {
            const requests = JSON.parse(localStorage.getItem('billPaymentRequests') || '[]');
            const request = requests.find(req => req.id === requestId);

            if (!request) {
                alert('Request not found');
                return;
            }

            // Simulate payment processing
            const confirmation = confirm(`Pay $${request.amount} for ${request.billInfo.billType} bill?`);
            if (!confirmation) return;

            // Update request status
            request.status = 'paid';
            request.paidAt = new Date().toISOString();

            const index = requests.findIndex(req => req.id === requestId);
            requests[index] = request;
            localStorage.setItem('billPaymentRequests', JSON.stringify(requests));

            // Record transaction
            this.recordTransaction('bill_payment', request.amount, 'USDC', request.requesterPhone);

            alert('Bill payment successful!');
            this.loadPendingBillRequests();
            await this.loadBalances();

        } catch (error) {
            console.error('Bill payment error:', error);
            alert('Payment failed. Please try again.');
        }
    }

    rejectBillRequest(requestId) {
        const requests = JSON.parse(localStorage.getItem('billPaymentRequests') || '[]');
        const index = requests.findIndex(req => req.id === requestId);

        if (index !== -1) {
            requests[index].status = 'rejected';
            localStorage.setItem('billPaymentRequests', JSON.stringify(requests));
            this.loadPendingBillRequests();
        }
    }
}

// Global functions for UI interaction
function connectWallet() {
    app.connectWallet();
}

function goToLandingPage() {
    // Hide all sections
    const sections = ['dashboard', 'transfer', 'bill-scanner'];
    sections.forEach(section => {
        const element = document.getElementById(section);
        if (element) {
            element.classList.add('hidden');
        }
    });

    // Show the home/hero section
    const homeSection = document.getElementById('home');
    if (homeSection) {
        homeSection.classList.remove('hidden');
    }

    // Scroll to top
    window.scrollTo({ top: 0, behavior: 'smooth' });
}

function showMobileLogin() {
    app.showMobileLogin();
}

function closeMobileLogin() {
    app.closeMobileLogin();
}

function showTransferForm() {
    app.showTransferForm();
}

function showTopUpForm() {
    app.showTopUpForm();
}

function showBillPayForm() {
    app.showBillPayForm();
}

function showBillScannerForm() {
    app.showBillScannerForm();
}

function disconnectWallet() {
    app.disconnectWallet();
}

function switchToMainnet() {
    app.switchToMainnet();
}

function switchToSepolia() {
    app.switchToSepolia();
}

// Bill scanner global functions
let billScanner = null;

async function startBillScanning() {
    try {
        if (!billScanner) {
            billScanner = new BillScanner();
        }

        await billScanner.initializeCamera();
        document.getElementById('start-camera').disabled = true;
        document.getElementById('capture-bill').disabled = false;
    } catch (error) {
        alert('Camera access failed: ' + error.message);
    }
}

async function captureBill() {
    try {
        const imageData = billScanner.captureImage();
        await processBillImage(imageData);
    } catch (error) {
        alert('Failed to capture bill: ' + error.message);
    }
}

async function uploadBillImage(event) {
    const file = event.target.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async function(e) {
        await processBillImage(e.target.result);
    };
    reader.readAsDataURL(file);
}

async function processBillImage(imageData) {
    try {
        if (!billScanner) {
            billScanner = new BillScanner();
        }

        // Show loading state
        document.getElementById('bill-info').classList.add('hidden');
        document.getElementById('scanned-amount').textContent = 'Processing...';

        const ocrText = await billScanner.processImageOCR(imageData);
        const billInfo = billScanner.extractBillInfo(ocrText);

        // Display results
        displayBillInfo(billInfo);

    } catch (error) {
        alert('Failed to process bill image: ' + error.message);
    }
}

function displayBillInfo(billInfo) {
    document.getElementById('scanned-amount').textContent = billInfo.amount ? `$${billInfo.amount}` : 'Not detected';
    document.getElementById('scanned-due-date').textContent = billInfo.dueDate ? billInfo.dueDate.toLocaleDateString() : 'Not detected';
    document.getElementById('scanned-bill-type').textContent = billInfo.billType || 'Unknown';
    document.getElementById('scanned-provider').textContent = billInfo.provider || 'Not detected';
    document.getElementById('scan-confidence').textContent = `${billInfo.confidence}%`;

    document.getElementById('bill-info').classList.remove('hidden');

    if (billInfo.amount && billInfo.confidence > 50) {
        document.getElementById('family-member-section').classList.remove('hidden');
    }
}

async function sendBillPaymentRequest() {
    try {
        const familyPhone = document.getElementById('family-phone').value;
        if (!familyPhone) {
            alert('Please enter family member phone number');
            return;
        }

        const billInfo = {
            amount: parseFloat(document.getElementById('scanned-amount').textContent.replace('$', '')),
            dueDate: new Date(document.getElementById('scanned-due-date').textContent),
            billType: document.getElementById('scanned-bill-type').textContent,
            provider: document.getElementById('scanned-provider').textContent
        };

        const paymentRequest = await billScanner.createPaymentRequest(billInfo, familyPhone);
        await billScanner.notifyFamilyMember(paymentRequest);

        alert('Payment request sent successfully!');

        // Reset form
        document.getElementById('family-phone').value = '';
        document.getElementById('bill-info').classList.add('hidden');
        document.getElementById('family-member-section').classList.add('hidden');

    } catch (error) {
        alert('Failed to send payment request: ' + error.message);
    }
}

function payBillRequest(requestId) {
    app.payBillRequest(requestId);
}

function rejectBillRequest(requestId) {
    app.rejectBillRequest(requestId);
}

// Initialize the app when the page loads
let app;
document.addEventListener('DOMContentLoaded', () => {
    // Wait for MetaMask to fully inject
    const initApp = () => {
        if (typeof window.ethereum !== 'undefined') {
            app = new KiteRunnerApp();
        } else {
            // If MetaMask isn't detected, still initialize the app
            setTimeout(() => {
                app = new KiteRunnerApp();
            }, 500);
        }
    };

    // Try immediate initialization, then fallback
    setTimeout(initApp, 100);
});