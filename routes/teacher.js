const express = require("express");
const User = require("../models/User");
const Project = require("../models/Project");
const VideoCall = require("../models/VideoCall");
// const VideoCallRecording = require('../models/VideoCallRecording');
const Payment = require("../models/Payment");
const { authorizeRoles } = require("../middleware/auth");
const { projectValidations } = require("../middleware/validation");
const { uploadConfigs, handleMulterError } = require("../middleware/upload");
const { uploadToCloudinary } = require("../utils/cloudinary");
const { asyncHandler } = require("../middleware/errorHandler");

const router = express.Router();

// Apply teacher role authorization to all routes
router.use(authorizeRoles("teacher"));

// @desc    Get teacher dashboard data
// @route   GET /api/teacher/dashboard
// @access  Private (Teacher)
router.get(
  "/dashboard",
  asyncHandler(async (req, res) => {
    const teacherId = req.user.id;

    // Get projects stats
    const totalProjects = await Project.countDocuments({ teacher: teacherId });
    const approvedProjects = await Project.countDocuments({
      teacher: teacherId,
      isApproved: true,
    });
    const pendingProjects = await Project.countDocuments({
      teacher: teacherId,
      isApproved: false,
    });

    // Get calls stats
    const totalCalls = await VideoCall.countDocuments({ teacher: teacherId });
    const completedCalls = await VideoCall.countDocuments({
      teacher: teacherId,
      status: "completed",
    });
    const pendingCalls = await VideoCall.countDocuments({
      teacher: teacherId,
      status: "pending",
    });

    // Get earnings
    const user = await User.findById(teacherId);
    const earnings = user.earnings;

    const dashboardData = {
      projects: {
        total: totalProjects,
        approved: approvedProjects,
        pending: pendingProjects,
      },
      calls: {
        total: totalCalls,
        completed: completedCalls,
        pending: pendingCalls,
      },
      earnings: {
        total: earnings.total,
        pending: earnings.pending,
        paid: earnings.paid,
      },
    };

    res.status(200).json({
      success: true,
      data: dashboardData,
    });
  })
);

