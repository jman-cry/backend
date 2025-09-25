const express = require("express");
const Course = require("../models/Course");
const Payment = require("../models/Payment");
const User = require("../models/User");
const { authenticateToken, authorizeRoles } = require("../middleware/auth");
const { uploadConfigs, handleMulterError } = require("../middleware/upload");
const { uploadToCloudinary } = require("../utils/cloudinary");
const { createTapPayment } = require("../utils/tapPayments");
const { asyncHandler } = require("../middleware/errorHandler");

const router = express.Router();

// @desc    Get all courses (public)
// @route   GET /api/courses
// @access  Public
router.get(
  "/",
  asyncHandler(async (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 12;
    const skip = (page - 1) * limit;

    let query = { isActive: true, isApproved: true };

    // Search
    if (req.query.search) {
      query.$text = { $search: req.query.search };
    }

    // Filters
    if (req.query.category) {
      query.category = req.query.category;
    }

    if (req.query.difficulty) {
      query.difficulty = req.query.difficulty;
    }

    if (req.query.teacher) {
      query.teacher = req.query.teacher;
    }

    // Sort
    let sort = { createdAt: -1 };
    if (req.query.sortBy) {
      switch (req.query.sortBy) {
        case "rating":
          sort = { "rating.average": -1 };
          break;
        case "price":
          sort = { pricePerSession: 1 };
          break;
        case "enrollments":
          sort = { totalEnrollments: -1 };
          break;
      }
    }

    const courses = await Course.find(query)
      .populate(
        "teacher",
        "firstName lastName profileImage specialization experience rating"
      )
      .sort(sort)
      .skip(skip)
      .limit(limit);

    const total = await Course.countDocuments(query);

    res.status(200).json({
      success: true,
      data: courses,
      pagination: {
        current: page,
        pages: Math.ceil(total / limit),
        total,
        limit,
      },
    });
  })
);

// @desc    Get course by ID
// @route   GET /api/courses/:id
// @access  Public
router.get(
  "/:id",
  asyncHandler(async (req, res) => {
    const course = await Course.findById(req.params.id)
      .populate(
        "teacher",
        "firstName lastName profileImage specialization experience rating"
      )
      .populate(
        "sessions.enrolledStudents.student",
        "firstName lastName profileImage"
      );

    if (!course) {
      return res.status(404).json({
        success: false,
        message: "Course not found",
        messageAr: "الدورة غير موجودة",
      });
    }

    // Check if user has enrolled in any session
    let hasEnrolled = false;
    if (req.user) {
      hasEnrolled = course.sessions.some((session) =>
        session.enrolledStudents.some(
          (enrollment) => enrollment.student._id.toString() === req.user.id
        )
      );
    }

    res.status(200).json({
      success: true,
      data: {
        ...course.toObject(),
        hasEnrolled,
      },
    });
  })
);

// @desc    Create course (Teacher)
// @route   POST /api/courses
// @access  Private (Teacher)
router.post(
  "/",
  authenticateToken,
  authorizeRoles("teacher"),
  uploadConfigs.projectFiles,
  handleMulterError,
  asyncHandler(async (req, res) => {
    const courseData = {
      ...req.body,
      teacher: req.user.id,
    };

    // Parse JSON fields
    if (req.body.tags) {
      courseData.tags = JSON.parse(req.body.tags);
    }

    // Handle thumbnail upload
    if (req.files && req.files.thumbnail) {
      try {
        const result = await uploadToCloudinary(req.files.thumbnail[0].buffer, {
          folder: "lms/courses/thumbnails",
          transformation: [
            { width: 800, height: 600, crop: "fill" },
            { quality: "auto", fetch_format: "auto" },
          ],
        });

        courseData.thumbnail = {
          public_id: result.public_id,
          url: result.secure_url,
          originalName: req.files.thumbnail[0].originalname,
        };
      } catch (error) {
        return res.status(400).json({
          success: false,
          message: "Failed to upload thumbnail",
          messageAr: "فشل في رفع الصورة المصغرة",
        });
      }
    }

    const course = await Course.create(courseData);

    res.status(201).json({
      success: true,
      message: "Course created successfully",
      messageAr: "تم إنشاء الدورة بنجاح",
      data: course,
    });
  })
);

