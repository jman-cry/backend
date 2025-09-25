const crypto = require('crypto');

// Tap Payments API configuration
const TAP_API_URL = 'https://api.tap.company/v2';
const TAP_SECRET_KEY = process.env.TAP_SECRET_KEY;
const TAP_WEBHOOK_SECRET = process.env.TAP_WEBHOOK_SECRET;

// Create payment with Tap
const createTapPayment = async (paymentData) => {
  try {
    console.log('🔄 Creating Tap payment:', paymentData);

    const tapPaymentData = {
      amount: paymentData.amount,
      currency: paymentData.currency || 'SAR',
      threeDSecure: true,
      save_card: false,
      description: paymentData.description,
      statement_descriptor: 'LMS Platform',
      metadata: paymentData.metadata || {},
      reference: {
        transaction: paymentData.reference,
        order: paymentData.reference
      },
      receipt: {
        email: true,
        sms: false
      },
      customer: {
        first_name: paymentData.customer.first_name,
        last_name: paymentData.customer.last_name,
        email: paymentData.customer.email,
        phone: {
          country_code: '966',
          number: paymentData.customer.phone?.replace(/^\+966/, '') || ''
        }
      },
      merchant: {
        id: process.env.TAP_MERCHANT_ID || ''
      },
      source: {
        id: 'src_all'
      },
      post: {
        url: `${process.env.BACKEND_URL || 'http://localhost:5000'}/api/payments/webhook/tap`
      },
      redirect: {
        url: paymentData.redirect.url
      }
    };

    const response = await fetch(`${TAP_API_URL}/charges`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${TAP_SECRET_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(tapPaymentData)
    });

    if (!response.ok) {
      const errorData = await response.text();
      console.error('❌ Tap API error:', response.status, errorData);
      throw new Error(`Tap API error: ${response.status} - ${errorData}`);
    }

    const result = await response.json();
    console.log('✅ Tap payment created:', result.id);

    return result;
  } catch (error) {
    console.error('❌ Error creating Tap payment:', error);
    throw error;
  }
};

// Get payment details from Tap
const getTapPayment = async (paymentId) => {
  try {
    console.log('🔍 Getting Tap payment details:', paymentId);

    const response = await fetch(`${TAP_API_URL}/charges/${paymentId}`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${TAP_SECRET_KEY}`,
        'Content-Type': 'application/json'
      }
    });

    if (!response.ok) {
      const errorData = await response.text();
      console.error('❌ Tap API error:', response.status, errorData);
      throw new Error(`Tap API error: ${response.status} - ${errorData}`);
    }

    const result = await response.json();
    console.log('✅ Tap payment details retrieved:', result.id, 'Status:', result.status);

    return result;
  } catch (error) {
    console.error('❌ Error getting Tap payment:', error);
    throw error;
  }
};

// Verify webhook signature
const verifyTapWebhook = (payload, signature) => {
  try {
    if (!TAP_WEBHOOK_SECRET || !signature) {
      console.warn('⚠️ Webhook secret or signature missing');
      return true; // Allow webhook if no secret configured (development)
    }

    const expectedSignature = crypto
      .createHmac('sha256', TAP_WEBHOOK_SECRET)
      .update(payload)
      .digest('hex');

    const isValid = crypto.timingSafeEqual(
      Buffer.from(signature, 'hex'),
      Buffer.from(expectedSignature, 'hex')
    );

    console.log('🔐 Webhook signature verification:', isValid ? 'VALID' : 'INVALID');
    return isValid;
  } catch (error) {
    console.error('❌ Webhook verification error:', error);
    return false;
  }
};

// Create refund
const createTapRefund = async (chargeId, amount, reason) => {
  try {
    console.log('💰 Creating Tap refund:', { chargeId, amount, reason });

    const refundData = {
      charge_id: chargeId,
      amount: amount,
      currency: 'SAR',
      description: reason || 'Refund requested',
      reason: 'requested_by_customer',
      metadata: {
        refund_reason: reason
      }
    };

    const response = await fetch(`${TAP_API_URL}/refunds`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${TAP_SECRET_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify(refundData)
    });

    if (!response.ok) {
      const errorData = await response.text();
      console.error('❌ Tap refund API error:', response.status, errorData);
      throw new Error(`Tap refund API error: ${response.status} - ${errorData}`);
    }

    const result = await response.json();
    console.log('✅ Tap refund created:', result.id);

    return result;
  } catch (error) {
    console.error('❌ Error creating Tap refund:', error);
    throw error;
  }
};

// Get refund details
const getTapRefund = async (refundId) => {
  try {
    const response = await fetch(`${TAP_API_URL}/refunds/${refundId}`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${TAP_SECRET_KEY}`,
        'Content-Type': 'application/json'
      }
    });

    if (!response.ok) {
      const errorData = await response.text();
      throw new Error(`Tap API error: ${response.status} - ${errorData}`);
    }

    const result = await response.json();
    return result;
  } catch (error) {
    console.error('Error getting Tap refund:', error);
    throw error;
  }
};

// List all payments
const listTapPayments = async (options = {}) => {
  try {
    const queryParams = new URLSearchParams({
      limit: options.limit || 50,
      starting_after: options.starting_after || '',
      ...options.filters
    });

    const response = await fetch(`${TAP_API_URL}/charges?${queryParams}`, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${TAP_SECRET_KEY}`,
        'Content-Type': 'application/json'
      }
    });

    if (!response.ok) {
      const errorData = await response.text();
      throw new Error(`Tap API error: ${response.status} - ${errorData}`);
    }

    const result = await response.json();
    return result;
  } catch (error) {
    console.error('Error listing Tap payments:', error);
    throw error;
  }
};

// Validate payment amount and currency
const validatePaymentData = (paymentData) => {
  const errors = [];

  if (!paymentData.amount || paymentData.amount <= 0) {
    errors.push('Amount must be greater than 0');
  }

  if (paymentData.amount > 100000) {
    errors.push('Amount cannot exceed 100,000 SAR');
  }

  if (!paymentData.currency) {
    paymentData.currency = 'SAR';
  }

  if (!['SAR', 'USD', 'EUR'].includes(paymentData.currency)) {
    errors.push('Invalid currency. Supported: SAR, USD, EUR');
  }

  if (!paymentData.description || paymentData.description.length < 3) {
    errors.push('Description must be at least 3 characters');
  }

  if (!paymentData.customer || !paymentData.customer.email) {
    errors.push('Customer email is required');
  }

  return errors;
};

// Format amount for Tap (Tap expects amounts in the smallest currency unit)
const formatAmountForTap = (amount, currency = 'SAR') => {
  // For SAR, Tap expects the amount in halalas (1 SAR = 100 halalas)
  // But actually, Tap expects the amount in the main currency unit for SAR
  return Math.round(amount * 100) / 100; // Ensure 2 decimal places
};

// Parse amount from Tap response
const parseAmountFromTap = (amount, currency = 'SAR') => {
  return parseFloat(amount);
};

module.exports = {
  createTapPayment,
  getTapPayment,
  verifyTapWebhook,
  createTapRefund,
  getTapRefund,
  listTapPayments,
  validatePaymentData,
  formatAmountForTap,
  parseAmountFromTap
};