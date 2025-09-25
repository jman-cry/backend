const express = require('express');
const Contact = require('../models/Contact');
const { authenticateToken, authorizeRoles, optionalAuth } = require('../middleware/auth');
const { contactValidations } = require('../middleware/validation');
const { sendEmail } = require('../utils/email');
const { asyncHandler } = require('../middleware/errorHandler');

const router = express.Router();

// @desc    Submit contact form
// @route   POST /api/contact
// @access  Public
router.post('/', optionalAuth, contactValidations.submit, asyncHandler(async (req, res) => {
  const { name, email, subject, message, category } = req.body;

  const contactData = {
    name,
    email,
    subject,
    message,
    category: category || 'general',
    user: req.user ? req.user.id : undefined,
    ipAddress: req.ip,
    userAgent: req.get('User-Agent'),
    referrer: req.get('Referer')
  };

  // Set priority based on category
  if (category === 'technical') {
    contactData.priority = 'high';
  } else if (category === 'billing') {
    contactData.priority = 'medium';
  }

  const contact = await Contact.create(contactData);

  // Send confirmation email to user
  try {
    await sendEmail({
      email: contact.email,
      subject: 'Contact Form Received - LMS Platform',
      subjectAr: 'تم استلام رسالتك - منصة التعلم',
      template: 'contactConfirmation',
      data: {
        name: contact.name,
        subject: contact.subject,
        language: req.user?.language || 'ar'
      }
    });
  } catch (error) {
    console.error('Failed to send confirmation email:', error);
    // Don't fail the request if email fails
  }

  res.status(201).json({
    success: true,
    message: 'Contact form submitted successfully',
    messageAr: 'تم إرسال رسالتك بنجاح',
    data: {
      id: contact._id,
      status: contact.status
    }
  });
}));

// @desc    Get all contact messages (Admin only)
// @route   GET /api/contact/messages
// @access  Private (Admin)
router.get('/messages', authenticateToken, authorizeRoles('admin'), asyncHandler(async (req, res) => {
  const page = parseInt(req.query.page) || 1;
  const limit = parseInt(req.query.limit) || 15;
  const skip = (page - 1) * limit;

  // Build query
  let query = {};

  // Search
  if (req.query.search) {
    query.$text = { $search: req.query.search };
  }

  // Filters
  if (req.query.status) {
    query.status = req.query.status;
  }

  if (req.query.category) {
    query.category = req.query.category;
  }

  if (req.query.priority) {
    query.priority = req.query.priority;
  }

  if (req.query.isRead !== undefined) {
    query.isRead = req.query.isRead === 'true';
  }

  const messages = await Contact.find(query)
    .populate('user', 'firstName lastName email')
    .populate('adminResponse.respondedBy', 'firstName lastName')
    .sort({ createdAt: -1 })
    .skip(skip)
    .limit(limit);

  const total = await Contact.countDocuments(query);

  res.status(200).json({
    success: true,
    data: messages,
    pagination: {
      current: page,
      pages: Math.ceil(total / limit),
      total,
      limit
    }
  });
}));

// @desc    Get contact message by ID (Admin only)
// @route   GET /api/contact/messages/:id
// @access  Private (Admin)
router.get('/messages/:id', authenticateToken, authorizeRoles('admin'), asyncHandler(async (req, res) => {
  const message = await Contact.findById(req.params.id)
    .populate('user', 'firstName lastName email')
    .populate('adminResponse.respondedBy', 'firstName lastName')
    .populate('internalNotes.addedBy', 'firstName lastName');

  if (!message) {
    return res.status(404).json({
      success: false,
      message: 'Contact message not found',
      messageAr: 'رسالة الاتصال غير موجودة'
    });
  }

  // Mark as read if not already read
  if (!message.isRead) {
    await message.markAsRead(req.user.id);
  }

  res.status(200).json({
    success: true,
    data: message
  });
}));

// @desc    Respond to contact message (Admin only)
// @route   POST /api/contact/messages/:id/respond
// @access  Private (Admin)
router.post('/messages/:id/respond', authenticateToken, authorizeRoles('admin'), asyncHandler(async (req, res) => {
  const { response } = req.body;

  if (!response || response.trim().length < 10) {
    return res.status(400).json({
      success: false,
      message: 'Response must be at least 10 characters long',
      messageAr: 'الرد يجب أن يكون 10 أحرف على الأقل'
    });
  }

  const message = await Contact.findById(req.params.id);

  if (!message) {
    return res.status(404).json({
      success: false,
      message: 'Contact message not found',
      messageAr: 'رسالة الاتصال غير موجودة'
    });
  }

  // Add admin response
  await message.addResponse(response, req.user.id);

  // Send response email to user
  try {
    await sendEmail({
      email: message.email,
      subject: `Re: ${message.subject} - LMS Platform`,
      subjectAr: `رد: ${message.subject} - منصة التعلم`,
      template: 'contactResponse',
      data: {
        name: message.name,
        originalSubject: message.subject,
        originalMessage: message.message,
        response: response,
        adminName: req.user.fullName,
        language: message.user?.language || 'ar'
      }
    });
  } catch (error) {
    console.error('Failed to send response email:', error);
    // Don't fail the request if email fails
  }

  res.status(200).json({
    success: true,
    message: 'Response sent successfully',
    messageAr: 'تم إرسال الرد بنجاح'
  });
}));

// @desc    Update message status (Admin only)
// @route   PUT /api/contact/messages/:id/status
// @access  Private (Admin)
router.put('/messages/:id/status', authenticateToken, authorizeRoles('admin'), asyncHandler(async (req, res) => {
  const { status } = req.body;

  if (!['new', 'in_progress', 'resolved', 'closed'].includes(status)) {
    return res.status(400).json({
      success: false,
      message: 'Invalid status',
      messageAr: 'حالة غير صحيحة'
    });
  }

  const message = await Contact.findByIdAndUpdate(
    req.params.id,
    { status },
    { new: true }
  );

  if (!message) {
    return res.status(404).json({
      success: false,
      message: 'Contact message not found',
      messageAr: 'رسالة الاتصال غير موجودة'
    });
  }

  res.status(200).json({
    success: true,
    message: 'Status updated successfully',
    messageAr: 'تم تحديث الحالة بنجاح',
    data: message
  });
}));

// @desc    Delete contact message (Admin only)
// @route   DELETE /api/contact/messages/:id
// @access  Private (Admin)
router.delete('/messages/:id', authenticateToken, authorizeRoles('admin'), asyncHandler(async (req, res) => {
  const message = await Contact.findById(req.params.id);

  if (!message) {
    return res.status(404).json({
      success: false,
      message: 'Contact message not found',
      messageAr: 'رسالة الاتصال غير موجودة'
    });
  }

  await Contact.findByIdAndDelete(req.params.id);

  res.status(200).json({
    success: true,
    message: 'Contact message deleted successfully',
    messageAr: 'تم حذف رسالة الاتصال بنجاح'
  });
}));

module.exports = router;