// @desc    Update course (Teacher)
// @route   PUT /api/courses/:id
// @access  Private (Teacher)
router.put(
  "/:id",
  authenticateToken,
  authorizeRoles("teacher"),
  uploadConfigs.projectFiles,
  handleMulterError,
  asyncHandler(async (req, res) => {
    const course = await Course.findOne({
      _id: req.params.id,
      teacher: req.user.id,
    });

    if (!course) {
      return res.status(404).json({
        success: false,
        message: "Course not found",
        messageAr: "الدورة غير موجودة",
      });
    }

    const updateData = { ...req.body };

    // Parse JSON fields
    if (req.body.tags) {
      updateData.tags = JSON.parse(req.body.tags);
    }

    // Handle thumbnail upload
    if (req.files && req.files.thumbnail) {
      try {
        const result = await uploadToCloudinary(req.files.thumbnail[0].buffer, {
          folder: "lms/courses/thumbnails",
          transformation: [
            { width: 800, height: 600, crop: "fill" },
            { quality: "auto", fetch_format: "auto" },
          ],
        });

        updateData.thumbnail = {
          public_id: result.public_id,
          url: result.secure_url,
          originalName: req.files.thumbnail[0].originalname,
        };
      } catch (error) {
        return res.status(400).json({
          success: false,
          message: "Failed to upload thumbnail",
          messageAr: "فشل في رفع الصورة المصغرة",
        });
      }
    }

    const updatedCourse = await Course.findByIdAndUpdate(
      req.params.id,
      updateData,
      { new: true, runValidators: true }
    ).populate(
      "teacher",
      "firstName lastName profileImage specialization experience rating"
    );

    res.status(200).json({
      success: true,
      message: "Course updated successfully",
      messageAr: "تم تحديث الدورة بنجاح",
      data: updatedCourse,
    });
  })
);

// @desc    Delete course (Teacher)
// @route   DELETE /api/courses/:id
// @access  Private (Teacher)
router.delete(
  "/:id",
  authenticateToken,
  authorizeRoles("teacher"),
  asyncHandler(async (req, res) => {
    const course = await Course.findOne({
      _id: req.params.id,
      teacher: req.user.id,
    });

    if (!course) {
      return res.status(404).json({
        success: false,
        message: "Course not found",
        messageAr: "الدورة غير موجودة",
      });
    }

    // Check if course has any enrollments
    const hasEnrollments = course.sessions.some(
      (session) => session.enrolledStudents.length > 0
    );

    if (hasEnrollments) {
      return res.status(400).json({
        success: false,
        message: "Cannot delete course with existing enrollments",
        messageAr: "لا يمكن حذف دورة بها طلاب مسجلين",
      });
    }

    await Course.findByIdAndDelete(req.params.id);

    res.status(200).json({
      success: true,
      message: "Course deleted successfully",
      messageAr: "تم حذف الدورة بنجاح",
    });
  })
);

// @desc    Update session (Teacher)
// @route   PUT /api/courses/:courseId/sessions/:sessionId
// @access  Private (Teacher)
router.put(
  "/:courseId/sessions/:sessionId",
  authenticateToken,
  authorizeRoles("teacher"),
  asyncHandler(async (req, res) => {
    const course = await Course.findOne({
      _id: req.params.courseId,
      teacher: req.user.id,
    });

    if (!course) {
      return res.status(404).json({
        success: false,
        message: "Course not found",
        messageAr: "الدورة غير موجودة",
      });
    }

    const session = course.sessions.id(req.params.sessionId);
    if (!session) {
      return res.status(404).json({
        success: false,
        message: "Session not found",
        messageAr: "الجلسة غير موجودة",
      });
    }

    // Check if session has enrollments and is being rescheduled
    if (session.enrolledStudents.length > 0 && req.body.scheduledAt) {
      const newTime = new Date(req.body.scheduledAt);
      if (newTime <= new Date()) {
        return res.status(400).json({
          success: false,
          message: "Cannot reschedule session with enrollments to past time",
          messageAr: "لا يمكن إعادة جدولة جلسة بها طلاب لوقت سابق",
        });
      }
    }

    // Update session fields
    if (req.body.title) session.title = req.body.title;
    if (req.body.description) session.description = req.body.description;
    if (req.body.scheduledAt)
      session.scheduledAt = new Date(req.body.scheduledAt);
    if (req.body.duration) session.duration = parseInt(req.body.duration);
    if (req.body.maxStudents)
      session.maxStudents = parseInt(req.body.maxStudents);

    await course.save();

    res.status(200).json({
      success: true,
      message: "Session updated successfully",
      messageAr: "تم تحديث الجلسة بنجاح",
      data: session,
    });
  })
);

