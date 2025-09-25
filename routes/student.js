const express = require("express");
const User = require("../models/User");
const Project = require("../models/Project");
const VideoCall = require("../models/VideoCall");
const Payment = require("../models/Payment");
const Rating = require("../models/Rating");
const FriendRequest = require("../models/FriendRequest");
const { authorizeRoles } = require("../middleware/auth");
const {
  paymentValidations,
  ratingValidations,
} = require("../middleware/validation");
const { asyncHandler } = require("../middleware/errorHandler");
const { createTapPayment } = require("../utils/tapPayments");

const router = express.Router();

// @desc    Get student dashboard data
// @route   GET /api/student/dashboard
// @access  Private (Student)
router.get(
  "/dashboard",
  authorizeRoles("student"),
  asyncHandler(async (req, res) => {
    const userId = req.user.id;

    // Get user's purchased projects and recordings
    const user = await User.findById(userId).populate(
      "purchasedProjects",
      "title price createdAt thumbnail"
    );

    // Get upcoming calls
    const upcomingCalls = await VideoCall.countDocuments({
      students: userId,
      status: { $in: ["accepted", "scheduled"] },
      scheduledAt: { $gte: new Date() },
    });

    // Get completed calls
    const completedCalls = await VideoCall.countDocuments({
      students: userId,
      status: "completed",
    });

    // Get friends count
    const friendsCount = user.friends.length;

    // Get recent purchases
    const recentPurchases = await Payment.find({
      user: userId,
      status: "completed",
      type: "project_purchase",
    })
      .sort({ createdAt: -1 })
      .limit(5)
      .populate("project", "title");

    const dashboardData = {
      purchases: {
        projects: user.purchasedProjects.length,
      },
      calls: {
        upcoming: upcomingCalls,
        completed: completedCalls,
      },
      points: {
        oneToOne: user.oneToOneCallPoints,
        group: user.groupCallPoints,
      },
      friends: friendsCount,
      recentPurchases: recentPurchases.map((purchase) => ({
        _id: purchase._id,
        amount: purchase.amount,
        description: purchase.description,
        itemName: purchase.project?.title,
        createdAt: purchase.createdAt,
      })),
    };

    res.status(200).json({
      success: true,
      data: dashboardData,
    });
  })
);

// @desc    Browse projects
// @route   GET /api/student/projects
// @access  Private (Student, Admin)
router.get(
  "/projects",
  authorizeRoles("student", "admin"),
  asyncHandler(async (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 12;
    const skip = (page - 1) * limit;

    // Build query
    let query = { isApproved: true, isPublished: true };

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

    if (req.query.minPrice || req.query.maxPrice) {
      query.price = {};
      if (req.query.minPrice) query.price.$gte = parseFloat(req.query.minPrice);
      if (req.query.maxPrice) query.price.$lte = parseFloat(req.query.maxPrice);
    }

    // Sort
    let sort = { createdAt: -1 };
    if (req.query.sortBy) {
      switch (req.query.sortBy) {
        case "rating":
          sort = { "rating.average": -1 };
          break;
        case "enrollments":
          sort = { totalEnrollments: -1 };
          break;
        case "price":
          sort = { price: 1 };
          break;
        case "title":
          sort = { title: 1 };
          break;
      }
    }

    const projects = await Project.find(query)
      .populate(
        "teacher",
        "firstName lastName profileImage specialization experience"
      )
      .sort(sort)
      .skip(skip)
      .limit(limit);

    const total = await Project.countDocuments(query);

    res.status(200).json({
      success: true,
      data: projects,
      pagination: {
        current: page,
        pages: Math.ceil(total / limit),
        total,
        limit,
      },
    });
  })
);

