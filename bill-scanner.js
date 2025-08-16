
// Bill Scanner Module for KiteRunner
// Handles OCR processing of utility bills from various countries

class BillScanner {
    constructor() {
        this.supportedCountries = {
            'AR': 'Argentina',
            'JM': 'Jamaica', 
            'CL': 'Chile',
            'MX': 'Mexico',
            'GT': 'Guatemala',
            'HN': 'Honduras',
            'SV': 'El Salvador'
        };
        
        this.billPatterns = {
            // Regex patterns for different bill types and countries
            amount: [
                /total\s*:?\s*\$?([0-9,]+\.?[0-9]*)/i,
                /monto\s*:?\s*\$?([0-9,]+\.?[0-9]*)/i,
                /importe\s*:?\s*\$?([0-9,]+\.?[0-9]*)/i,
                /valor\s*:?\s*\$?([0-9,]+\.?[0-9]*)/i
            ],
            dueDate: [
                /vencimiento\s*:?\s*([0-9]{1,2}[\/\-][0-9]{1,2}[\/\-][0-9]{2,4})/i,
                /due\s*date\s*:?\s*([0-9]{1,2}[\/\-][0-9]{1,2}[\/\-][0-9]{2,4})/i,
                /fecha\s*l[íi]mite\s*:?\s*([0-9]{1,2}[\/\-][0-9]{1,2}[\/\-][0-9]{2,4})/i
            ],
            billType: [
                /electricidad|electric|luz|energy/i,
                /agua|water|h2o/i,
                /gas|natural gas/i,
                /tel[éeè]fono|telephone|phone/i,
                /internet|wifi/i
            ]
        };
    }

    // Initialize camera for bill scanning
    async initializeCamera() {
        try {
            const stream = await navigator.mediaDevices.getUserMedia({
                video: { 
                    facingMode: 'environment', // Use back camera
                    width: { ideal: 1920 },
                    height: { ideal: 1080 }
                }
            });
            
            const video = document.getElementById('camera-feed');
            video.srcObject = stream;
            return stream;
        } catch (error) {
            console.error('Camera initialization failed:', error);
            throw new Error('Camera access required for bill scanning');
        }
    }

    // Capture image from camera
    captureImage() {
        const video = document.getElementById('camera-feed');
        const canvas = document.getElementById('capture-canvas');
        const ctx = canvas.getContext('2d');
        
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        ctx.drawImage(video, 0, 0);
        
        return canvas.toDataURL('image/jpeg', 0.8);
    }

    // Process image with OCR using Tesseract.js
    async processImageOCR(imageData) {
        try {
            // Import Tesseract.js dynamically
            const { createWorker } = await import('https://unpkg.com/tesseract.js@4.1.1/dist/tesseract.min.js');
            
            const worker = await createWorker();
            await worker.loadLanguage('eng+spa');
            await worker.initialize('eng+spa');
            
            const { data: { text } } = await worker.recognize(imageData);
            await worker.terminate();
            
            return text;
        } catch (error) {
            console.error('OCR processing failed:', error);
            throw new Error('Failed to process bill image');
        }
    }

    // Extract bill information from OCR text
    extractBillInfo(ocrText) {
        const billInfo = {
            amount: null,
            dueDate: null,
            billType: 'utility',
            currency: 'USD',
            provider: null,
            accountNumber: null,
            confidence: 0
        };

        let confidence = 0;

        // Extract amount
        for (const pattern of this.billPatterns.amount) {
            const match = ocrText.match(pattern);
            if (match) {
                billInfo.amount = parseFloat(match[1].replace(/,/g, ''));
                confidence += 25;
                break;
            }
        }

        // Extract due date
        for (const pattern of this.billPatterns.dueDate) {
            const match = ocrText.match(pattern);
            if (match) {
                billInfo.dueDate = this.parseDateString(match[1]);
                confidence += 25;
                break;
            }
        }

        // Identify bill type
        for (const pattern of this.billPatterns.billType) {
            if (pattern.test(ocrText)) {
                billInfo.billType = this.identifyBillType(ocrText);
                confidence += 20;
                break;
            }
        }

        // Extract provider name (simple heuristic)
        const lines = ocrText.split('\n');
        for (let i = 0; i < Math.min(5, lines.length); i++) {
            const line = lines[i].trim();
            if (line.length > 5 && line.length < 50 && /^[A-Z]/.test(line)) {
                billInfo.provider = line;
                confidence += 10;
                break;
            }
        }

        billInfo.confidence = Math.min(confidence, 100);
        return billInfo;
    }