// @desc    Delete session (Teacher)
// @route   DELETE /api/courses/:courseId/sessions/:sessionId
// @access  Private (Teacher)
router.delete(
  "/:courseId/sessions/:sessionId",
  authenticateToken,
  authorizeRoles("teacher"),
  asyncHandler(async (req, res) => {
    const course = await Course.findOne({
      _id: req.params.courseId,
      teacher: req.user.id,
    });

    if (!course) {
      return res.status(404).json({
        success: false,
        message: "Course not found",
        messageAr: "الدورة غير موجودة",
      });
    }

    const session = course.sessions.id(req.params.sessionId);
    if (!session) {
      return res.status(404).json({
        success: false,
        message: "Session not found",
        messageAr: "الجلسة غير موجودة",
      });
    }

    // Check if session has enrollments
    if (session.enrolledStudents.length > 0) {
      return res.status(400).json({
        success: false,
        message: "Cannot delete session with existing enrollments",
        messageAr: "لا يمكن حذف جلسة بها طلاب مسجلين",
      });
    }

    // Check if session is ongoing or completed
    if (["ongoing", "completed"].includes(session.status)) {
      return res.status(400).json({
        success: false,
        message: "Cannot delete ongoing or completed session",
        messageAr: "لا يمكن حذف جلسة جارية أو مكتملة",
      });
    }

    session.deleteOne();
    await course.save();

    res.status(200).json({
      success: true,
      message: "Session deleted successfully",
      messageAr: "تم حذف الجلسة بنجاح",
    });
  })
);

// @desc    Submit course rating (Student)
// @route   POST /api/courses/:id/rate
// @access  Private (Student)
router.post(
  "/:id/rate",
  authenticateToken,
  authorizeRoles("student"),
  asyncHandler(async (req, res) => {
    const { rating, comment } = req.body;

    if (!rating || rating < 1 || rating > 5) {
      return res.status(400).json({
        success: false,
        message: "Rating must be between 1 and 5",
        messageAr: "التقييم يجب أن يكون بين 1 و 5",
      });
    }

    const course = await Course.findById(req.params.id);
    if (!course) {
      return res.status(404).json({
        success: false,
        message: "Course not found",
        messageAr: "الدورة غير موجودة",
      });
    }

    // Check if student has attended at least one session
    const hasAttended = course.sessions.some((session) =>
      session.enrolledStudents.some(
        (enrollment) =>
          enrollment.student.toString() === req.user.id && enrollment.attended
      )
    );

    if (!hasAttended) {
      return res.status(403).json({
        success: false,
        message: "Must attend at least one session to rate the course",
        messageAr: "يجب حضور جلسة واحدة على الأقل لتقييم الدورة",
      });
    }

    // Create or update rating
    const Rating = require("../models/Rating");
    const existingRating = await Rating.findOne({
      user: req.user.id,
      course: course._id,
    });

    if (existingRating) {
      existingRating.score = rating;
      existingRating.review = comment;
      await existingRating.save();
    } else {
      await Rating.create({
        user: req.user.id,
        course: course._id,
        score: rating,
        review: comment,
      });
    }

    // Recalculate course average rating
    await course.calculateAverageRating();

    res.status(200).json({
      success: true,
      message: "Course rating submitted successfully",
      messageAr: "تم إرسال تقييم الدورة بنجاح",
    });
  })
);

// @desc    Add session to course (Teacher)
// @route   POST /api/courses/:id/sessions
// @access  Private (Teacher)
router.post(
  "/:id/sessions",
  authenticateToken,
  authorizeRoles("teacher"),
  asyncHandler(async (req, res) => {
    const course = await Course.findOne({
      _id: req.params.id,
      teacher: req.user.id,
    });

    if (!course) {
      return res.status(404).json({
        success: false,
        message: "Course not found",
        messageAr: "الدورة غير موجودة",
      });
    }

    const sessionData = {
      title: req.body.title,
      description: req.body.description,
      scheduledAt: new Date(req.body.scheduledAt),
      duration: parseInt(req.body.duration),
      maxStudents: parseInt(req.body.maxStudents) || 10,
    };

    // Validate session time is in the future
    if (sessionData.scheduledAt <= new Date()) {
      return res.status(400).json({
        success: false,
        message: "Session must be scheduled for future time",
        messageAr: "يجب جدولة الجلسة لوقت مستقبلي",
      });
    }

    course.sessions.push(sessionData);
    await course.save();

    const newSession = course.sessions[course.sessions.length - 1];

    res.status(201).json({
      success: true,
      message: "Session added successfully",
      messageAr: "تم إضافة الجلسة بنجاح",
      data: newSession,
    });
  })
);