// @desc    Get project details
// @route   GET /api/student/projects/:id
// @access  Private (Student)
router.get(
  "/projects/:id",
  authorizeRoles("student"),
  asyncHandler(async (req, res) => {
    const project = await Project.findById(req.params.id)
      .populate(
        "teacher",
        "firstName lastName profileImage specialization experience rating"
      )
      .populate({
        path: "sections",
        options: { sort: { order: 1 } },
      });

    if (!project) {
      return res.status(404).json({
        success: false,
        message: "Project not found",
        messageAr: "المشروع غير موجود",
      });
    }

    // Check if user has purchased this project
    const hasPurchased = req.user.purchasedProjects.includes(project._id);

    // Increment views
    await Project.findByIdAndUpdate(req.params.id, { $inc: { views: 1 } });

    res.status(200).json({
      success: true,
      data: {
        ...project.toObject(),
        hasPurchased,
      },
    });
  })
);

// @desc    Purchase project
// @route   POST /api/student/projects/:id/purchase
// @access  Private (Student)
router.post(
  "/projects/:id/purchase",
  authorizeRoles("student"),
  asyncHandler(async (req, res) => {
    const project = await Project.findById(req.params.id);

    if (!project) {
      return res.status(404).json({
        success: false,
        message: "Project not found",
        messageAr: "المشروع غير موجود",
      });
    }

    if (!project.isApproved) {
      return res.status(400).json({
        success: false,
        message: "Project is not approved for purchase",
        messageAr: "المشروع غير معتمد للشراء",
      });
    }

    // Check if already purchased
    if (req.user.purchasedProjects.includes(project._id)) {
      return res.status(400).json({
        success: false,
        message: "Project already purchased",
        messageAr: "تم شراء المشروع بالفعل",
      });
    }

    // Create payment
    const paymentData = {
      user: req.user.id,
      amount: project.price,
      type: "project_purchase",
      description: `Purchase project: ${project.title}`,
      project: project._id,
      paymentMethod: req.body.paymentMethod || "hosted_page",
    };

    const payment = await Payment.create(paymentData);

    // Create Tap payment
    const tapPayment = await createTapPayment({
      amount: project.price,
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
        project_id: project._id.toString(),
        type: "project_purchase",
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

// @desc    Rate project
// @route   POST /api/student/projects/:id/rate
// @access  Private (Student)
router.post(
  "/projects/:id/rate",
  authorizeRoles("student"),
  ratingValidations.create,
  asyncHandler(async (req, res) => {
    const { score, review } = req.body;
    const projectId = req.params.id;

    // Check if user has purchased the project
    if (!req.user.purchasedProjects.includes(projectId)) {
      return res.status(403).json({
        success: false,
        message: "You must purchase the project before rating it",
        messageAr: "يجب شراء المشروع قبل تقييمه",
      });
    }

    // Check if user has already rated this project
    const existingRating = await Rating.findOne({
      user: req.user.id,
      project: projectId,
    });

    if (existingRating) {
      // Update existing rating
      existingRating.score = score;
      existingRating.review = review;
      await existingRating.save();
    } else {
      // Create new rating
      await Rating.create({
        user: req.user.id,
        project: projectId,
        score,
        review,
      });
    }

    res.status(200).json({
      success: true,
      message: "Rating submitted successfully",
      messageAr: "تم إرسال التقييم بنجاح",
    });
  })
);

// @desc    Get available teachers
// @route   GET /api/student/teachers/available
// @access  Private (Student, Admin)
router.get(
  "/teachers/available",
  authorizeRoles("student", "admin"),
  asyncHandler(async (req, res) => {
    const teachers = await User.find({
      role: "teacher",
      isActive: true,
      isAvailableForCalls: true,
    }).select(
      "firstName lastName profileImage specialization experience rating"
    );

    res.status(200).json({
      success: true,
      data: teachers,
    });
  })
);

// @desc    Get my call points
// @route   GET /api/student/points
// @access  Private (Student)
router.get(
  "/points",
  authorizeRoles("student"),
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.user.id).select(
      "oneToOneCallPoints groupCallPoints"
    );

    res.status(200).json({
      success: true,
      data: {
        oneToOnePoints: user.oneToOneCallPoints,
        groupPoints: user.groupCallPoints,
      },
    });
  })
);

// @desc    Purchase call points
// @route   POST /api/student/points/purchase
// @access  Private (Student)
router.post(
  "/points/purchase",
  authorizeRoles("student"),
  paymentValidations.purchasePoints,
  asyncHandler(async (req, res) => {
    const { type, points, paymentMethod } = req.body;

    // Calculate price
    const pricePerPoint = type === "one_to_one_points" ? 150 : 100; // SAR
    const totalAmount = points * pricePerPoint;

    // Create payment record
    const paymentData = {
      user: req.user.id,
      amount: totalAmount,
      type,
      description: `Purchase ${points} ${type.replace("_", " ")} points`,
      pointsPurchased: points,
      pointsType: type,
      paymentMethod: paymentMethod || "hosted_page",
    };

    const payment = await Payment.create(paymentData);

    // Create Tap payment
    const tapPayment = await createTapPayment({
      amount: totalAmount,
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
        type: "points_purchase",
        points_type: type,
        points_amount: points,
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

// @desc    Get my calls
// @route   GET /api/student/calls
// @access  Private (Student)
router.get(
  "/calls",
  authorizeRoles("student"),
  asyncHandler(async (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;

    let query = { students: req.user.id };

    // Filter by status
    if (req.query.status) {
      query.status = req.query.status;
    }

    // Filter by type
    if (req.query.type) {
      query.type = req.query.type;
    }

    const calls = await VideoCall.find(query)
      .populate("teacher", "firstName lastName profileImage specialization")
      .populate("students", "firstName lastName profileImage")
      .sort({ scheduledAt: -1 })
      .skip(skip)
      .limit(limit);

    const total = await VideoCall.countDocuments(query);

    res.status(200).json({
      success: true,
      data: calls,
      pagination: {
        current: page,
        pages: Math.ceil(total / limit),
        total,
        limit,
      },
    });
  })
);

// @desc    Schedule one-to-one call
// @route   POST /api/student/calls/one-to-one
// @access  Private (Student)
router.post(
  "/calls/one-to-one",
  authorizeRoles("student"),
  asyncHandler(async (req, res) => {
    const { teacherId, subject, description, scheduledAt } = req.body;

    // Check if user has enough points
    if (req.user.oneToOneCallPoints < 1) {
      return res.status(400).json({
        success: false,
        message: "Insufficient one-to-one call points",
        messageAr: "نقاط المكالمات الفردية غير كافية",
      });
    }

    // Validate teacher
    const teacher = await User.findOne({
      _id: teacherId,
      role: "teacher",
      isActive: true,
      isAvailableForCalls: true,
    });

    if (!teacher) {
      return res.status(404).json({
        success: false,
        message: "Teacher not found or not available",
        messageAr: "المعلم غير موجود أو غير متاح",
      });
    }

    // Validate that we have at least one student besides the scheduler for group calls
    // Create video call
    const videoCall = await VideoCall.create({
      type: "one-to-one",
      subject,
      description,
      teacher: teacherId,
      students: [req.user.id],
      scheduledAt: new Date(scheduledAt),
      pointsUsed: 1,
      pointType: "one_to_one_points",
    });

    // Deduct points from user
    await User.findByIdAndUpdate(req.user.id, {
      $inc: { oneToOneCallPoints: -1 },
    });

    res.status(201).json({
      success: true,
      message: "Call scheduled successfully",
      messageAr: "تم جدولة المكالمة بنجاح",
      data: videoCall,
    });
  })
);

// @desc    Schedule group call
// @route   POST /api/student/calls/group
// @access  Private (Student)
router.post(
  "/calls/group",
  authorizeRoles("student"),
  asyncHandler(async (req, res) => {
    const { teacherId, subject, description, scheduledAt, students } = req.body;

    // All participants including the scheduler (remove duplicates)
    const allParticipants = [...new Set([req.user.id, ...(students || [])])];

    // Check if all participants have enough group call points
    const participantUsers = await User.find({
      _id: { $in: allParticipants },
      role: "student",
      isActive: true,
    });

    if (participantUsers.length !== allParticipants.length) {
      return res.status(400).json({
        success: false,
        message: "Some participants are not valid or not active",
        messageAr: "بعض المشاركين غير صحيحين أو غير نشطين",
      });
    }

    // Check if all participants have sufficient points
    const insufficientPointsUsers = participantUsers.filter(
      (user) => user.groupCallPoints < 1
    );

    if (insufficientPointsUsers.length > 0) {
      const userNames = insufficientPointsUsers
        .map((user) => `${user.firstName} ${user.lastName}`)
        .join(", ");

      return res.status(400).json({
        success: false,
        message: `Insufficient group call points for: ${userNames}`,
        messageAr: `نقاط المكالمات الجماعية غير كافية للمستخدمين: ${userNames}`,
      });
    }

    // Validate teacher
    const teacher = await User.findOne({
      _id: teacherId,
      role: "teacher",
      isActive: true,
      isAvailableForCalls: true,
    });

    if (!teacher) {
      return res.status(404).json({
        success: false,
        message: "Teacher not found or not available",
        messageAr: "المعلم غير موجود أو غير متاح",
      });
    }

    // Create video call
    const videoCall = await VideoCall.create({
      type: "group",
      subject,
      description,
      teacher: teacherId,
      students: allParticipants,
      scheduledAt: new Date(scheduledAt),
      pointsUsed: 1,
      pointType: "group_points",
    });

    // Deduct points from all participants (including the scheduler)
    const bulkOps = allParticipants.map((participantId) => ({
      updateOne: {
        filter: { _id: participantId },
        update: { $inc: { groupCallPoints: -1 } },
      },
    }));

    await User.bulkWrite(bulkOps);

    // Log the point deduction for debugging
    console.log(
      `✅ Deducted 1 group call point from ${allParticipants.length} participants:`,
      allParticipants
    );

    res.status(201).json({
      success: true,
      message: "Group call scheduled successfully",
      messageAr: "تم جدولة المكالمة الجماعية بنجاح",
      data: videoCall,
    });
  })
);

// @desc    Get friends
// @route   GET /api/student/friends
// @access  Private (Student)
router.get(
  "/friends",
  authorizeRoles("student"),
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.user.id).populate(
      "friends",
      "firstName lastName email profileImage"
    );

    res.status(200).json({
      success: true,
      data: user.friends,
    });
  })
);

// @desc    Get friend requests
// @route   GET /api/student/friend-requests
// @access  Private (Student)
router.get(
  "/friend-requests",
  authorizeRoles("student"),
  asyncHandler(async (req, res) => {
    const requests = await FriendRequest.find({
      to: req.user.id,
      status: "pending",
    }).populate("from", "firstName lastName email profileImage");

    res.status(200).json({
      success: true,
      data: requests,
    });
  })
);

// @desc    Send friend request
// @route   POST /api/student/friend-requests/send
// @access  Private (Student)
router.post(
  "/friend-requests/send",
  authorizeRoles("student"),
  asyncHandler(async (req, res) => {
    const { userId } = req.body;

    if (userId === req.user.id) {
      return res.status(400).json({
        success: false,
        message: "Cannot send friend request to yourself",
        messageAr: "لا يمكن إرسال طلب صداقة لنفسك",
      });
    }

    // Check if target user exists and is a student
    const targetUser = await User.findOne({
      _id: userId,
      role: "student",
      isActive: true,
    });

    if (!targetUser) {
      return res.status(404).json({
        success: false,
        message: "User not found",
        messageAr: "المستخدم غير موجود",
      });
    }

    // Check if already friends
    const areFriends = await FriendRequest.checkFriendship(req.user.id, userId);
    if (areFriends) {
      return res.status(400).json({
        success: false,
        message: "Already friends with this user",
        messageAr: "أنت صديق لهذا المستخدم بالفعل",
      });
    }

    // Check if request already exists
    const existingRequest = await FriendRequest.checkExistingRequest(
      req.user.id,
      userId
    );
    if (existingRequest) {
      return res.status(400).json({
        success: false,
        message: "Friend request already exists",
        messageAr: "طلب الصداقة موجود بالفعل",
      });
    }

    // Create friend request
    const friendRequest = await FriendRequest.create({
      from: req.user.id,
      to: userId,
    });

    res.status(201).json({
      success: true,
      message: "Friend request sent successfully",
      messageAr: "تم إرسال طلب الصداقة بنجاح",
      data: friendRequest,
    });
  })
);

// @desc    Respond to friend request
// @route   POST /api/student/friend-requests/respond
// @access  Private (Student)
router.post(
  "/friend-requests/respond",
  authorizeRoles("student"),
  asyncHandler(async (req, res) => {
    const { requestId, status } = req.body;

    if (!["accepted", "rejected"].includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid status. Must be accepted or rejected",
        messageAr: "حالة غير صحيحة. يجب أن تكون مقبولة أو مرفوضة",
      });
    }

    const friendRequest = await FriendRequest.findOne({
      _id: requestId,
      to: req.user.id,
      status: "pending",
    });

    if (!friendRequest) {
      return res.status(404).json({
        success: false,
        message: "Friend request not found",
        messageAr: "طلب الصداقة غير موجود",
      });
    }

    // Update request status
    friendRequest.status = status;
    await friendRequest.save();

    res.status(200).json({
      success: true,
      message: `Friend request ${status} successfully`,
      messageAr: `تم ${
        status === "accepted" ? "قبول" : "رفض"
      } طلب الصداقة بنجاح`,
    });
  })
);

// @desc    Search user by email
// @route   GET /api/student/users/search
// @access  Private (Student)
router.get(
  "/users/search",
  authorizeRoles("student"),
  asyncHandler(async (req, res) => {
    const { email } = req.query;

    if (!email) {
      return res.status(400).json({
        success: false,
        message: "Email parameter is required",
        messageAr: "معامل البريد الإلكتروني مطلوب",
      });
    }

    const user = await User.findOne({
      email: email.toLowerCase(),
      role: "student",
      isActive: true,
      _id: { $ne: req.user.id }, // Exclude current user
    }).select("firstName lastName email profileImage");

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
        messageAr: "المستخدم غير موجود",
      });
    }

    res.status(200).json({
      success: true,
      data: user,
    });
  })
);

