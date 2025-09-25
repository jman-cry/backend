const express = require('express');
const crypto = require('crypto');
const User = require('../models/User');
const { authenticateToken } = require('../middleware/auth');
const { authValidations } = require('../middleware/validation');
const { uploadConfigs, handleMulterError } = require('../middleware/upload');
const { uploadToCloudinary } = require('../utils/cloudinary');
const { sendEmail } = require('../utils/email');
const { asyncHandler } = require('../middleware/errorHandler');

const router = express.Router();

// @desc    Register user
// @route   POST /api/auth/register
// @access  Public
router.post('/register', authValidations.register, asyncHandler(async (req, res) => {
  const { firstName, lastName, email, password, role, phoneNumber, specialization, experience, bio } = req.body;

  // Check if user already exists
  const existingUser = await User.findOne({ email });
  if (existingUser) {
    return res.status(400).json({
      success: false,
      message: 'User already exists with this email',
      messageAr: 'يوجد مستخدم بالفعل بهذا البريد الإلكتروني'
    });
  }

  // Create user
  const userData = {
    firstName,
    lastName,
    email,
    password,
    role: role || 'student',
    phoneNumber,
    bio
  };

  // Add teacher-specific fields
  if (role === 'teacher') {
    userData.specialization = specialization;
    userData.experience = experience;
  }

  const user = await User.create(userData);

  // Generate email verification token
  const verificationToken = user.getEmailVerificationToken();
  await user.save({ validateBeforeSave: false });

  // Send verification email
  try {
    const verificationUrl = `${process.env.FRONTEND_URL}/verify-email/${verificationToken}`;
    
    await sendEmail({
      email: user.email,
      subject: 'Email Verification - LMS Platform',
      subjectAr: 'تأكيد البريد الإلكتروني - منصة التعلم',
      template: 'emailVerification',
      data: {
        name: user.fullName,
        verificationUrl,
        language: 'ar'
      }
    });
  } catch (error) {
    console.error('Email sending error:', error);
    // Don't fail registration if email fails
  }

  // Generate JWT token
  const token = user.getSignedJwtToken();

  // Remove password from response
  user.password = undefined;

  res.status(201).json({
    success: true,
    message: 'User registered successfully',
    messageAr: 'تم تسجيل المستخدم بنجاح',
    token,
    user
  });
}));

// @desc    Login user
// @route   POST /api/auth/login
// @access  Public
router.post('/login', authValidations.login, asyncHandler(async (req, res) => {
  const { email, password } = req.body;

  // Check for user
  const user = await User.findOne({ email }).select('+password');
  
  if (!user) {
    return res.status(401).json({
      success: false,
      message: 'Invalid credentials',
      messageAr: 'بيانات الدخول غير صحيحة'
    });
  }

  // Check if account is locked
  if (user.isLocked) {
    return res.status(401).json({
      success: false,
      message: 'Account temporarily locked due to too many failed login attempts',
      messageAr: 'الحساب مقفل مؤقتاً بسبب محاولات دخول فاشلة كثيرة'
    });
  }

  // Check if account is active
  if (!user.isActive) {
    return res.status(401).json({
      success: false,
      message: 'Account is deactivated',
      messageAr: 'الحساب معطل'
    });
  }

  // Check password
  const isMatch = await user.matchPassword(password);
  
  if (!isMatch) {
    await user.incLoginAttempts();
    return res.status(401).json({
      success: false,
      message: 'Invalid credentials',
      messageAr: 'بيانات الدخول غير صحيحة'
    });
  }

  // Reset login attempts on successful login
  await user.resetLoginAttempts();

  // Generate JWT token
  const token = user.getSignedJwtToken();

  // Remove password from response
  user.password = undefined;

  res.status(200).json({
    success: true,
    message: 'Login successful',
    messageAr: 'تم تسجيل الدخول بنجاح',
    token,
    user
  });
}));

// @desc    Get current user profile
// @route   GET /api/auth/profile
// @access  Private
router.get('/profile', authenticateToken, asyncHandler(async (req, res) => {
  const user = await User.findById(req.user.id)
    .populate('friends', 'firstName lastName email profileImage')
    .populate('purchasedProjects', 'title thumbnail price category');

  res.status(200).json({
    success: true,
    user
  });
}));

