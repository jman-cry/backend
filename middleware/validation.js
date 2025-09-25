const { body, param, query, validationResult } = require('express-validator');
const { handleValidationError } = require('./errorHandler');

// Validation result handler
const handleValidation = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    const formattedErrors = handleValidationError(errors.mapped());
    return res.status(400).json({
      success: false,
      message: 'Validation failed',
      messageAr: 'فشل في التحقق من البيانات',
      errors: formattedErrors
    });
  }
  next();
};

// Common validation rules
const commonValidations = {
  email: body('email')
    .isEmail()
    .normalizeEmail()
    .withMessage('Please enter a valid email address'),
    
  password: body('password')
    .isLength({ min: 6 })
    .withMessage('Password must be at least 6 characters long'),
    
  name: body(['firstName', 'lastName'])
    .trim()
    .isLength({ min: 2, max: 50 })
    .withMessage('Name must be between 2 and 50 characters'),
    
  phoneNumber: body('phoneNumber')
    .optional()
    .matches(/^(\+966|0)?5[0-9]{8}$/)
    .withMessage('Please enter a valid Saudi phone number'),
    
  objectId: param('id')
    .isMongoId()
    .withMessage('Invalid ID format'),
    
  pagination: [
    query('page')
      .optional()
      .isInt({ min: 1 })
      .withMessage('Page must be a positive integer'),
    query('limit')
      .optional()
      .isInt({ min: 1, max: 100 })
      .withMessage('Limit must be between 1 and 100')
  ]
};

// Auth validations
const authValidations = {
  register: [
    body('firstName')
      .trim()
      .isLength({ min: 2, max: 50 })
      .withMessage('First name must be between 2 and 50 characters'),
    body('lastName')
      .trim()
      .isLength({ min: 2, max: 50 })
      .withMessage('Last name must be between 2 and 50 characters'),
    commonValidations.email,
    commonValidations.password,
    body('role')
      .optional()
      .isIn(['student', 'teacher'])
      .withMessage('Role must be either student or teacher'),
    commonValidations.phoneNumber,
    body('specialization')
      .if(body('role').equals('teacher'))
      .notEmpty()
      .withMessage('Specialization is required for teachers'),
    body('experience')
      .if(body('role').equals('teacher'))
      .isInt({ min: 0 })
      .withMessage('Experience must be a non-negative number'),
    handleValidation
  ],
  
  login: [
    commonValidations.email,
    body('password')
      .notEmpty()
      .withMessage('Password is required'),
    handleValidation
  ],
  
  forgotPassword: [
    commonValidations.email,
    handleValidation
  ],
  
  resetPassword: [
    body('token')
      .notEmpty()
      .withMessage('Reset token is required'),
    commonValidations.password,
    handleValidation
  ],
  
  changePassword: [
    body('currentPassword')
      .notEmpty()
      .withMessage('Current password is required'),
    body('newPassword')
      .isLength({ min: 6 })
      .withMessage('New password must be at least 6 characters long'),
    handleValidation
  ]
};

// Project validations
const projectValidations = {
  create: [
    body('title')
      .trim()
      .isLength({ min: 5, max: 200 })
      .withMessage('Title must be between 5 and 200 characters'),
    body('description')
      .trim()
      .isLength({ min: 10, max: 500 })
      .withMessage('Description must be between 10 and 500 characters'),
    body('fullDescription')
      .trim()
      .isLength({ min: 50, max: 2000 })
      .withMessage('Full description must be between 50 and 2000 characters'),
    body('category')
      .isIn(['Computer Science', 'Engineering', 'Business', 'Medicine', 'Arts', 'Other'])
      .withMessage('Invalid category'),
    body('difficulty')
      .isIn(['Beginner', 'Intermediate', 'Advanced'])
      .withMessage('Invalid difficulty level'),
    body('estimatedHours')
      .isInt({ min: 1 })
      .withMessage('Estimated hours must be at least 1'),
    body('price')
      .optional()
      .isFloat({ min: 0 })
      .withMessage('Price must be a positive number'),
    body('tags')
      .optional()
      .isArray()
      .withMessage('Tags must be an array'),
    body('prerequisites')
      .optional()
      .isArray()
      .withMessage('Prerequisites must be an array'),
    body('learningOutcomes')
      .optional()
      .isArray()
      .withMessage('Learning outcomes must be an array'),
    handleValidation
  ],
  
  update: [
    commonValidations.objectId,
    body('title')
      .optional()
      .trim()
      .isLength({ min: 5, max: 200 })
      .withMessage('Title must be between 5 and 200 characters'),
    body('description')
      .optional()
      .trim()
      .isLength({ min: 10, max: 500 })
      .withMessage('Description must be between 10 and 500 characters'),
    body('category')
      .optional()
      .isIn(['Computer Science', 'Engineering', 'Business', 'Medicine', 'Arts', 'Other'])
      .withMessage('Invalid category'),
    body('difficulty')
      .optional()
      .isIn(['Beginner', 'Intermediate', 'Advanced'])
      .withMessage('Invalid difficulty level'),
    body('estimatedHours')
      .optional()
      .isInt({ min: 1 })
      .withMessage('Estimated hours must be at least 1'),
    handleValidation
  ]
};

