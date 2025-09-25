const express = require('express');
const VideoCall = require('../models/VideoCall');
const { authorizeRoles } = require('../middleware/auth');
const { asyncHandler } = require('../middleware/errorHandler');

const router = express.Router();

// @desc    Get call details
// @route   GET /api/video-calls/:id
// @access  Private
router.get('/:id', asyncHandler(async (req, res) => {
  const call = await VideoCall.findOne({
    $or: [
      { _id: req.params.id },
      { callId: req.params.id }
    ]
  })
  .populate('teacher', 'firstName lastName profileImage specialization')
  .populate('students', 'firstName lastName profileImage');

  if (!call) {
    return res.status(404).json({
      success: false,
      message: 'Call not found',
      messageAr: 'المكالمة غير موجودة'
    });
  }

  // Check if user is participant
  const isParticipant = call.teacher._id.toString() === req.user.id || 
                       call.students.some(student => student._id.toString() === req.user.id);

  if (!isParticipant) {
    return res.status(403).json({
      success: false,
      message: 'Access denied. You are not a participant in this call.',
      messageAr: 'الوصول مرفوض. أنت لست مشارك في هذه المكالمة.'
    });
  }

  res.status(200).json({
    success: true,
    data: call
  });
}));

// @desc    Start call (Teacher only)
// @route   POST /api/video-calls/:id/start
// @access  Private (Teacher)
router.post('/:id/start', authorizeRoles('teacher'), asyncHandler(async (req, res) => {
  const call = await VideoCall.findOne({
    $or: [
      { _id: req.params.id },
      { callId: req.params.id }
    ],
    teacher: req.user.id
  });

  if (!call) {
    return res.status(404).json({
      success: false,
      message: 'Call not found',
      messageAr: 'المكالمة غير موجودة'
    });
  }

  if (call.status !== 'accepted') {
    return res.status(400).json({
      success: false,
      message: 'Call must be accepted before starting',
      messageAr: 'يجب قبول المكالمة قبل بدئها'
    });
  }

  // Update call status
  call.status = 'ongoing';
  call.startedAt = new Date();
  await call.save();

  res.status(200).json({
    success: true,
    message: 'Call started successfully',
    messageAr: 'تم بدء المكالمة بنجاح',
    data: call
  });
}));

// @desc    End call (Teacher only)
// @route   POST /api/video-calls/:id/end
// @access  Private (Teacher)
router.post('/:id/end', authorizeRoles('teacher'), asyncHandler(async (req, res) => {
  const call = await VideoCall.findOne({
    $or: [
      { _id: req.params.id },
      { callId: req.params.id }
    ],
    teacher: req.user.id
  });

  if (!call) {
    return res.status(404).json({
      success: false,
      message: 'Call not found',
      messageAr: 'المكالمة غير موجودة'
    });
  }

  if (call.status !== 'ongoing') {
    return res.status(400).json({
      success: false,
      message: 'Call is not currently ongoing',
      messageAr: 'المكالمة ليست جارية حالياً'
    });
  }

  // Calculate actual duration
  const actualDuration = Math.round((new Date() - call.startedAt) / (1000 * 60)); // in minutes

  // Update call status
  call.status = 'completed';
  call.endedAt = new Date();
  call.actualDuration = actualDuration;
  await call.save();

  // Add earnings to teacher
  const earnings = call.calculateTeacherEarnings();
  await User.findByIdAndUpdate(call.teacher, {
    $inc: { 
      'earnings.total': earnings,
      'earnings.pending': earnings
    }
  });

  // Create teacher earning record
  await Payment.create({
    user: call.teacher,
    amount: earnings,
    type: 'teacher_earning_from_call',
    description: `Earnings from call: ${call.subject}`,
    status: 'completed',
    completedAt: new Date(),
    videoCall: call._id,
    metadata: {
      call_id: call._id,
      call_type: call.type,
      teacher_id: call.teacher,
      duration: actualDuration,
      points_used: call.pointsUsed
    }
  });

  res.status(200).json({
    success: true,
    message: 'Call ended successfully',
    messageAr: 'تم إنهاء المكالمة بنجاح',
    data: call
  });
}));