// @desc    Update user profile
// @route   PUT /api/auth/profile
// @access  Private
router.put('/profile', 
  authenticateToken,
  uploadConfigs.profileImage,
  handleMulterError,
  asyncHandler(async (req, res) => {
    const { firstName, lastName, phoneNumber, bio, specialization, experience, isAvailableForCalls } = req.body;

    const updateData = {
      firstName,
      lastName,
      phoneNumber,
      bio
    };

    // Add teacher-specific fields
    if (req.user.role === 'teacher') {
      updateData.specialization = specialization;
      updateData.experience = experience;
      updateData.isAvailableForCalls = isAvailableForCalls;
    }

    // Handle profile image upload
    if (req.file) {
      try {
        const result = await uploadToCloudinary(req.file.buffer, {
          folder: 'lms/profiles',
          transformation: [
            { width: 400, height: 400, crop: 'fill', gravity: 'face' },
            { quality: 'auto', fetch_format: 'auto' }
          ]
        });

        updateData.profileImage = {
          public_id: result.public_id,
          url: result.secure_url
        };
      } catch (error) {
        return res.status(400).json({
          success: false,
          message: 'Failed to upload profile image',
          messageAr: 'فشل في رفع صورة الملف الشخصي'
        });
      }
    }

    const user = await User.findByIdAndUpdate(
      req.user.id,
      updateData,
      { new: true, runValidators: true }
    );

    res.status(200).json({
      success: true,
      message: 'Profile updated successfully',
      messageAr: 'تم تحديث الملف الشخصي بنجاح',
      user
    });
  })
);

// @desc    Verify email
// @route   GET /api/auth/verify-email/:token
// @access  Public
router.get('/verify-email/:token', asyncHandler(async (req, res) => {
  const verificationToken = crypto
    .createHash('sha256')
    .update(req.params.token)
    .digest('hex');

  const user = await User.findOne({
    emailVerificationToken: verificationToken,
    emailVerificationExpire: { $gt: Date.now() }
  });

  if (!user) {
    return res.status(400).json({
      success: false,
      message: 'Invalid or expired verification token',
      messageAr: 'رمز التحقق غير صحيح أو منتهي الصلاحية'
    });
  }

  // Mark email as verified
  user.isEmailVerified = true;
  user.emailVerificationToken = undefined;
  user.emailVerificationExpire = undefined;
  await user.save();

  res.status(200).json({
    success: true,
    message: 'Email verified successfully',
    messageAr: 'تم تأكيد البريد الإلكتروني بنجاح'
  });
}));

// @desc    Resend verification email
// @route   POST /api/auth/resend-verification
// @access  Private
router.post('/resend-verification', authenticateToken, asyncHandler(async (req, res) => {
  const user = await User.findById(req.user.id);

  if (user.isEmailVerified) {
    return res.status(400).json({
      success: false,
      message: 'Email is already verified',
      messageAr: 'البريد الإلكتروني مؤكد بالفعل'
    });
  }

  // Generate new verification token
  const verificationToken = user.getEmailVerificationToken();
  await user.save({ validateBeforeSave: false });

  // Send verification email
  try {
    const verificationUrl = `${process.env.FRONTEND_URL}/verify-email/${verificationToken}`;
    
    await sendEmail({
      email: user.email,
      subject: 'Email Verification - LMS Platform',
      subjectAr: 'تأكيد البريد الإلكتروني - منصة التعلم',
      template: 'emailVerification',
      data: {
        name: user.fullName,
        verificationUrl,
        language: user.language || 'ar'
      }
    });

    res.status(200).json({
      success: true,
      message: 'Verification email sent',
      messageAr: 'تم إرسال رسالة التحقق'
    });
  } catch (error) {
    user.emailVerificationToken = undefined;
    user.emailVerificationExpire = undefined;
    await user.save({ validateBeforeSave: false });

    return res.status(500).json({
      success: false,
      message: 'Email could not be sent',
      messageAr: 'لم يتم إرسال البريد الإلكتروني'
    });
  }
}));