// @desc    Remove friend
// @route   DELETE /api/student/friends/:id
// @access  Private (Student)
router.delete(
  "/friends/:id",
  authorizeRoles("student"),
  asyncHandler(async (req, res) => {
    const friendId = req.params.id;
    const userId = req.user.id;

    if (friendId === userId) {
      return res.status(400).json({
        success: false,
        message: "Cannot remove yourself as a friend",
        messageAr: "لا يمكن إزالة نفسك كصديق",
      });
    }

    // Check if the friend exists and is actually a friend
    const user = await User.findById(userId);
    const friend = await User.findById(friendId);

    if (!friend) {
      return res.status(404).json({
        success: false,
        message: "Friend not found",
        messageAr: "الصديق غير موجود",
      });
    }

    if (!user.friends.includes(friendId)) {
      return res.status(400).json({
        success: false,
        message: "User is not in your friends list",
        messageAr: "المستخدم ليس في قائمة أصدقائك",
      });
    }

    // Remove friend from both users' friends arrays
    await User.findByIdAndUpdate(userId, {
      $pull: { friends: friendId },
    });

    await User.findByIdAndUpdate(friendId, {
      $pull: { friends: userId },
    });

    // Update any existing friend request to 'cancelled' status
    await FriendRequest.updateMany(
      {
        $or: [
          { from: userId, to: friendId },
          { from: friendId, to: userId },
        ],
        status: "accepted",
      },
      { status: "cancelled" }
    );

    res.status(200).json({
      success: true,
      message: "Friend removed successfully",
      messageAr: "تم إزالة الصديق بنجاح",
    });
  })
);

module.exports = router;