// @desc    Enroll in session (Student)
// @route   POST /api/courses/:courseId/sessions/:sessionId/enroll
// @access  Private (Student)
router.post(
  "/:courseId/sessions/:sessionId/enroll",
  authenticateToken,
  authorizeRoles("student"),
  asyncHandler(async (req, res) => {
    const course = await Course.findById(req.params.courseId);

    if (!course) {
      return res.status(404).json({
        success: false,
        message: "Course not found",
        messageAr: "الدورة غير موجودة",
      });
    }

    const session = course.sessions.id(req.params.sessionId);
    if (!session) {
      return res.status(404).json({
        success: false,
        message: "Session not found",
        messageAr: "الجلسة غير موجودة",
      });
    }

    // Check if session is full
    if (session.enrolledStudents.length >= session.maxStudents) {
      return res.status(400).json({
        success: false,
        message: "Session is full",
        messageAr: "الجلسة ممتلئة",
      });
    }

    // Check if already enrolled
    const isEnrolled = session.enrolledStudents.some(
      (enrollment) => enrollment.student.toString() === req.user.id
    );

    if (isEnrolled) {
      return res.status(400).json({
        success: false,
        message: "Already enrolled in this session",
        messageAr: "مسجل بالفعل في هذه الجلسة",
      });
    }

    // Check if session is in the past
    if (session.scheduledAt <= new Date()) {
      return res.status(400).json({
        success: false,
        message: "Cannot enroll in past sessions",
        messageAr: "لا يمكن التسجيل في جلسات سابقة",
      });
    }

    // Create payment
    const paymentData = {
      user: req.user.id,
      amount: course.pricePerSession,
      type: "course_session",
      description: `Enrollment in session: ${session.title}`,
      course: course._id,
      session: session._id,
      paymentMethod: "hosted_page",
    };

    const payment = await Payment.create(paymentData);

    // Create Tap payment
    const tapPayment = await createTapPayment({
      amount: course.pricePerSession,
      currency: "SAR",
      description: paymentData.description,
      reference: payment.transactionId,
      customer: {
        first_name: req.user.firstName,
        last_name: req.user.lastName,
        email: req.user.email,
        phone: req.user.phoneNumber,
      },
      redirect: {
        url: `${process.env.FRONTEND_URL}/payment-success?payment_id=${payment.transactionId}`,
      },
      metadata: {
        payment_id: payment._id.toString(),
        user_id: req.user.id,
        course_id: course._id.toString(),
        session_id: session._id.toString(),
        type: "course_session",
      },
    });

    // Update payment with Tap payment ID
    payment.tapPaymentId = tapPayment.id;
    payment.status = "redirected";
    await payment.save();

    res.status(200).json({
      success: true,
      message: "Payment initiated",
      messageAr: "تم بدء عملية الدفع",
      data: {
        paymentId: payment._id,
        redirectUrl: tapPayment.transaction.url,
      },
    });
  })
);

// @desc    Get teacher's courses
// @route   GET /api/courses/teacher/my-courses
// @access  Private (Teacher)
router.get(
  "/teacher/my-courses",
  authenticateToken,
  authorizeRoles("teacher"),
  asyncHandler(async (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;

    const courses = await Course.find({ teacher: req.user.id })
      .populate(
        "sessions.enrolledStudents.student",
        "firstName lastName profileImage"
      )
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    const total = await Course.countDocuments({ teacher: req.user.id });

    res.status(200).json({
      success: true,
      data: courses,
      pagination: {
        current: page,
        pages: Math.ceil(total / limit),
        total,
        limit,
      },
    });
  })
);

