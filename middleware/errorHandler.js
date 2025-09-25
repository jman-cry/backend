const mongoose = require('mongoose');

// Error handler middleware
const errorHandler = (err, req, res, next) => {
  let error = { ...err };
  error.message = err.message;

  // Log error
  console.error('Error:', err);

  // Mongoose bad ObjectId
  if (err.name === 'CastError') {
    const message = 'Resource not found';
    const messageAr = 'المورد غير موجود';
    error = { message, messageAr, statusCode: 404 };
  }

  // Mongoose duplicate key
  if (err.code === 11000) {
    let message = 'Duplicate field value entered';
    let messageAr = 'تم إدخال قيمة مكررة';
    
    // Extract field name from error
    const field = Object.keys(err.keyValue)[0];
    if (field === 'email') {
      message = 'Email already exists';
      messageAr = 'البريد الإلكتروني موجود بالفعل';
    }
    
    error = { message, messageAr, statusCode: 400 };
  }

  // Mongoose validation error
  if (err.name === 'ValidationError') {
    const message = Object.values(err.errors).map(val => val.message).join(', ');
    const messageAr = 'خطأ في التحقق من البيانات';
    error = { message, messageAr, statusCode: 400 };
  }

  // JWT errors
  if (err.name === 'JsonWebTokenError') {
    const message = 'Invalid token';
    const messageAr = 'رمز المصادقة غير صحيح';
    error = { message, messageAr, statusCode: 401 };
  }

  if (err.name === 'TokenExpiredError') {
    const message = 'Token expired';
    const messageAr = 'انتهت صلاحية رمز المصادقة';
    error = { message, messageAr, statusCode: 401 };
  }

  // Multer errors (file upload)
  if (err.code === 'LIMIT_FILE_SIZE') {
    const message = 'File too large';
    const messageAr = 'حجم الملف كبير جداً';
    error = { message, messageAr, statusCode: 400 };
  }

  if (err.code === 'LIMIT_UNEXPECTED_FILE') {
    const message = 'Unexpected file field';
    const messageAr = 'حقل ملف غير متوقع';
    error = { message, messageAr, statusCode: 400 };
  }

  // Rate limiting errors
  if (err.status === 429) {
    const message = 'Too many requests, please try again later';
    const messageAr = 'عدد كبير من الطلبات، يرجى المحاولة لاحقاً';
    error = { message, messageAr, statusCode: 429 };
  }

  // Payment gateway errors
  if (err.code && err.code.startsWith('TAP_')) {
    const message = 'Payment processing error';
    const messageAr = 'خطأ في معالجة الدفع';
    error = { message, messageAr, statusCode: 400 };
  }

  res.status(error.statusCode || 500).json({
    success: false,
    message: error.message || 'Server Error',
    messageAr: error.messageAr || 'خطأ في الخادم',
    ...(process.env.NODE_ENV === 'development' && { stack: err.stack })
  });
};

// Async error handler wrapper
const asyncHandler = (fn) => (req, res, next) => {
  Promise.resolve(fn(req, res, next)).catch(next);
};

// Custom error class
class ErrorResponse extends Error {
  constructor(message, statusCode, messageAr = null) {
    super(message);
    this.statusCode = statusCode;
    this.messageAr = messageAr;
  }
}

// Validation error handler
const handleValidationError = (errors) => {
  const formattedErrors = {};
  
  Object.keys(errors).forEach(field => {
    formattedErrors[field] = errors[field].msg || errors[field].message;
  });
  
  return formattedErrors;
};

// Not found handler
const notFound = (req, res, next) => {
  const error = new ErrorResponse(
    `Not found - ${req.originalUrl}`,
    404,
    `غير موجود - ${req.originalUrl}`
  );
  next(error);
};

module.exports = {
  errorHandler,
  asyncHandler,
  ErrorResponse,
  handleValidationError,
  notFound
};