// @desc    Forgot password
// @route   POST /api/auth/forgot-password
// @access  Public
router.post('/forgot-password', authValidations.forgotPassword, asyncHandler(async (req, res) => {
  const user = await User.findOne({ email: req.body.email });

  if (!user) {
    return res.status(404).json({
      success: false,
      message: 'User not found with this email',
      messageAr: 'لم يتم العثور على مستخدم بهذا البريد الإلكتروني'
    });
  }

  // Generate reset token
  const resetToken = user.getResetPasswordToken();
  await user.save({ validateBeforeSave: false });

  // Send reset email
  try {
    const resetUrl = `${process.env.FRONTEND_URL}/reset-password/${resetToken}`;
    
    await sendEmail({
      email: user.email,
      subject: 'Password Reset - LMS Platform',
      subjectAr: 'إعادة تعيين كلمة المرور - منصة التعلم',
      template: 'passwordReset',
      data: {
        name: user.fullName,
        resetUrl,
        language: user.language || 'ar'
      }
    });

    res.status(200).json({
      success: true,
      message: 'Password reset email sent',
      messageAr: 'تم إرسال رسالة إعادة تعيين كلمة المرور'
    });
  } catch (error) {
    user.resetPasswordToken = undefined;
    user.resetPasswordExpire = undefined;
    await user.save({ validateBeforeSave: false });

    return res.status(500).json({
      success: false,
      message: 'Email could not be sent',
      messageAr: 'لم يتم إرسال البريد الإلكتروني'
    });
  }
}));

// @desc    Reset password
// @route   POST /api/auth/reset-password
// @access  Public
router.post('/reset-password', authValidations.resetPassword, asyncHandler(async (req, res) => {
  const resetPasswordToken = crypto
    .createHash('sha256')
    .update(req.body.token)
    .digest('hex');

  const user = await User.findOne({
    resetPasswordToken,
    resetPasswordExpire: { $gt: Date.now() }
  });

  if (!user) {
    return res.status(400).json({
      success: false,
      message: 'Invalid or expired reset token',
      messageAr: 'رمز إعادة التعيين غير صحيح أو منتهي الصلاحية'
    });
  }

  // Set new password
  user.password = req.body.password;
  user.resetPasswordToken = undefined;
  user.resetPasswordExpire = undefined;
  await user.save();

  // Generate new JWT token
  const token = user.getSignedJwtToken();

  res.status(200).json({
    success: true,
    message: 'Password reset successful',
    messageAr: 'تم إعادة تعيين كلمة المرور بنجاح',
    token
  });
}));

// @desc    Change password
// @route   POST /api/auth/change-password
// @access  Private
router.post('/change-password', authenticateToken, authValidations.changePassword, asyncHandler(async (req, res) => {
  const { currentPassword, newPassword } = req.body;

  // Get user with password
  const user = await User.findById(req.user.id).select('+password');

  // Check current password
  const isMatch = await user.matchPassword(currentPassword);
  if (!isMatch) {
    return res.status(400).json({
      success: false,
      message: 'Current password is incorrect',
      messageAr: 'كلمة المرور الحالية غير صحيحة'
    });
  }

  // Set new password
  user.password = newPassword;
  await user.save();

  res.status(200).json({
    success: true,
    message: 'Password changed successfully',
    messageAr: 'تم تغيير كلمة المرور بنجاح'
  });
}));

// @desc    Logout user
// @route   POST /api/auth/logout
// @access  Private
router.post('/logout', authenticateToken, asyncHandler(async (req, res) => {
  res.status(200).json({
    success: true,
    message: 'Logout successful',
    messageAr: 'تم تسجيل الخروج بنجاح'
  });
}));

// @desc    Delete account
// @route   DELETE /api/auth/account
// @access  Private
router.delete('/account', authenticateToken, asyncHandler(async (req, res) => {
  // Soft delete - deactivate account instead of hard delete
  await User.findByIdAndUpdate(req.user.id, {
    isActive: false,
    email: `deleted_${Date.now()}_${req.user.email}` // Prevent email conflicts
  });

  res.status(200).json({
    success: true,
    message: 'Account deleted successfully',
    messageAr: 'تم حذف الحساب بنجاح'
  });
}));

module.exports = router;