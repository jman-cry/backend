const crypto = require('crypto');
const moment = require('moment');

// Generate unique ID
const generateUniqueId = (prefix = '') => {
  const timestamp = Date.now().toString(36);
  const randomStr = Math.random().toString(36).substr(2, 9);
  return `${prefix}${timestamp}_${randomStr}`;
};

// Generate secure random token
const generateSecureToken = (length = 32) => {
  return crypto.randomBytes(length).toString('hex');
};

// Hash string using SHA256
const hashString = (str) => {
  return crypto.createHash('sha256').update(str).digest('hex');
};

// Validate Saudi phone number
const validateSaudiPhone = (phone) => {
  const saudiPhoneRegex = /^(\+966|0)?5[0-9]{8}$/;
  return saudiPhoneRegex.test(phone.replace(/\s/g, ''));
};

// Format Saudi phone number
const formatSaudiPhone = (phone) => {
  const cleaned = phone.replace(/\D/g, '');
  
  if (cleaned.startsWith('966')) {
    return `+${cleaned}`;
  } else if (cleaned.startsWith('05')) {
    return `+966${cleaned.substring(1)}`;
  } else if (cleaned.startsWith('5') && cleaned.length === 9) {
    return `+966${cleaned}`;
  }
  
  return phone;
};

// Calculate age from date of birth
const calculateAge = (dateOfBirth) => {
  return moment().diff(moment(dateOfBirth), 'years');
};

// Format currency (SAR)
const formatCurrency = (amount, currency = 'SAR') => {
  return new Intl.NumberFormat('ar-SA', {
    style: 'currency',
    currency: currency,
    minimumFractionDigits: 2
  }).format(amount);
};

// Format date for Saudi Arabia
const formatDateSaudi = (date, format = 'YYYY-MM-DD') => {
  return moment(date).tz('Asia/Riyadh').format(format);
};

// Get Saudi business hours
const isSaudiBusinessHours = (date = new Date()) => {
  const saudiTime = moment(date).tz('Asia/Riyadh');
  const hour = saudiTime.hour();
  const day = saudiTime.day();
  
  // Sunday (0) to Thursday (4) are business days in Saudi Arabia
  // Friday (5) and Saturday (6) are weekends
  const isBusinessDay = day >= 0 && day <= 4;
  const isBusinessHour = hour >= 9 && hour <= 18; // 9 AM to 6 PM
  
  return isBusinessDay && isBusinessHour;
};

// Sanitize filename
const sanitizeFilename = (filename) => {
  return filename
    .replace(/[^a-zA-Z0-9\u0600-\u06FF._-]/g, '_') // Allow Arabic characters
    .replace(/_{2,}/g, '_')
    .replace(/^_|_$/g, '');
};

// Generate slug from Arabic/English text
const generateSlug = (text) => {
  return text
    .toLowerCase()
    .trim()
    .replace(/[\u0600-\u06FF]/g, '') // Remove Arabic characters for URL safety
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
};

// Pagination helper
const getPaginationData = (page, limit, total) => {
  const totalPages = Math.ceil(total / limit);
  const hasNextPage = page < totalPages;
  const hasPrevPage = page > 1;

  return {
    current: page,
    pages: totalPages,
    total,
    limit,
    hasNext: hasNextPage,
    hasPrev: hasPrevPage,
    next: hasNextPage ? page + 1 : null,
    prev: hasPrevPage ? page - 1 : null
  };
};

// Calculate distance between two coordinates (for potential location features)
const calculateDistance = (lat1, lon1, lat2, lon2) => {
  const R = 6371; // Radius of the Earth in kilometers
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a = 
    Math.sin(dLat/2) * Math.sin(dLat/2) +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * 
    Math.sin(dLon/2) * Math.sin(dLon/2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
  const distance = R * c; // Distance in kilometers
  return distance;
};

// Validate email format
const validateEmail = (email) => {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
  return emailRegex.test(email);
};

// Generate OTP
const generateOTP = (length = 6) => {
  const digits = '0123456789';
  let otp = '';
  for (let i = 0; i < length; i++) {
    otp += digits[Math.floor(Math.random() * digits.length)];
  }
  return otp;
};

// Mask sensitive data
const maskEmail = (email) => {
  const [username, domain] = email.split('@');
  const maskedUsername = username.length > 2 
    ? username.substring(0, 2) + '*'.repeat(username.length - 2)
    : username;
  return `${maskedUsername}@${domain}`;
};

const maskPhone = (phone) => {
  if (phone.length <= 4) return phone;
  return phone.substring(0, 4) + '*'.repeat(phone.length - 4);
};

// Convert Arabic numerals to English
const arabicToEnglishNumbers = (str) => {
  const arabicNumbers = '٠١٢٣٤٥٦٧٨٩';
  const englishNumbers = '0123456789';
  
  return str.replace(/[٠-٩]/g, (match) => {
    return englishNumbers[arabicNumbers.indexOf(match)];
  });
};

// Convert English numerals to Arabic
const englishToArabicNumbers = (str) => {
  const arabicNumbers = '٠١٢٣٤٥٦٧٨٩';
  const englishNumbers = '0123456789';
  
  return str.replace(/[0-9]/g, (match) => {
    return arabicNumbers[englishNumbers.indexOf(match)];
  });
};

// Rate limiting helper
const createRateLimitKey = (ip, userId = null) => {
  return userId ? `user_${userId}` : `ip_${ip}`;
};

// Clean up expired data
const cleanupExpiredData = async () => {
  try {
    const now = new Date();
    
    // Clean up expired password reset tokens
    const User = require('../models/User');
    await User.updateMany(
      { resetPasswordExpire: { $lt: now } },
      { 
        $unset: { 
          resetPasswordToken: 1, 
          resetPasswordExpire: 1 
        } 
      }
    );

    // Clean up expired email verification tokens
    await User.updateMany(
      { emailVerificationExpire: { $lt: now } },
      { 
        $unset: { 
          emailVerificationToken: 1, 
          emailVerificationExpire: 1 
        } 
      }
    );

    console.log('✅ Expired data cleaned up');
  } catch (error) {
    console.error('❌ Error cleaning up expired data:', error);
  }
};

// Schedule cleanup job (run every hour)
const scheduleCleanup = () => {
  setInterval(cleanupExpiredData, 60 * 60 * 1000); // 1 hour
};

// Get Saudi time
const getSaudiTime = () => {
  return moment().tz('Asia/Riyadh');
};

// Check if date is in Saudi weekend (Friday-Saturday)
const isSaudiWeekend = (date = new Date()) => {
  const day = moment(date).tz('Asia/Riyadh').day();
  return day === 5 || day === 6; // Friday or Saturday
};

module.exports = {
  generateUniqueId,
  generateSecureToken,
  hashString,
  validateSaudiPhone,
  formatSaudiPhone,
  calculateAge,
  formatCurrency,
  formatDateSaudi,
  isSaudiBusinessHours,
  sanitizeFilename,
  generateSlug,
  getPaginationData,
  calculateDistance,
  validateEmail,
  generateOTP,
  maskEmail,
  maskPhone,
  arabicToEnglishNumbers,
  englishToArabicNumbers,
  createRateLimitKey,
  cleanupExpiredData,
  scheduleCleanup,
  getSaudiTime,
  isSaudiWeekend
};