// @desc    Get student's enrolled sessions
// @route   GET /api/courses/student/my-sessions
// @access  Private (Student)
router.get(
  "/student/my-sessions",
  authenticateToken,
  authorizeRoles("student"),
  asyncHandler(async (req, res) => {
    const courses = await Course.find({
      "sessions.enrolledStudents.student": req.user.id,
    })
      .populate("teacher", "firstName lastName profileImage specialization")
      .populate(
        "sessions.enrolledStudents.student",
        "firstName lastName profileImage"
      );

    // Filter sessions where user is enrolled
    const enrolledSessions = [];
    courses.forEach((course) => {
      course.sessions.forEach((session) => {
        const enrollment = session.enrolledStudents.find(
          (enrollment) => enrollment.student._id.toString() === req.user.id
        );
        if (enrollment) {
          enrolledSessions.push({
            ...session.toObject(),
            course: {
              _id: course._id,
              title: course.title,
              teacher: course.teacher,
            },
            enrollment,
          });
        }
      });
    });

    // Sort by scheduled time
    enrolledSessions.sort(
      (a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt)
    );

    res.status(200).json({
      success: true,
      data: enrolledSessions,
    });
  })
);

// @desc    Start session (Teacher)
// @route   POST /api/courses/:courseId/sessions/:sessionId/start
// @access  Private (Teacher)
router.post(
  "/:courseId/sessions/:sessionId/start",
  authenticateToken,
  authorizeRoles("teacher"),
  asyncHandler(async (req, res) => {
    const course = await Course.findOne({
      _id: req.params.courseId,
      teacher: req.user.id,
    });

    if (!course) {
      return res.status(404).json({
        success: false,
        message: "Course not found",
        messageAr: "الدورة غير موجودة",
      });
    }

    const session = course.sessions.id(req.params.sessionId);
    if (!session) {
      return res.status(404).json({
        success: false,
        message: "Session not found",
        messageAr: "الجلسة غير موجودة",
      });
    }

    if (session.status !== "scheduled") {
      return res.status(400).json({
        success: false,
        message: "Session cannot be started",
        messageAr: "لا يمكن بدء الجلسة",
      });
    }

    // Update session status
    session.status = "ongoing";
    session.startedAt = new Date();
    await course.save();

    res.status(200).json({
      success: true,
      message: "Session started successfully",
      messageAr: "تم بدء الجلسة بنجاح",
      data: session,
    });
  })
);

// @desc    End session (Teacher)
// @route   POST /api/courses/:courseId/sessions/:sessionId/end
// @access  Private (Teacher)
router.post(
  "/:courseId/sessions/:sessionId/end",
  authenticateToken,
  authorizeRoles("teacher"),
  asyncHandler(async (req, res) => {
    const course = await Course.findOne({
      _id: req.params.courseId,
      teacher: req.user.id,
    });

    if (!course) {
      return res.status(404).json({
        success: false,
        message: "Course not found",
        messageAr: "الدورة غير موجودة",
      });
    }

    const session = course.sessions.id(req.params.sessionId);
    if (!session) {
      return res.status(404).json({
        success: false,
        message: "Session not found",
        messageAr: "الجلسة غير موجودة",
      });
    }

    if (session.status !== "ongoing") {
      return res.status(400).json({
        success: false,
        message: "Session is not currently ongoing",
        messageAr: "الجلسة ليست جارية حالياً",
      });
    }

    // Calculate actual duration
    const actualDuration = Math.round(
      (new Date() - session.startedAt) / (1000 * 60)
    );

    // Update session
    session.status = "completed";
    session.endedAt = new Date();
    session.actualDuration = actualDuration;

    // Calculate and add teacher earnings
    const earnings = session.calculateTeacherEarnings();

    // Update teacher earnings
    await User.findByIdAndUpdate(course.teacher, {
      $inc: {
        "earnings.total": earnings,
        "earnings.pending": earnings,
      },
    });

    // Create teacher earning record
    await Payment.create({
      user: course.teacher,
      amount: earnings,
      type: "teacher_earning_from_session",
      description: `Earnings from session: ${session.title}`,
      status: "completed",
      completedAt: new Date(),
      course: course._id,
      session: session._id,
      metadata: {
        session_id: session._id,
        course_id: course._id,
        students_count: session.enrolledStudents.length,
        duration: actualDuration,
      },
    });

    await course.save();

    res.status(200).json({
      success: true,
      message: "Session ended successfully",
      messageAr: "تم إنهاء الجلسة بنجاح",
      data: session,
    });
  })
);