// Video call validations
const videoCallValidations = {
  schedule: [
    body('type')
      .isIn(['one-to-one', 'group'])
      .withMessage('Call type must be one-to-one or group'),
    body('teacherId')
      .isMongoId()
      .withMessage('Invalid teacher ID'),
    body('subject')
      .trim()
      .isLength({ min: 5, max: 200 })
      .withMessage('Subject must be between 5 and 200 characters'),
    body('scheduledAt')
      .isISO8601()
      .toDate()
      .custom((value) => {
        if (value <= new Date()) {
          throw new Error('Scheduled time must be in the future');
        }
        return true;
      }),
    body('description')
      .optional()
      .isLength({ max: 1000 })
      .withMessage('Description cannot exceed 1000 characters'),
    body('students')
      .if(body('type').equals('group'))
      .isArray({ min: 1 })
      .withMessage('Group calls must have at least one student'),
    handleValidation
  ],
  
  respond: [
    commonValidations.objectId,
    body('status')
      .isIn(['accepted', 'rejected'])
      .withMessage('Status must be accepted or rejected'),
    body('notes')
      .optional()
      .isLength({ max: 500 })
      .withMessage('Notes cannot exceed 500 characters'),
    handleValidation
  ]
};

// Payment validations
const paymentValidations = {
  purchasePoints: [
    body('type')
      .isIn(['one_to_one_points', 'group_points'])
      .withMessage('Invalid points type'),
    body('points')
      .isInt({ min: 1, max: 100 })
      .withMessage('Points must be between 1 and 100'),
    body('paymentMethod')
      .optional()
      .isIn(['card', 'hosted_page', 'apple_pay', 'google_pay', 'mada'])
      .withMessage('Invalid payment method'),
    handleValidation
  ]
};

// Contact validations
const contactValidations = {
  submit: [
    body('name')
      .trim()
      .isLength({ min: 2, max: 100 })
      .withMessage('Name must be between 2 and 100 characters'),
    commonValidations.email,
    body('subject')
      .trim()
      .isLength({ min: 5, max: 200 })
      .withMessage('Subject must be between 5 and 200 characters'),
    body('message')
      .trim()
      .isLength({ min: 10, max: 2000 })
      .withMessage('Message must be between 10 and 2000 characters'),
    body('category')
      .isIn(['general', 'technical', 'billing', 'feedback', 'other'])
      .withMessage('Invalid category'),
    handleValidation
  ]
};

// Rating validations
const ratingValidations = {
  create: [
    body('score')
      .isInt({ min: 1, max: 5 })
      .withMessage('Rating score must be between 1 and 5'),
    body('review')
      .trim()
      .isLength({ min: 10, max: 500 })
      .withMessage('Review must be between 10 and 500 characters'),
    handleValidation
  ]
};

// File upload validations
const fileValidations = {
  image: {
    fileFilter: (req, file, cb) => {
      const allowedTypes = ['image/jpeg', 'image/jpg', 'image/png', 'image/gif', 'image/webp'];
      if (allowedTypes.includes(file.mimetype)) {
        cb(null, true);
      } else {
        cb(new Error('Invalid file type. Only JPEG, PNG, GIF, and WebP are allowed.'), false);
      }
    },
    limits: {
      fileSize: 5 * 1024 * 1024 // 5MB
    }
  },
  
  document: {
    fileFilter: (req, file, cb) => {
      const allowedTypes = [
        'application/pdf',
        'application/msword',
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      ];
      if (allowedTypes.includes(file.mimetype)) {
        cb(null, true);
      } else {
        cb(new Error('Invalid file type. Only PDF, DOC, and DOCX are allowed.'), false);
      }
    },
    limits: {
      fileSize: 10 * 1024 * 1024 // 10MB
    }
  }
};

module.exports = {
  handleValidation,
  commonValidations,
  authValidations,
  projectValidations,
  videoCallValidations,
  paymentValidations,
  contactValidations,
  ratingValidations,
  fileValidations
};