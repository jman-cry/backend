const multer = require('multer');
const path = require('path');
const { fileValidations } = require('./validation');

// Configure multer for different file types
const createMulterConfig = (fileType) => {
  const config = fileValidations[fileType];
  
  return multer({
    storage: multer.memoryStorage(), // Store in memory for Cloudinary upload
    fileFilter: config.fileFilter,
    limits: config.limits
  });
};

// Image upload middleware
const uploadImage = createMulterConfig('image');

// Video upload middleware  

// Document upload middleware
const uploadDocument = createMulterConfig('document');

// Multiple file upload configurations
const uploadConfigs = {
  // Profile image
  profileImage: uploadImage.single('profileImage'),
  
  // Project files
  projectFiles: uploadImage.fields([
    { name: 'thumbnail', maxCount: 1 }
  ]),
  
  // Project section files
  sectionFiles: uploadDocument.fields([
    { name: 'pdfFile', maxCount: 1 },
    { name: 'optionalPdfFile', maxCount: 1 }
  ]),
  
  // Recording files
  recordingFiles: multer({
    storage: multer.memoryStorage(),
    fileFilter: (req, file, cb) => {
      if (file.fieldname === 'videoFile') {
        fileValidations.video.fileFilter(req, file, cb);
      } else if (file.fieldname === 'thumbnailFile') {
        fileValidations.image.fileFilter(req, file, cb);
      } else {
        cb(new Error('Unexpected field'), false);
      }
    },
    limits: {
      fileSize: 100 * 1024 * 1024 // 100MB for videos
    }
  }).fields([
    { name: 'videoFile', maxCount: 1 },
    { name: 'thumbnailFile', maxCount: 1 }
  ]),
  
  // Any single file
  singleFile: multer({
    storage: multer.memoryStorage(),
    limits: {
      fileSize: 10 * 1024 * 1024 // 10MB default
    }
  }).single('file')
};

// Error handling middleware for multer
const handleMulterError = (error, req, res, next) => {
  if (error instanceof multer.MulterError) {
    let message = 'File upload error';
    let messageAr = 'خطأ في رفع الملف';
    
    switch (error.code) {
      case 'LIMIT_FILE_SIZE':
        message = 'File too large';
        messageAr = 'حجم الملف كبير جداً';
        break;
      case 'LIMIT_FILE_COUNT':
        message = 'Too many files';
        messageAr = 'عدد كبير من الملفات';
        break;
      case 'LIMIT_UNEXPECTED_FILE':
        message = 'Unexpected file field';
        messageAr = 'حقل ملف غير متوقع';
        break;
      case 'LIMIT_PART_COUNT':
        message = 'Too many parts';
        messageAr = 'عدد كبير من الأجزاء';
        break;
      case 'LIMIT_FIELD_KEY':
        message = 'Field name too long';
        messageAr = 'اسم الحقل طويل جداً';
        break;
      case 'LIMIT_FIELD_VALUE':
        message = 'Field value too long';
        messageAr = 'قيمة الحقل طويلة جداً';
        break;
      case 'LIMIT_FIELD_COUNT':
        message = 'Too many fields';
        messageAr = 'عدد كبير من الحقول';
        break;
    }
    
    return res.status(400).json({
      success: false,
      message,
      messageAr
    });
  }
  
  if (error.message.includes('Invalid file type')) {
    return res.status(400).json({
      success: false,
      message: error.message,
      messageAr: 'نوع الملف غير مدعوم'
    });
  }
  
  next(error);
};

// File size formatter
const formatFileSize = (bytes) => {
  if (bytes === 0) return '0 Bytes';
  
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
};

// File validation helper
const validateFileSize = (maxSize) => {
  return (req, res, next) => {
    if (req.file && req.file.size > maxSize) {
      return res.status(400).json({
        success: false,
        message: `File size exceeds ${formatFileSize(maxSize)}`,
        messageAr: `حجم الملف يتجاوز ${formatFileSize(maxSize)}`
      });
    }
    
    if (req.files) {
      for (const fieldname in req.files) {
        const files = req.files[fieldname];
        for (const file of files) {
          if (file.size > maxSize) {
            return res.status(400).json({
              success: false,
              message: `File size exceeds ${formatFileSize(maxSize)}`,
              messageAr: `حجم الملف يتجاوز ${formatFileSize(maxSize)}`
            });
          }
        }
      }
    }
    
    next();
  };
};

module.exports = {
  uploadConfigs,
  handleMulterError,
  formatFileSize,
  validateFileSize,
  uploadDocument
};