// @desc    Get my projects
// @route   GET /api/teacher/projects
// @access  Private (Teacher)
router.get(
  "/projects",
  asyncHandler(async (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 12;
    const skip = (page - 1) * limit;

    let query = { teacher: req.user.id };

    // Filter by approval status
    if (req.query.isApproved !== undefined) {
      query.isApproved = req.query.isApproved === "true";
    }

    // Search
    if (req.query.search) {
      query.$text = { $search: req.query.search };
    }

    const projects = await Project.find(query)
      .populate("teacher", "firstName lastName profileImage")
      .sort({ createdAt: -1 })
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

// @desc    Get project by ID
// @route   GET /api/teacher/projects/:id
// @access  Private (Teacher)
router.get(
  "/projects/:id",
  asyncHandler(async (req, res) => {
    const project = await Project.findOne({
      _id: req.params.id,
      teacher: req.user.id,
    }).populate("teacher", "firstName lastName profileImage specialization");

    if (!project) {
      return res.status(404).json({
        success: false,
        message: "Project not found",
        messageAr: "المشروع غير موجود",
      });
    }

    res.status(200).json({
      success: true,
      data: project,
    });
  })
);

// @desc    Create project
// @route   POST /api/teacher/projects
// @access  Private (Teacher)
router.post(
  "/projects",
  uploadConfigs.projectFiles,
  handleMulterError,
  projectValidations.create,
  asyncHandler(async (req, res) => {
    const projectData = {
      ...req.body,
      teacher: req.user.id,
    };

    // Parse JSON fields
    if (req.body.tags) {
      projectData.tags = JSON.parse(req.body.tags);
    }
    if (req.body.prerequisites) {
      projectData.prerequisites = JSON.parse(req.body.prerequisites);
    }
    if (req.body.learningOutcomes) {
      projectData.learningOutcomes = JSON.parse(req.body.learningOutcomes);
    }

    // Handle thumbnail upload
    if (req.files && req.files.thumbnail) {
      try {
        const result = await uploadToCloudinary(req.files.thumbnail[0].buffer, {
          folder: "lms/projects/thumbnails",
          transformation: [
            { width: 800, height: 600, crop: "fill" },
            { quality: "auto", fetch_format: "auto" },
          ],
        });

        projectData.thumbnail = {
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

    const project = await Project.create(projectData);

    res.status(201).json({
      success: true,
      message: "Project created successfully",
      messageAr: "تم إنشاء المشروع بنجاح",
      data: project,
    });
  })
);

// @desc    Update project
// @route   PUT /api/teacher/projects/:id
// @access  Private (Teacher)
router.put(
  "/projects/:id",
  projectValidations.update,
  asyncHandler(async (req, res) => {
    let project = await Project.findOne({
      _id: req.params.id,
      teacher: req.user.id,
    });

    if (!project) {
      return res.status(404).json({
        success: false,
        message: "Project not found",
        messageAr: "المشروع غير موجود",
      });
    }

    // If project is approved, only allow certain fields to be updated
    if (project.isApproved) {
      const allowedFields = [
        "description",
        "fullDescription",
        "tags",
        "prerequisites",
        "learningOutcomes",
      ];
      const updateData = {};

      allowedFields.forEach((field) => {
        if (req.body[field] !== undefined) {
          updateData[field] = req.body[field];
        }
      });

      project = await Project.findByIdAndUpdate(req.params.id, updateData, {
        new: true,
        runValidators: true,
      });
    } else {
      project = await Project.findByIdAndUpdate(req.params.id, req.body, {
        new: true,
        runValidators: true,
      });
    }

    res.status(200).json({
      success: true,
      message: "Project updated successfully",
      messageAr: "تم تحديث المشروع بنجاح",
      data: project,
    });
  })
);

// @desc    Delete project
// @route   DELETE /api/teacher/projects/:id
// @access  Private (Teacher)
router.delete(
  "/projects/:id",
  asyncHandler(async (req, res) => {
    const project = await Project.findOne({
      _id: req.params.id,
      teacher: req.user.id,
    });

    if (!project) {
      return res.status(404).json({
        success: false,
        message: "Project not found",
        messageAr: "المشروع غير موجود",
      });
    }

    // Check if project has enrollments
    if (project.totalEnrollments > 0) {
      return res.status(400).json({
        success: false,
        message: "Cannot delete project with existing enrollments",
        messageAr: "لا يمكن حذف مشروع له طلاب مسجلين",
      });
    }

    await Project.findByIdAndDelete(req.params.id);

    res.status(200).json({
      success: true,
      message: "Project deleted successfully",
      messageAr: "تم حذف المشروع بنجاح",
    });
  })
);

// @desc    Add project section
// @route   POST /api/teacher/projects/:id/sections
// @access  Private (Teacher)
router.post(
  "/projects/:id/sections",
  uploadConfigs.sectionFiles,
  handleMulterError,
  asyncHandler(async (req, res) => {
    const project = await Project.findOne({
      _id: req.params.id,
      teacher: req.user.id,
    });

    if (!project) {
      return res.status(404).json({
        success: false,
        message: "Project not found",
        messageAr: "المشروع غير موجود",
      });
    }

    const sectionData = {
      title: req.body.title,
      description: req.body.description,
      content: req.body.content,
      order: parseInt(req.body.order) || project.sections.length + 1,
    };

    // Handle PDF file uploads
    if (req.files) {
      if (req.files.pdfFile) {
        try {
          const result = await uploadToCloudinary(req.files.pdfFile[0].buffer, {
            folder: "lms/projects/sections/pdfs",
            resource_type: "raw",
          });

          sectionData.pdfFile = {
            public_id: result.public_id,
            url: result.secure_url,
            originalName: req.files.pdfFile[0].originalname,
            size: req.files.pdfFile[0].size,
          };
        } catch (error) {
          return res.status(400).json({
            success: false,
            message: "Failed to upload PDF file",
            messageAr: "فشل في رفع ملف PDF",
          });
        }
      }

      if (req.files.optionalPdfFile) {
        try {
          const result = await uploadToCloudinary(
            req.files.optionalPdfFile[0].buffer,
            {
              folder: "lms/projects/sections/pdfs",
              resource_type: "raw",
            }
          );

          sectionData.optionalPdfFile = {
            public_id: result.public_id,
            url: result.secure_url,
            originalName: req.files.optionalPdfFile[0].originalname,
            size: req.files.optionalPdfFile[0].size,
          };
        } catch (error) {
          return res.status(400).json({
            success: false,
            message: "Failed to upload optional PDF file",
            messageAr: "فشل في رفع ملف PDF الإضافي",
          });
        }
      }
    }

    project.sections.push(sectionData);
    await project.save();

    const newSection = project.sections[project.sections.length - 1];

    res.status(201).json({
      success: true,
      message: "Section added successfully",
      messageAr: "تم إضافة القسم بنجاح",
      data: newSection,
    });
  })
);

// @desc    Update project section
// @route   PUT /api/teacher/projects/:id/sections/:sectionId
// @access  Private (Teacher)
router.put(
  "/projects/:id/sections/:sectionId",
  uploadConfigs.sectionFiles,
  handleMulterError,
  asyncHandler(async (req, res) => {
    const project = await Project.findOne({
      _id: req.params.id,
      teacher: req.user.id,
    });

    if (!project) {
      return res.status(404).json({
        success: false,
        message: "Project not found",
        messageAr: "المشروع غير موجود",
      });
    }

    const section = project.sections.id(req.params.sectionId);
    if (!section) {
      return res.status(404).json({
        success: false,
        message: "Section not found",
        messageAr: "القسم غير موجود",
      });
    }

    // Update section data
    if (req.body.title) section.title = req.body.title;
    if (req.body.description) section.description = req.body.description;
    if (req.body.content) section.content = req.body.content;
    if (req.body.order) section.order = parseInt(req.body.order);

    // Handle file uploads
    if (req.files) {
      if (req.files.pdfFile) {
        try {
          const result = await uploadToCloudinary(req.files.pdfFile[0].buffer, {
            folder: "lms/projects/sections/pdfs",
            resource_type: "raw",
          });

          section.pdfFile = {
            public_id: result.public_id,
            url: result.secure_url,
            originalName: req.files.pdfFile[0].originalname,
            size: req.files.pdfFile[0].size,
          };
        } catch (error) {
          return res.status(400).json({
            success: false,
            message: "Failed to upload PDF file",
            messageAr: "فشل في رفع ملف PDF",
          });
        }
      }

      if (req.files.optionalPdfFile) {
        try {
          const result = await uploadToCloudinary(
            req.files.optionalPdfFile[0].buffer,
            {
              folder: "lms/projects/sections/pdfs",
              resource_type: "raw",
            }
          );

          section.optionalPdfFile = {
            public_id: result.public_id,
            url: result.secure_url,
            originalName: req.files.optionalPdfFile[0].originalname,
            size: req.files.optionalPdfFile[0].size,
          };
        } catch (error) {
          return res.status(400).json({
            success: false,
            message: "Failed to upload optional PDF file",
            messageAr: "فشل في رفع ملف PDF الإضافي",
          });
        }
      }
    }

    await project.save();

    res.status(200).json({
      success: true,
      message: "Section updated successfully",
      messageAr: "تم تحديث القسم بنجاح",
      data: section,
    });
  })
);

// @desc    Delete project section
// @route   DELETE /api/teacher/projects/:id/sections/:sectionId
// @access  Private (Teacher)
router.delete(
  "/projects/:id/sections/:sectionId",
  asyncHandler(async (req, res) => {
    const project = await Project.findOne({
      _id: req.params.id,
      teacher: req.user.id,
    });

    if (!project) {
      return res.status(404).json({
        success: false,
        message: "Project not found",
        messageAr: "المشروع غير موجود",
      });
    }

    const section = project.sections.id(req.params.sectionId);
    if (!section) {
      return res.status(404).json({
        success: false,
        message: "Section not found",
        messageAr: "القسم غير موجود",
      });
    }

    section.remove();
    await project.save();

    res.status(200).json({
      success: true,
      message: "Section deleted successfully",
      messageAr: "تم حذف القسم بنجاح",
    });
  })
);

// @desc    Get incoming calls
// @route   GET /api/teacher/calls/incoming
// @access  Private (Teacher)
router.get(
  "/calls/incoming",
  asyncHandler(async (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;

    const calls = await VideoCall.find({
      teacher: req.user.id,
      status: "pending",
    })
      .populate("students", "firstName lastName profileImage")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    const total = await VideoCall.countDocuments({
      teacher: req.user.id,
      status: "pending",
    });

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

// @desc    Get my call history
// @route   GET /api/teacher/calls/history
// @access  Private (Teacher)
router.get(
  "/calls/history",
  asyncHandler(async (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;

    let query = { teacher: req.user.id };

    // Filter by status
    if (req.query.status) {
      query.status = req.query.status;
    }

    // Filter by type
    if (req.query.type) {
      query.type = req.query.type;
    }

    const calls = await VideoCall.find(query)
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

// @desc    Respond to call request
// @route   PUT /api/teacher/calls/:id/respond
// @access  Private (Teacher)
router.put(
  "/calls/:id/respond",
  asyncHandler(async (req, res) => {
    const { status, notes } = req.body;

    if (!["accepted", "rejected"].includes(status)) {
      return res.status(400).json({
        success: false,
        message: "Invalid status. Must be accepted or rejected",
        messageAr: "حالة غير صحيحة. يجب أن تكون مقبولة أو مرفوضة",
      });
    }

    const call = await VideoCall.findOne({
      _id: req.params.id,
      teacher: req.user.id,
      status: "pending",
    });

    if (!call) {
      return res.status(404).json({
        success: false,
        message: "Call request not found",
        messageAr: "طلب المكالمة غير موجود",
      });
    }

    // Update call status
    call.status = status;
    call.respondedAt = new Date();
    call.teacherNotes = notes;

    if (status === "rejected") {
      call.rejectionReason = notes;

      // Refund points to all participants
      const pointField =
        call.pointType === "one_to_one_points"
          ? "oneToOneCallPoints"
          : "groupCallPoints";

      if (call.type === "group") {
        // Refund points to all students in group call
        const bulkOps = call.students.map((studentId) => ({
          updateOne: {
            filter: { _id: studentId },
            update: { $inc: { [pointField]: call.pointsUsed } },
          },
        }));

        await User.bulkWrite(bulkOps);
        console.log(
          `✅ Refunded ${call.pointsUsed} ${call.pointType} to ${call.students.length} participants due to call rejection`
        );
      } else {
        // Refund points to single student in one-to-one call
        await User.findByIdAndUpdate(call.students[0], {
          $inc: { [pointField]: call.pointsUsed },
        });
        console.log(
          `✅ Refunded ${call.pointsUsed} ${call.pointType} to student ${call.students[0]} due to call rejection`
        );
      }
    }

    await call.save();

    res.status(200).json({
      success: true,
      message: `Call ${status} successfully`,
      messageAr: `تم ${status === "accepted" ? "قبول" : "رفض"} المكالمة بنجاح`,
      data: call,
    });
  })
);

// @desc    Get earnings
// @route   GET /api/teacher/earnings
// @access  Private (Teacher)
router.get(
  "/earnings",
  asyncHandler(async (req, res) => {
    const teacherId = req.user.id;

    // Get user earnings
    const user = await User.findById(teacherId);

    // Get detailed earnings breakdown
    const projectEarnings = await Payment.aggregate([
      {
        $match: {
          type: "teacher_earning_from_call",
          "metadata.teacher_id": teacherId,
          status: "completed",
        },
      },
      {
        $group: {
          _id: null,
          total: { $sum: "$amount" },
          count: { $sum: 1 },
        },
      },
    ]);

    const callEarnings = await Payment.aggregate([
      {
        $match: {
          type: "teacher_earning_from_call",
          "metadata.teacher_id": teacherId,
          status: "completed",
        },
      },
      {
        $group: {
          _id: "$metadata.call_type",
          earnings: { $sum: "$amount" },
          count: { $sum: 1 },
        },
      },
    ]);

    // Get recent payouts
    const recentPayouts = await Payment.find({
      type: "teacher_payout",
      "metadata.teacher_id": teacherId,
    })
      .sort({ createdAt: -1 })
      .limit(10);

    const earningsData = {
      summary: {
        totalEarnings: user.earnings.total,
        pendingPayout: user.earnings.pending,
        paidOut: user.earnings.paid,
        thisMonth: 0, // Calculate current month earnings
      },
      breakdown: {
        projects: projectEarnings[0] || { total: 0, count: 0 },
        calls: {
          oneToOne: callEarnings.find((e) => e._id === "one-to-one") || {
            earnings: 0,
            count: 0,
          },
          group: callEarnings.find((e) => e._id === "group") || {
            earnings: 0,
            count: 0,
          },
        },
      },
      recentPayouts,
    };

    res.status(200).json({
      success: true,
      data: earningsData,
    });
  })
);

// @desc    Request payout
// @route   POST /api/teacher/payout
// @access  Private (Teacher)
router.post(
  "/payout",
  asyncHandler(async (req, res) => {
    const { amount, payoutDetails } = req.body;

    const user = await User.findById(req.user.id);

    // Validate amount
    if (amount < 100) {
      return res.status(400).json({
        success: false,
        message: "Minimum payout amount is 100 SAR",
        messageAr: "الحد الأدنى للسحب 100 ر.س",
      });
    }

    if (amount > user.earnings.pending) {
      return res.status(400).json({
        success: false,
        message: "Insufficient pending earnings",
        messageAr: "الأرباح المعلقة غير كافية",
      });
    }

    // Create payout payment record
    const payment = await Payment.create({
      user: req.user.id,
      amount,
      type: "teacher_payout",
      description: `Payout request for ${amount} SAR`,
      payoutDetails,
      metadata: {
        teacher_id: req.user.id,
        payout_type: "bank_transfer",
      },
    });

    // Update user earnings
    user.earnings.pending -= amount;
    await user.save();

    res.status(201).json({
      success: true,
      message: "Payout request submitted successfully",
      messageAr: "تم إرسال طلب السحب بنجاح",
      data: payment,
    });
  })
);

module.exports = router;