// @desc    Join session (Student)
// @route   POST /api/courses/:courseId/sessions/:sessionId/join
// @access  Private (Student)
router.post(
  "/:courseId/sessions/:sessionId/join",
  authenticateToken,
  authorizeRoles("student"),
  asyncHandler(async (req, res) => {
    const course = await Course.findById(req.params.courseId);

    if (!course) {
      return res.status(404).json({
        success: false,
        message: "Course not found",
        messageAr: "الدورة غير موجودة",
      });
    }

    const session = course.sessions.id(req.params.sessionId);
    if (!session) {
      return res.status(404).json({
        success: false,
        message: "Session not found",
        messageAr: "الجلسة غير موجودة",
      });
    }

    // Check if student is enrolled
    const enrollment = session.enrolledStudents.find(
      (enrollment) => enrollment.student.toString() === req.user.id
    );

    if (!enrollment) {
      return res.status(403).json({
        success: false,
        message: "Not enrolled in this session",
        messageAr: "غير مسجل في هذه الجلسة",
      });
    }

    // Check if session is available to join
    if (!["scheduled", "ongoing"].includes(session.status)) {
      return res.status(400).json({
        success: false,
        message: "Session is not available to join",
        messageAr: "الجلسة غير متاحة للانضمام",
      });
    }

    // Mark attendance
    await session.markAttendance(req.user.id, true);
    await session.logConnection(req.user.id, "joined");

    res.status(200).json({
      success: true,
      message: "Joined session successfully",
      messageAr: "تم الانضمام للجلسة بنجاح",
      data: {
        roomId: session.roomId,
        session: session,
      },
    });
  })
);

// @desc    Leave session (Student)
// @route   POST /api/courses/:courseId/sessions/:sessionId/leave
// @access  Private (Student)
router.post(
  "/:courseId/sessions/:sessionId/leave",
  authenticateToken,
  authorizeRoles("student"),
  asyncHandler(async (req, res) => {
    const course = await Course.findById(req.params.courseId);

    if (!course) {
      return res.status(404).json({
        success: false,
        message: "Course not found",
        messageAr: "الدورة غير موجودة",
      });
    }

    const session = course.sessions.id(req.params.sessionId);
    if (!session) {
      return res.status(404).json({
        success: false,
        message: "Session not found",
        messageAr: "الجلسة غير موجودة",
      });
    }

    // Mark as left
    await session.markAttendance(req.user.id, false);
    await session.logConnection(req.user.id, "left");

    res.status(200).json({
      success: true,
      message: "Left session successfully",
      messageAr: "تم مغادرة الجلسة بنجاح",
    });
  })
);

// @desc    Submit session feedback (Student)
// @route   POST /api/courses/:courseId/sessions/:sessionId/feedback
// @access  Private (Student)
router.post(
  "/:courseId/sessions/:sessionId/feedback",
  authenticateToken,
  authorizeRoles("student"),
  asyncHandler(async (req, res) => {
    const { rating, comment } = req.body;

    if (!rating || rating < 1 || rating > 5) {
      return res.status(400).json({
        success: false,
        message: "Rating must be between 1 and 5",
        messageAr: "التقييم يجب أن يكون بين 1 و 5",
      });
    }

    const course = await Course.findById(req.params.courseId);
    const session = course.sessions.id(req.params.sessionId);

    if (!session) {
      return res.status(404).json({
        success: false,
        message: "Session not found",
        messageAr: "الجلسة غير موجودة",
      });
    }

    // Check if student attended
    const enrollment = session.enrolledStudents.find(
      (enrollment) => enrollment.student.toString() === req.user.id
    );

    if (!enrollment || !enrollment.attended) {
      return res.status(403).json({
        success: false,
        message: "Must attend session to provide feedback",
        messageAr: "يجب حضور الجلسة لتقديم التقييم",
      });
    }

    // Add or update feedback
    const existingFeedback = session.feedback.find(
      (fb) => fb.student.toString() === req.user.id
    );

    if (existingFeedback) {
      existingFeedback.rating = rating;
      existingFeedback.comment = comment;
    } else {
      session.feedback.push({
        student: req.user.id,
        rating,
        comment,
      });
    }

    await course.save();

    res.status(200).json({
      success: true,
      message: "Feedback submitted successfully",
      messageAr: "تم إرسال التقييم بنجاح",
    });
  })
);

module.exports = router;
