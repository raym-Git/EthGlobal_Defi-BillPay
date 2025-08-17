const DatabaseManager = require('./database.js');
const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

class APIServer {
    constructor() {
        this.app = express();
        this.db = new DatabaseManager();
        this.setupMiddleware();
        this.setupRoutes();
    }

    setupMiddleware() {
        this.app.use(cors());
        this.app.use(express.json());
        this.app.use(express.static('.'));
    }

    setupRoutes() {
        // User routes
        this.app.post('/api/users', async (req, res) => {
            try {
                const user = await this.db.createUser(req.body);
                res.json(user);
            } catch (error) {
                console.error('Error creating user:', error);
                res.status(500).json({ error: 'Failed to create user' });
            }
        });

        this.app.get('/api/users/:walletAddress', async (req, res) => {
            try {
                const user = await this.db.getUserByWallet(req.params.walletAddress);
                if (user) {
                    res.json(user);
                } else {
                    res.status(404).json({ error: 'User not found' });
                }
            } catch (error) {
                console.error('Error getting user:', error);
                res.status(500).json({ error: 'Failed to get user' });
            }
        });

        // Transaction routes
        this.app.post('/api/transactions', async (req, res) => {
            try {
                const transaction = await this.db.recordTransaction(req.body);
                res.json(transaction);
            } catch (error) {
                console.error('Error recording transaction:', error);
                res.status(500).json({ error: 'Failed to record transaction' });
            }
        });

        this.app.get('/api/transactions/:walletAddress', async (req, res) => {
            try {
                const limit = parseInt(req.query.limit) || 50;
                const transactions = await this.db.getTransactionHistory(req.params.walletAddress, limit);
                res.json(transactions);
            } catch (error) {
                console.error('Error getting transactions:', error);
                res.status(500).json({ error: 'Failed to get transactions' });
            }
        });

        // Bill payment routes
        this.app.post('/api/bill-requests', async (req, res) => {
            try {
                const request = await this.db.createBillPaymentRequest(req.body);
                res.json(request);
            } catch (error) {
                console.error('Error creating bill request:', error);
                res.status(500).json({ error: 'Failed to create bill request' });
            }
        });

        this.app.get('/api/bill-requests/:phone', async (req, res) => {
            try {
                const requests = await this.db.getPendingBillRequests(req.params.phone);
                res.json(requests);
            } catch (error) {
                console.error('Error getting bill requests:', error);
                res.status(500).json({ error: 'Failed to get bill requests' });
            }
        });

        this.app.put('/api/bill-requests/:id', async (req, res) => {
            try {
                const { status, paymentTxId } = req.body;
                const request = await this.db.updateBillRequestStatus(req.params.id, status, paymentTxId);
                res.json(request);
            } catch (error) {
                console.error('Error updating bill request:', error);
                res.status(500).json({ error: 'Failed to update bill request' });
            }
        });

        // Balance routes
        this.app.post('/api/balances', async (req, res) => {
            try {
                const { walletAddress, currency, balance } = req.body;
                const result = await this.db.updateUserBalance(walletAddress, currency, balance);
                res.json(result);
            } catch (error) {
                console.error('Error updating balance:', error);
                res.status(500).json({ error: 'Failed to update balance' });
            }
        });

        this.app.get('/api/balances/:walletAddress', async (req, res) => {
            try {
                const balances = await this.db.getUserBalances(req.params.walletAddress);
                res.json(balances);
            } catch (error) {
                console.error('Error getting balances:', error);
                res.status(500).json({ error: 'Failed to get balances' });
            }
        });

        // Serve source code for viewing (for Fern mentors)
        this.app.get('/source/:filename', (req, res) => {
            const filename = req.params.filename;
            // Be cautious about which files are exposed. Only expose necessary files.
            const allowedFiles = ['app.js', 'fern-integration.js', 'index.html', 'package.json', 'database.js'];

            if (!allowedFiles.includes(filename)) {
                return res.status(404).send('File not found or access denied');
            }

            try {
                // Construct the full path to the file relative to the current directory
                const filePath = path.join(__dirname, filename);
                const content = fs.readFileSync(filePath, 'utf8');

                // Set content type based on file extension for better browser rendering
                let contentType = 'text/plain';
                if (filename.endsWith('.js')) contentType = 'application/javascript';
                if (filename.endsWith('.html')) contentType = 'text/html';
                if (filename.endsWith('.json')) contentType = 'application/json';
                if (filename.endsWith('.css')) contentType = 'text/css';

                res.set('Content-Type', contentType);
                res.send(content);
            } catch (error) {
                console.error(`Error serving file ${filename}:`, error);
                res.status(404).send('File not found');
            }
        });
    }

    async start(port = 5000) {
        try {
            await this.db.initializeTables();

            this.app.listen(port, '0.0.0.0', () => {
                console.log(`KiteRunner API server running on port ${port}`);
            });
        } catch (error) {
            console.error('Failed to start server:', error);
        }
    }
}

// Start the server if this file is run directly
if (require.main === module) {
    const server = new APIServer();
    server.start();
}

module.exports = APIServer;