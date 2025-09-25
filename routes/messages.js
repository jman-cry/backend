const express = require('express');
const DirectMessage = require('../models/DirectMessage');
const User = require('../models/User');
const Notification = require('../models/Notification');
const { authenticateToken, authorizeRoles } = require('../middleware/auth');
const { asyncHandler } = require('../middleware/errorHandler');

const router = express.Router();

// @desc    Send direct message to teacher
// @route   POST /api/messages/direct
// @access  Private (Student)
router.post('/direct', 
  authenticateToken,
  authorizeRoles('student'),
  asyncHandler(async (req, res) => {
    const { teacherId, subject, message, priority } = req.body;

    // Validation
    if (!teacherId) {
      return res.status(400).json({
        success: false,
        message: 'Teacher ID is required',
        messageAr: 'معرف المعلم مطلوب'
      });
    }

    if (!subject || subject.trim().length < 5) {
      return res.status(400).json({
        success: false,
        message: 'Subject must be at least 5 characters',
        messageAr: 'الموضوع يجب أن يكون 5 أحرف على الأقل'
      });
    }

    if (!message || message.trim().length < 10) {
      return res.status(400).json({
        success: false,
        message: 'Message must be at least 10 characters',
        messageAr: 'الرسالة يجب أن تكون 10 أحرف على الأقل'
      });
    }

    // Verify teacher exists and is active
    const teacher = await User.findOne({
      _id: teacherId,
      role: 'teacher',
      isActive: true
    });

    if (!teacher) {
      return res.status(404).json({
        success: false,
        message: 'Teacher not found or not available',
        messageAr: 'المعلم غير موجود أو غير متاح'
      });
    }

    // Create direct message
    const directMessage = await DirectMessage.create({
      sender: req.user.id,
      recipient: teacherId,
      subject: subject.trim(),
      message: message.trim(),
      priority: priority || 'medium',
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    });

    // Populate sender and recipient data
    await directMessage.populate([
      { path: 'sender', select: 'firstName lastName profileImage' },
      { path: 'recipient', select: 'firstName lastName profileImage' }
    ]);

    // Create notification for teacher
    try {
      await Notification.createAndSend({
        recipient: teacherId,
        type: 'direct_message',
        title: 'New Message from Student',
        titleAr: 'رسالة جديدة من طالب',
        message: `${req.user.firstName} ${req.user.lastName} sent you a message: ${subject}`,
        messageAr: `أرسل لك ${req.user.firstName} ${req.user.lastName} رسالة: ${subject}`,
        relatedUser: req.user.id,
        actionUrl: `/my-messages?conversation=${req.user.id}`,
        priority: priority || 'medium'
      }, req.app.get('io'));
    } catch (notificationError) {
      console.error('Failed to send notification:', notificationError);
      // Don't fail the message sending if notification fails
    }

    res.status(201).json({
      success: true,
      message: 'Message sent successfully',
      messageAr: 'تم إرسال الرسالة بنجاح',
      data: directMessage
    });
  })
);

// @desc    Get student inbox (messages received by student)
// @route   GET /api/messages/student-inbox
// @access  Private (Student)
router.get('/student-inbox',
  authenticateToken,
  authorizeRoles('student'),
  asyncHandler(async (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const skip = (page - 1) * limit;

    // Build query - get messages where current user is the recipient
    let query = {
      recipient: req.user.id,
      isDeleted: false
    };

    // Search
    if (req.query.search) {
      query.$text = { $search: req.query.search };
    }

    // Filter by read status
    if (req.query.isRead !== undefined) {
      query.isRead = req.query.isRead === 'true';
    }

    // Filter by priority
    if (req.query.priority) {
      query.priority = req.query.priority;
    }

    // Filter by sender (teacher)
    if (req.query.senderId) {
      query.sender = req.query.senderId;
    }

    const messages = await DirectMessage.find(query)
      .populate('sender', 'firstName lastName profileImage email')
      .populate('recipient', 'firstName lastName profileImage')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    const total = await DirectMessage.countDocuments(query);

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
  })
);

// @desc    Get messages for teacher (inbox)
// @route   GET /api/messages/inbox
// @access  Private (Teacher)
router.get('/inbox',
  authenticateToken,
  authorizeRoles('teacher'),
  asyncHandler(async (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;
    const skip = (page - 1) * limit;

    // Build query
    let query = {
      recipient: req.user.id,
      isDeleted: false
    };

    // Search
    if (req.query.search) {
      query.$text = { $search: req.query.search };
    }

    // Filter by read status
    if (req.query.isRead !== undefined) {
      query.isRead = req.query.isRead === 'true';
    }

    // Filter by priority
    if (req.query.priority) {
      query.priority = req.query.priority;
    }

    // Filter by sender
    if (req.query.senderId) {
      query.sender = req.query.senderId;
    }

    const messages = await DirectMessage.find(query)
      .populate('sender', 'firstName lastName profileImage email')
      .populate('recipient', 'firstName lastName profileImage')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    const total = await DirectMessage.countDocuments(query);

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
  })
);