// @desc    Join call (Student)
// @route   POST /api/video-calls/:id/join
// @access  Private (Student)
router.post('/:id/join', authorizeRoles('student'), asyncHandler(async (req, res) => {
  const call = await VideoCall.findOne({
    $or: [
      { _id: req.params.id },
      { callId: req.params.id }
    ],
    students: req.user.id
  });

  if (!call) {
    return res.status(404).json({
      success: false,
      message: 'Call not found or you are not invited',
      messageAr: 'المكالمة غير موجودة أو أنت غير مدعو'
    });
  }

  if (!['accepted', 'ongoing'].includes(call.status)) {
    return res.status(400).json({
      success: false,
      message: 'Call is not available to join',
      messageAr: 'المكالمة غير متاحة للانضمام'
    });
  }

  // Add participant
  await call.addParticipant(req.user.id);

  res.status(200).json({
    success: true,
    message: 'Joined call successfully',
    messageAr: 'تم الانضمام للمكالمة بنجاح',
    data: call
  });
}));

// @desc    Leave call (Student)
// @route   POST /api/video-calls/:id/leave
// @access  Private (Student)
router.post('/:id/leave', authorizeRoles('student'), asyncHandler(async (req, res) => {
  const call = await VideoCall.findOne({
    $or: [
      { _id: req.params.id },
      { callId: req.params.id }
    ],
    students: req.user.id
  });

  if (!call) {
    return res.status(404).json({
      success: false,
      message: 'Call not found',
      messageAr: 'المكالمة غير موجودة'
    });
  }

  // Remove participant
  await call.removeParticipant(req.user.id);

  res.status(200).json({
    success: true,
    message: 'Left call successfully',
    messageAr: 'تم مغادرة المكالمة بنجاح'
  });
}));


// @desc    Add feedback to call
// @route   POST /api/video-calls/:id/feedback
// @access  Private
router.post('/:id/feedback', asyncHandler(async (req, res) => {
  const { rating, comment } = req.body;

  if (!rating || rating < 1 || rating > 5) {
    return res.status(400).json({
      success: false,
      message: 'Rating must be between 1 and 5',
      messageAr: 'التقييم يجب أن يكون بين 1 و 5'
    });
  }

  const call = await VideoCall.findOne({
    $or: [
      { _id: req.params.id },
      { callId: req.params.id }
    ]
  });

  if (!call) {
    return res.status(404).json({
      success: false,
      message: 'Call not found',
      messageAr: 'المكالمة غير موجودة'
    });
  }

  // Check if user is participant
  const isParticipant = call.teacher.toString() === req.user.id || 
                       call.students.some(student => student.toString() === req.user.id);

  if (!isParticipant) {
    return res.status(403).json({
      success: false,
      message: 'Access denied. You are not a participant in this call.',
      messageAr: 'الوصول مرفوض. أنت لست مشارك في هذه المكالمة.'
    });
  }

  if (call.status !== 'completed') {
    return res.status(400).json({
      success: false,
      message: 'Can only provide feedback for completed calls',
      messageAr: 'يمكن تقديم التقييم للمكالمات المكتملة فقط'
    });
  }

  // Check if user has already provided feedback
  const existingFeedback = call.feedback.find(fb => fb.user.toString() === req.user.id);

  if (existingFeedback) {
    // Update existing feedback
    existingFeedback.rating = rating;
    existingFeedback.comment = comment;
  } else {
    // Add new feedback
    call.feedback.push({
      user: req.user.id,
      rating,
      comment
    });
  }

  await call.save();

  res.status(200).json({
    success: true,
    message: 'Feedback submitted successfully',
    messageAr: 'تم إرسال التقييم بنجاح'
  });
}));

module.exports = router;