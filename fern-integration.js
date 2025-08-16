
// Fern API Integration for KiteRunner
class FernAPIClient {
    constructor(apiKey = null, baseURL = 'https://api.fernhq.com/') {
        this.apiKey = apiKey || process.env.FERN_API_KEY;
        this.baseURL = baseURL;
        this.headers = {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${this.apiKey}`,
            'X-Client': 'KiteRunner-v1.0'
        };
    }

    // Initialize user with Fern
    async createUser(userData) {
        try {
            const response = await fetch(`${this.baseURL}/users`, {
                method: 'POST',
                headers: this.headers,
                body: JSON.stringify({
                    phone_number: userData.phoneNumber,
                    country_code: userData.countryCode,
                    first_name: userData.firstName,
                    last_name: userData.lastName,
                    wallet_address: userData.walletAddress,
                    verification_status: 'pending'
                })
            });

            if (!response.ok) {
                throw new Error(`Fern API error: ${response.status}`);
            }

            return await response.json();
        } catch (error) {
            console.error('Error creating Fern user:', error);
            throw error;
        }
    }

    // Send money via Fern (off-chain)
    async sendMoney(transferData) {
        try {
            const response = await fetch(`${this.baseURL}/transfers`, {
                method: 'POST',
                headers: this.headers,
                body: JSON.stringify({
                    sender_phone: transferData.senderPhone,
                    recipient_phone: transferData.recipientPhone,
                    amount: transferData.amount,
                    currency: transferData.currency,
                    purpose: transferData.purpose,
                    blockchain_fallback: true,
                    sender_wallet: transferData.senderWallet
                })
            });

            if (!response.ok) {
                throw new Error(`Fern transfer error: ${response.status}`);
            }

            return await response.json();
        } catch (error) {
            console.error('Error sending money via Fern:', error);
            throw error;
        }
    }

    // Get user balance from Fern
    async getUserBalance(phoneNumber) {
        try {
            const response = await fetch(`${this.baseURL}/users/${phoneNumber}/balance`, {
                method: 'GET',
                headers: this.headers
            });

            if (!response.ok) {
                throw new Error(`Fern balance error: ${response.status}`);
            }

            return await response.json();
        } catch (error) {
            console.error('Error getting Fern balance:', error);
            throw error;
        }
    }

    // Get transaction history from Fern
    async getTransactionHistory(phoneNumber, limit = 50) {
        try {
            const response = await fetch(`${this.baseURL}/users/${phoneNumber}/transactions?limit=${limit}`, {
                method: 'GET',
                headers: this.headers
            });

            if (!response.ok) {
                throw new Error(`Fern transactions error: ${response.status}`);
            }

            return await response.json();
        } catch (error) {
            console.error('Error getting Fern transactions:', error);
            throw error;
        }
    }

    // Verify phone number with Fern
    async verifyPhoneNumber(phoneNumber, verificationCode) {
        try {
            const response = await fetch(`${this.baseURL}/verification/verify`, {
                method: 'POST',
                headers: this.headers,
                body: JSON.stringify({
                    phone_number: phoneNumber,
                    verification_code: verificationCode
                })
            });

            if (!response.ok) {
                throw new Error(`Fern verification error: ${response.status}`);
            }

            return await response.json();
        } catch (error) {
            console.error('Error verifying phone number:', error);
            throw error;
        }
    }

    // Request phone number verification
    async requestVerification(phoneNumber) {
        try {
            const response = await fetch(`${this.baseURL}/verification/request`, {
                method: 'POST',
                headers: this.headers,
                body: JSON.stringify({
                    phone_number: phoneNumber,
                    method: 'sms'
                })
            });

            if (!response.ok) {
                throw new Error(`Fern verification request error: ${response.status}`);
            }

            return await response.json();
        } catch (error) {
            console.error('Error requesting verification:', error);
            throw error;
        }
    }

    // Cash out to mobile money or bank
    async cashOut(cashOutData) {
        try {
            const response = await fetch(`${this.baseURL}/cashout`, {
                method: 'POST',
                headers: this.headers,
                body: JSON.stringify({
                    user_phone: cashOutData.userPhone,
                    amount: cashOutData.amount,
                    currency: cashOutData.currency,
                    method: cashOutData.method, // 'mobile_money', 'bank_transfer'
                    destination: cashOutData.destination,
                    country: cashOutData.country
                })
            });

            if (!response.ok) {
                throw new Error(`Fern cashout error: ${response.status}`);
            }

            return await response.json();
        } catch (error) {
            console.error('Error processing cashout:', error);
            throw error;
        }
    }

    // Get supported countries and payment methods
    async getSupportedRegions() {
        try {
            const response = await fetch(`${this.baseURL}/regions/supported`, {
                method: 'GET',
                headers: this.headers
            });

            if (!response.ok) {
                throw new Error(`Fern regions error: ${response.status}`);
            }

            return await response.json();
        } catch (error) {
            console.error('Error getting supported regions:', error);
            throw error;
        }
    }

    // Get exchange rates
    async getExchangeRates(baseCurrency = 'USD') {
        try {
            const response = await fetch(`${this.baseURL}/rates?base=${baseCurrency}`, {
                method: 'GET',
                headers: this.headers
            });

            if (!response.ok) {
                throw new Error(`Fern rates error: ${response.status}`);
            }

            return await response.json();
        } catch (error) {
            console.error('Error getting exchange rates:', error);
            throw error;
        }
    }
}

// Export for use in main application
if (typeof module !== 'undefined' && module.exports) {
    module.exports = FernAPIClient;
} else {
    window.FernAPIClient = FernAPIClient;
}