// @desc    Get conversation between teacher and student
// @route   GET /api/messages/conversation/:userId
// @access  Private (Teacher)
router.get('/conversation/:userId',
  authenticateToken,
  authorizeRoles('teacher'),
  asyncHandler(async (req, res) => {
    const { userId } = req.params;
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 20;

    // Verify the other user is a student
    const student = await User.findOne({
      _id: userId,
      role: 'student',
      isActive: true
    });

    if (!student) {
      return res.status(404).json({
        success: false,
        message: 'Student not found',
        messageAr: 'الطالب غير موجود'
      });
    }

    const conversation = await DirectMessage.getConversation(req.user.id, userId, {
      page,
      limit
    });

    // Mark messages from this student as read
    await DirectMessage.markConversationAsRead(req.user.id, userId);

    res.status(200).json({
      success: true,
      data: conversation.messages,
      pagination: conversation.pagination,
      student: {
        _id: student._id,
        firstName: student.firstName,
        lastName: student.lastName,
        profileImage: student.profileImage,
        email: student.email
      }
    });
  })
);

// @desc    Reply to a message
// @route   POST /api/messages/reply
// @access  Private (Teacher)
router.post('/reply',
  authenticateToken,
  authorizeRoles('teacher'),
  asyncHandler(async (req, res) => {
    const { studentId, subject, message, originalMessageId } = req.body;

    // Validation
    if (!studentId) {
      return res.status(400).json({
        success: false,
        message: 'Student ID is required',
        messageAr: 'معرف الطالب مطلوب'
      });
    }

    if (!subject || subject.trim().length < 5) {
      return res.status(400).json({
        success: false,
        message: 'Subject must be at least 5 characters',
        messageAr: 'الموضوع يجب أن يكون 5 أحرف على الأقل'
      });
    }

    if (!message || message.trim().length < 10) {
      return res.status(400).json({
        success: false,
        message: 'Message must be at least 10 characters',
        messageAr: 'الرسالة يجب أن تكون 10 أحرف على الأقل'
      });
    }

    // Verify student exists and is active
    const student = await User.findOne({
      _id: studentId,
      role: 'student',
      isActive: true
    });

    if (!student) {
      return res.status(404).json({
        success: false,
        message: 'Student not found or not available',
        messageAr: 'الطالب غير موجود أو غير متاح'
      });
    }

    // Create reply message
    const replyMessage = await DirectMessage.create({
      sender: req.user.id,
      recipient: studentId,
      subject: subject.trim(),
      message: message.trim(),
      isReply: true,
      originalMessage: originalMessageId || null,
      priority: 'medium',
      ipAddress: req.ip,
      userAgent: req.get('User-Agent')
    });

    // Populate sender and recipient data
    await replyMessage.populate([
      { path: 'sender', select: 'firstName lastName profileImage' },
      { path: 'recipient', select: 'firstName lastName profileImage' }
    ]);

    // Create notification for student
    try {
      await Notification.createAndSend({
        recipient: studentId,
        type: 'teacher_reply',
        title: 'Reply from Teacher',
        titleAr: 'رد من المعلم',
        message: `${req.user.firstName} ${req.user.lastName} replied to your message: ${subject}`,
        messageAr: `رد عليك ${req.user.firstName} ${req.user.lastName} على رسالتك: ${subject}`,
        relatedUser: req.user.id,
        actionUrl: `/teacher-messages?conversation=${req.user.id}`,
        priority: 'medium'
      }, req.app.get('io'));
    } catch (notificationError) {
      console.error('Failed to send notification:', notificationError);
    }

    res.status(201).json({
      success: true,
      message: 'Reply sent successfully',
      messageAr: 'تم إرسال الرد بنجاح',
      data: replyMessage
    });
  })
);

// @desc    Mark message as read
// @route   PUT /api/messages/:id/read
// @access  Private
router.put('/:id/read',
  authenticateToken,
  asyncHandler(async (req, res) => {
    const message = await DirectMessage.findOne({
      _id: req.params.id,
      recipient: req.user.id,
      isDeleted: false
    });

    if (!message) {
      return res.status(404).json({
        success: false,
        message: 'Message not found',
        messageAr: 'الرسالة غير موجودة'
      });
    }

    if (!message.isRead) {
      await message.markAsRead();
    }

    res.status(200).json({
      success: true,
      message: 'Message marked as read',
      messageAr: 'تم تحديد الرسالة كمقروءة',
      data: message
    });
  })
);

// @desc    Delete message
// @route   DELETE /api/messages/:id
// @access  Private
router.delete('/:id',
  authenticateToken,
  asyncHandler(async (req, res) => {
    const message = await DirectMessage.findOne({
      _id: req.params.id,
      $or: [
        { sender: req.user.id },
        { recipient: req.user.id }
      ],
      isDeleted: false
    });

    if (!message) {
      return res.status(404).json({
        success: false,
        message: 'Message not found',
        messageAr: 'الرسالة غير موجودة'
      });
    }

    await message.softDelete(req.user.id);

    res.status(200).json({
      success: true,
      message: 'Message deleted successfully',
      messageAr: 'تم حذف الرسالة بنجاح'
    });
  })
);

// @desc    Get unread message count
// @route   GET /api/messages/unread-count
// @access  Private
router.get('/unread-count',
  authenticateToken,
  asyncHandler(async (req, res) => {
    const count = await DirectMessage.getUnreadCount(req.user.id);

    res.status(200).json({
      success: true,
      data: { count }
    });
  })
);

module.exports = router;