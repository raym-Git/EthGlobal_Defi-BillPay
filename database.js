
const { Pool } = require('pg');

class DatabaseManager {
    constructor() {
        // Use connection pooling for better performance
        const databaseUrl = process.env.DATABASE_URL;
        const poolUrl = databaseUrl ? databaseUrl.replace('.us-east-2', '-pooler.us-east-2') : null;
        
        this.pool = new Pool({
            connectionString: poolUrl || databaseUrl,
            max: 10,
            ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false
        });
    }

    async initializeTables() {
        const client = await this.pool.connect();
        try {
            // Users table for migrant worker profiles
            await client.query(`
                CREATE TABLE IF NOT EXISTS users (
                    id SERIAL PRIMARY KEY,
                    wallet_address VARCHAR(42) UNIQUE NOT NULL,
                    phone_number VARCHAR(20) UNIQUE,
                    first_name VARCHAR(100),
                    last_name VARCHAR(100),
                    home_country VARCHAR(3),
                    verification_status VARCHAR(20) DEFAULT 'pending',
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
                )
            `);

            // Transactions table
            await client.query(`
                CREATE TABLE IF NOT EXISTS transactions (
                    id SERIAL PRIMARY KEY,
                    tx_hash VARCHAR(66),
                    from_address VARCHAR(42) NOT NULL,
                    to_address VARCHAR(42),
                    to_phone VARCHAR(20),
                    amount DECIMAL(20, 8) NOT NULL,
                    currency VARCHAR(10) NOT NULL,
                    transaction_type VARCHAR(20) NOT NULL,
                    purpose VARCHAR(200),
                    status VARCHAR(20) DEFAULT 'pending',
                    blockchain_confirmed BOOLEAN DEFAULT false,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    FOREIGN KEY (from_address) REFERENCES users(wallet_address)
                )
            `);

            // Bill payment requests table
            await client.query(`
                CREATE TABLE IF NOT EXISTS bill_payment_requests (
                    id SERIAL PRIMARY KEY,
                    requester_phone VARCHAR(20) NOT NULL,
                    payer_phone VARCHAR(20) NOT NULL,
                    amount DECIMAL(10, 2) NOT NULL,
                    currency VARCHAR(10) DEFAULT 'USDC',
                    bill_type VARCHAR(50),
                    provider VARCHAR(100),
                    due_date DATE,
                    urgency VARCHAR(10) DEFAULT 'medium',
                    status VARCHAR(20) DEFAULT 'pending',
                    bill_image_url VARCHAR(500),
                    ocr_confidence INTEGER,
                    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    paid_at TIMESTAMP,
                    payment_tx_id INTEGER REFERENCES transactions(id)
                )
            `);

            // Balances table for caching
            await client.query(`
                CREATE TABLE IF NOT EXISTS user_balances (
                    id SERIAL PRIMARY KEY,
                    wallet_address VARCHAR(42) NOT NULL,
                    currency VARCHAR(10) NOT NULL,
                    balance DECIMAL(20, 8) NOT NULL DEFAULT 0,
                    last_updated TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                    UNIQUE(wallet_address, currency),
                    FOREIGN KEY (wallet_address) REFERENCES users(wallet_address)
                )
            `);

            // Create indexes for better performance
            await client.query(`
                CREATE INDEX IF NOT EXISTS idx_transactions_from_address ON transactions(from_address);
                CREATE INDEX IF NOT EXISTS idx_transactions_created_at ON transactions(created_at);
                CREATE INDEX IF NOT EXISTS idx_bill_requests_payer_phone ON bill_payment_requests(payer_phone);
                CREATE INDEX IF NOT EXISTS idx_bill_requests_status ON bill_payment_requests(status);
            `);

            console.log('Database tables initialized successfully');
        } finally {
            client.release();
        }
    }

    // User management
    async createUser(userData) {
        const client = await this.pool.connect();
        try {
            const result = await client.query(
                `INSERT INTO users (wallet_address, phone_number, first_name, last_name, home_country)
                 VALUES ($1, $2, $3, $4, $5)
                 ON CONFLICT (wallet_address) DO UPDATE SET
                 phone_number = EXCLUDED.phone_number,
                 first_name = EXCLUDED.first_name,
                 last_name = EXCLUDED.last_name,
                 home_country = EXCLUDED.home_country,
                 updated_at = CURRENT_TIMESTAMP
                 RETURNING *`,
                [userData.walletAddress, userData.phoneNumber, userData.firstName, userData.lastName, userData.homeCountry]
            );
            return result.rows[0];
        } finally {
            client.release();
        }
    }