    // Parse date string to standardized format
    parseDateString(dateStr) {
        const dateParts = dateStr.split(/[\/\-]/);
        if (dateParts.length === 3) {
            // Assume DD/MM/YYYY format for Latin American countries
            const day = parseInt(dateParts[0]);
            const month = parseInt(dateParts[1]) - 1; // JS months are 0-indexed
            const year = parseInt(dateParts[2]);
            return new Date(year, month, day);
        }
        return null;
    }

    // Identify specific bill type
    identifyBillType(text) {
        if (/electricidad|electric|luz|energy/i.test(text)) return 'electricity';
        if (/agua|water|h2o/i.test(text)) return 'water';
        if (/gas|natural gas/i.test(text)) return 'gas';
        if (/tel[éeè]fono|telephone|phone/i.test(text)) return 'phone';
        if (/internet|wifi/i.test(text)) return 'internet';
        return 'utility';
    }

    // Create payment request for family member
    async createPaymentRequest(billInfo, familyMemberPhone) {
        const paymentRequest = {
            id: `bill_${Date.now()}`,
            billInfo: billInfo,
            requesterPhone: null, // Set by the person scanning
            payerPhone: familyMemberPhone,
            amount: billInfo.amount,
            dueDate: billInfo.dueDate,
            currency: billInfo.currency,
            status: 'pending',
            createdAt: new Date().toISOString(),
            urgency: this.calculateUrgency(billInfo.dueDate)
        };

        // Store in localStorage for now (in production, this would go to a database)
        const requests = JSON.parse(localStorage.getItem('billPaymentRequests') || '[]');
        requests.push(paymentRequest);
        localStorage.setItem('billPaymentRequests', JSON.stringify(requests));

        return paymentRequest;
    }

    // Calculate urgency based on due date
    calculateUrgency(dueDate) {
        if (!dueDate) return 'medium';
        
        const now = new Date();
        const timeDiff = dueDate.getTime() - now.getTime();
        const daysDiff = Math.ceil(timeDiff / (1000 * 3600 * 24));

        if (daysDiff <= 3) return 'high';
        if (daysDiff <= 7) return 'medium';
        return 'low';
    }

    // Send notification to family member (integrate with Fern API)
    async notifyFamilyMember(paymentRequest) {
        try {
            // This would integrate with Fern's notification system
            const notification = {
                type: 'bill_payment_request',
                recipient: paymentRequest.payerPhone,
                message: `Bill payment request: $${paymentRequest.amount} due ${paymentRequest.dueDate?.toLocaleDateString()}`,
                data: paymentRequest
            };

            // Simulate API call (replace with actual Fern integration)
            console.log('Sending notification:', notification);
            
            // Update request status
            paymentRequest.status = 'notified';
            this.updatePaymentRequest(paymentRequest);

            return true;
        } catch (error) {
            console.error('Failed to notify family member:', error);
            return false;
        }
    }

    // Update payment request status
    updatePaymentRequest(updatedRequest) {
        const requests = JSON.parse(localStorage.getItem('billPaymentRequests') || '[]');
        const index = requests.findIndex(req => req.id === updatedRequest.id);
        if (index !== -1) {
            requests[index] = updatedRequest;
            localStorage.setItem('billPaymentRequests', JSON.stringify(requests));
        }
    }

    // Get pending payment requests for a user
    getPendingRequests(userPhone) {
        const requests = JSON.parse(localStorage.getItem('billPaymentRequests') || '[]');
        return requests.filter(req => 
            req.payerPhone === userPhone && 
            ['pending', 'notified'].includes(req.status)
        );
    }
}

// Export for use in main application
window.BillScanner = BillScanner;