    async getUserByWallet(walletAddress) {
        const client = await this.pool.connect();
        try {
            const result = await client.query(
                'SELECT * FROM users WHERE wallet_address = $1',
                [walletAddress]
            );
            return result.rows[0];
        } finally {
            client.release();
        }
    }

    // Transaction management
    async recordTransaction(transactionData) {
        const client = await this.pool.connect();
        try {
            const result = await client.query(
                `INSERT INTO transactions (tx_hash, from_address, to_address, to_phone, amount, currency, transaction_type, purpose, status)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
                 RETURNING *`,
                [
                    transactionData.txHash,
                    transactionData.fromAddress,
                    transactionData.toAddress,
                    transactionData.toPhone,
                    transactionData.amount,
                    transactionData.currency,
                    transactionData.transactionType,
                    transactionData.purpose,
                    transactionData.status || 'pending'
                ]
            );
            return result.rows[0];
        } finally {
            client.release();
        }
    }

    async getTransactionHistory(walletAddress, limit = 50) {
        const client = await this.pool.connect();
        try {
            const result = await client.query(
                `SELECT * FROM transactions 
                 WHERE from_address = $1 OR to_address = $1
                 ORDER BY created_at DESC 
                 LIMIT $2`,
                [walletAddress, limit]
            );
            return result.rows;
        } finally {
            client.release();
        }
    }

    // Bill payment requests
    async createBillPaymentRequest(requestData) {
        const client = await this.pool.connect();
        try {
            const result = await client.query(
                `INSERT INTO bill_payment_requests 
                 (requester_phone, payer_phone, amount, currency, bill_type, provider, due_date, urgency, bill_image_url, ocr_confidence)
                 VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
                 RETURNING *`,
                [
                    requestData.requesterPhone,
                    requestData.payerPhone,
                    requestData.amount,
                    requestData.currency || 'USDC',
                    requestData.billType,
                    requestData.provider,
                    requestData.dueDate,
                    requestData.urgency || 'medium',
                    requestData.billImageUrl,
                    requestData.ocrConfidence
                ]
            );
            return result.rows[0];
        } finally {
            client.release();
        }
    }

    async getPendingBillRequests(payerPhone) {
        const client = await this.pool.connect();
        try {
            const result = await client.query(
                `SELECT * FROM bill_payment_requests 
                 WHERE payer_phone = $1 AND status = 'pending'
                 ORDER BY urgency DESC, due_date ASC`,
                [payerPhone]
            );
            return result.rows;
        } finally {
            client.release();
        }
    }

    async updateBillRequestStatus(requestId, status, paymentTxId = null) {
        const client = await this.pool.connect();
        try {
            const result = await client.query(
                `UPDATE bill_payment_requests 
                 SET status = $2, paid_at = $3, payment_tx_id = $4
                 WHERE id = $1
                 RETURNING *`,
                [requestId, status, status === 'paid' ? new Date() : null, paymentTxId]
            );
            return result.rows[0];
        } finally {
            client.release();
        }
    }

    // Balance management
    async updateUserBalance(walletAddress, currency, balance) {
        const client = await this.pool.connect();
        try {
            const result = await client.query(
                `INSERT INTO user_balances (wallet_address, currency, balance)
                 VALUES ($1, $2, $3)
                 ON CONFLICT (wallet_address, currency) DO UPDATE SET
                 balance = EXCLUDED.balance,
                 last_updated = CURRENT_TIMESTAMP
                 RETURNING *`,
                [walletAddress, currency, balance]
            );
            return result.rows[0];
        } finally {
            client.release();
        }
    }

    async getUserBalances(walletAddress) {
        const client = await this.pool.connect();
        try {
            const result = await client.query(
                'SELECT * FROM user_balances WHERE wallet_address = $1',
                [walletAddress]
            );
            return result.rows;
        } finally {
            client.release();
        }
    }

    async close() {
        await this.pool.end();
    }
}

module.exports = DatabaseManager;
