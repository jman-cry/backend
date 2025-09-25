const express = require("express");
const User = require("../models/User");
const Project = require("../models/Project");
const Course = require("../models/Course");
const Payment = require("../models/Payment");
const Contact = require("../models/Contact");
const { authorizeRoles } = require("../middleware/auth");
const { uploadConfigs, handleMulterError } = require("../middleware/upload");
const { uploadToCloudinary } = require("../utils/cloudinary");
const { asyncHandler } = require("../middleware/errorHandler");

const router = express.Router();

// Apply admin role authorization to all routes
router.use(authorizeRoles("admin"));

// @desc    Get admin dashboard stats
// @route   GET /api/admin/dashboard
// @access  Private (Admin)
router.get(
  "/dashboard",
  asyncHandler(async (req, res) => {
    // Get user statistics
    const userStats = await User.aggregate([
      {
        $group: {
          _id: "$role",
          count: { $sum: 1 },
        },
      },
    ]);

    const totalUsers = await User.countDocuments({ isActive: true });

    // Get project statistics
    const projectStats = await Project.aggregate([
      {
        $group: {
          _id: "$isApproved",
          count: { $sum: 1 },
        },
      },
    ]);

    const totalProjects = await Project.countDocuments();

    // Get payment statistics
    const paymentStats = await Payment.getStatistics({
      status: "completed",
      createdAt: {
        $gte: new Date(new Date().getFullYear(), new Date().getMonth(), 1),
      },
    });

    const dashboardData = {
      users: {
        total: totalUsers,
        students: userStats.find((s) => s._id === "student")?.count || 0,
        teachers: userStats.find((s) => s._id === "teacher")?.count || 0,
        admins: userStats.find((s) => s._id === "admin")?.count || 0,
      },
      projects: {
        total: totalProjects,
        approved: projectStats.find((s) => s._id === true)?.count || 0,
        pending: projectStats.find((s) => s._id === false)?.count || 0,
      },
      revenue: {
        total: paymentStats.completedAmount,
        thisMonth: paymentStats.completedAmount,
      },
    };

    res.status(200).json({
      success: true,
      data: dashboardData,
    });
  })
);

// @desc    Get all users
// @route   GET /api/admin/users
// @access  Private (Admin)
router.get(
  "/users",
  asyncHandler(async (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 10;
    const skip = (page - 1) * limit;

    // Build query
    let query = {};

    // Search
    if (req.query.search) {
      query.$or = [
        { firstName: new RegExp(req.query.search, "i") },
        { lastName: new RegExp(req.query.search, "i") },
        { email: new RegExp(req.query.search, "i") },
      ];
    }

    // Filters
    if (req.query.role) {
      query.role = req.query.role;
    }

    if (req.query.isActive !== undefined) {
      query.isActive = req.query.isActive === "true";
    }

    // Sort
    let sort = { createdAt: -1 };
    if (req.query.sortBy) {
      switch (req.query.sortBy) {
        case "name":
          sort = { firstName: 1, lastName: 1 };
          break;
        case "email":
          sort = { email: 1 };
          break;
        case "role":
          sort = { role: 1 };
          break;
      }
    }

    const users = await User.find(query)
      .select("-password")
      .sort(sort)
      .skip(skip)
      .limit(limit);

    const total = await User.countDocuments(query);

    res.status(200).json({
      success: true,
      data: users,
      pagination: {
        current: page,
        pages: Math.ceil(total / limit),
        total,
        limit,
      },
    });
  })
);

// @desc    Get user by ID
// @route   GET /api/admin/users/:id
// @access  Private (Admin)
router.get(
  "/users/:id",
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.params.id)
      .select("-password")
      .populate("purchasedProjects", "title price category thumbnail")
      .populate("friends", "firstName lastName email");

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

// @desc    Create user
// @route   POST /api/admin/users
// @access  Private (Admin)
router.post(
  "/users",
  asyncHandler(async (req, res) => {
    const userData = req.body;

    // Check if user already exists
    const existingUser = await User.findOne({ email: userData.email });
    if (existingUser) {
      return res.status(400).json({
        success: false,
        message: "User already exists with this email",
        messageAr: "يوجد مستخدم بالفعل بهذا البريد الإلكتروني",
      });
    }

    const user = await User.create(userData);

    // Remove password from response
    user.password = undefined;

    res.status(201).json({
      success: true,
      message: "User created successfully",
      messageAr: "تم إنشاء المستخدم بنجاح",
      data: user,
    });
  })
);

// @desc    Update user
// @route   PUT /api/admin/users/:id
// @access  Private (Admin)
router.put(
  "/users/:id",
  asyncHandler(async (req, res) => {
    const user = await User.findByIdAndUpdate(req.params.id, req.body, {
      new: true,
      runValidators: true,
    }).select("-password");

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
        messageAr: "المستخدم غير موجود",
      });
    }

    res.status(200).json({
      success: true,
      message: "User updated successfully",
      messageAr: "تم تحديث المستخدم بنجاح",
      data: user,
    });
  })
);

// @desc    Delete user
// @route   DELETE /api/admin/users/:id
// @access  Private (Admin)
router.delete(
  "/users/:id",
  asyncHandler(async (req, res) => {
    const user = await User.findById(req.params.id);

    if (!user) {
      return res.status(404).json({
        success: false,
        message: "User not found",
        messageAr: "المستخدم غير موجود",
      });
    }

    // Soft delete - deactivate instead of hard delete
    await User.findByIdAndUpdate(req.params.id, {
      isActive: false,
      email: `deleted_${Date.now()}_${user.email}`,
    });

    res.status(200).json({
      success: true,
      message: "User deleted successfully",
      messageAr: "تم حذف المستخدم بنجاح",
    });
  })
);

// @desc    Get all projects
// @route   GET /api/admin/projects
// @access  Private (Admin)
router.get(
  "/projects",
  asyncHandler(async (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 12;
    const skip = (page - 1) * limit;

    // Build query
    let query = {};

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

    if (req.query.isApproved !== undefined) {
      query.isApproved = req.query.isApproved === "true";
    }

    const projects = await Project.find(query)
      .populate("teacher", "firstName lastName profileImage specialization")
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
// @route   GET /api/admin/projects/:id
// @access  Private (Admin)
router.get(
  "/projects/:id",
  asyncHandler(async (req, res) => {
    const project = await Project.findById(req.params.id)
      .populate(
        "teacher",
        "firstName lastName profileImage specialization experience"
      )
      .populate("approvedBy", "firstName lastName");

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

// @desc    Approve project
// @route   PUT /api/admin/projects/:id/approve
// @access  Private (Admin)
router.put(
  "/projects/:id/approve",
  asyncHandler(async (req, res) => {
    const project = await Project.findById(req.params.id);

    if (!project) {
      return res.status(404).json({
        success: false,
        message: "Project not found",
        messageAr: "المشروع غير موجود",
      });
    }

    if (project.isApproved) {
      return res.status(400).json({
        success: false,
        message: "Project is already approved",
        messageAr: "المشروع معتمد بالفعل",
      });
    }

    // Approve project
    project.isApproved = true;
    project.approvedBy = req.user.id;
    project.approvedAt = new Date();
    project.isPublished = true;
    project.publishedAt = new Date();
    await project.save();

    res.status(200).json({
      success: true,
      message: "Project approved successfully",
      messageAr: "تم اعتماد المشروع بنجاح",
      data: project,
    });
  })
);

// @desc    Get all courses (Admin)
// @route   GET /api/admin/courses
// @access  Private (Admin)
router.get(
  "/courses",
  asyncHandler(async (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 12;
    const skip = (page - 1) * limit;

    // Build query
    let query = {};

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

    if (req.query.isApproved !== undefined) {
      query.isApproved = req.query.isApproved === "true";
    }

    if (req.query.teacher) {
      query.teacher = req.query.teacher;
    }

    const courses = await Course.find(query)
      .populate("teacher", "firstName lastName profileImage specialization")
      .populate("approvedBy", "firstName lastName")
      .sort({ createdAt: -1 })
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

// @desc    Get course by ID (Admin)
// @route   GET /api/admin/courses/:id
// @access  Private (Admin)
router.get(
  "/courses/:id",
  asyncHandler(async (req, res) => {
    const course = await Course.findById(req.params.id)
      .populate(
        "teacher",
        "firstName lastName profileImage specialization experience"
      )
      .populate("approvedBy", "firstName lastName")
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

    res.status(200).json({
      success: true,
      data: course,
    });
  })
);

// @desc    Approve course (Admin)
// @route   PUT /api/admin/courses/:id/approve
// @access  Private (Admin)
router.put(
  "/courses/:id/approve",
  asyncHandler(async (req, res) => {
    const course = await Course.findById(req.params.id);

    if (!course) {
      return res.status(404).json({
        success: false,
        message: "Course not found",
        messageAr: "الدورة غير موجودة",
      });
    }

    if (course.isApproved) {
      return res.status(400).json({
        success: false,
        message: "Course is already approved",
        messageAr: "الدورة معتمدة بالفعل",
      });
    }

    // Approve course
    course.isApproved = true;
    course.approvedBy = req.user.id;
    course.approvedAt = new Date();
    await course.save();

    res.status(200).json({
      success: true,
      message: "Course approved successfully",
      messageAr: "تم اعتماد الدورة بنجاح",
      data: course,
    });
  })
);

// @desc    Reject course (Admin)
// @route   PUT /api/admin/courses/:id/reject
// @access  Private (Admin)
router.put(
  "/courses/:id/reject",
  asyncHandler(async (req, res) => {
    const { reason } = req.body;

    const course = await Course.findById(req.params.id);

    if (!course) {
      return res.status(404).json({
        success: false,
        message: "Course not found",
        messageAr: "الدورة غير موجودة",
      });
    }

    if (course.isApproved) {
      return res.status(400).json({
        success: false,
        message: "Cannot reject an approved course",
        messageAr: "لا يمكن رفض دورة معتمدة",
      });
    }

    // Reject course
    course.isApproved = false;
    course.rejectionReason = reason;
    course.isActive = false;
    await course.save();

    res.status(200).json({
      success: true,
      message: "Course rejected successfully",
      messageAr: "تم رفض الدورة بنجاح",
      data: course,
    });
  })
);

// @desc    Delete course (Admin)
// @route   DELETE /api/admin/courses/:id
// @access  Private (Admin)
router.delete(
  "/courses/:id",
  asyncHandler(async (req, res) => {
    const course = await Course.findById(req.params.id);

    if (!course) {
      return res.status(404).json({
        success: false,
        message: "Course not found",
        messageAr: "الدورة غير موجودة",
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

// @desc    Get payment history
// @route   GET /api/admin/payments
// @access  Private (Admin)
router.get(
  "/payments",
  asyncHandler(async (req, res) => {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 15;
    const skip = (page - 1) * limit;

    // Build query
    let query = {};

    // Search
    if (req.query.search) {
      query.$or = [
        { transactionId: new RegExp(req.query.search, "i") },
        { description: new RegExp(req.query.search, "i") },
      ];
    }

    // Filters
    if (req.query.status) {
      query.status = req.query.status;
    }

    if (req.query.type) {
      query.type = req.query.type;
    }

    if (req.query.userId) {
      query.user = req.query.userId;
    }

    // Date range
    if (req.query.startDate || req.query.endDate) {
      query.createdAt = {};
      if (req.query.startDate) {
        query.createdAt.$gte = new Date(req.query.startDate);
      }
      if (req.query.endDate) {
        query.createdAt.$lte = new Date(req.query.endDate);
      }
    }

    const payments = await Payment.find(query)
      .populate("user", "firstName lastName email")
      .populate("project", "title")
      .populate("videoCall", "subject")
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit);

    const total = await Payment.countDocuments(query);

    // Get summary statistics
    const summary = await Payment.getStatistics(query);

    res.status(200).json({
      success: true,
      data: payments,
      pagination: {
        current: page,
        pages: Math.ceil(total / limit),
        total,
        limit,
      },
      summary,
    });
  })
);

// @desc    Get payment by ID
// @route   GET /api/admin/payments/:id
// @access  Private (Admin)
router.get(
  "/payments/:id",
  asyncHandler(async (req, res) => {
    const payment = await Payment.findById(req.params.id)
      .populate("user", "firstName lastName email")
      .populate("project", "title")
      .populate("videoCall", "subject");

    if (!payment) {
      return res.status(404).json({
        success: false,
        message: "Payment not found",
        messageAr: "المعاملة غير موجودة",
      });
    }

    res.status(200).json({
      success: true,
      data: payment,
    });
  })
);

// @desc    Create project (Admin)
// @route   POST /api/admin/projects
// @access  Private (Admin)
router.post(
  "/projects",
  uploadConfigs.projectFiles,
  handleMulterError,
  asyncHandler(async (req, res) => {
    const projectData = {
      ...req.body,
      teacher: req.body.teacher, // Admin can assign any teacher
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

// @desc    Update project (Admin)
// @route   PUT /api/admin/projects/:id
// @access  Private (Admin)
router.put(
  "/projects/:id",
  asyncHandler(async (req, res) => {
    const project = await Project.findByIdAndUpdate(req.params.id, req.body, {
      new: true,
      runValidators: true,
    });

    if (!project) {
      return res.status(404).json({
        success: false,
        message: "Project not found",
        messageAr: "المشروع غير موجود",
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

// @desc    Delete project (Admin)
// @route   DELETE /api/admin/projects/:id
// @access  Private (Admin)
router.delete(
  "/projects/:id",
  asyncHandler(async (req, res) => {
    const project = await Project.findById(req.params.id);

    if (!project) {
      return res.status(404).json({
        success: false,
        message: "Project not found",
        messageAr: "المشروع غير موجود",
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

// @desc    Add project section (Admin)
// @route   POST /api/admin/projects/:id/sections
// @access  Private (Admin)
router.post(
  "/projects/:id/sections",
  uploadConfigs.sectionFiles,
  handleMulterError,
  asyncHandler(async (req, res) => {
    const project = await Project.findById(req.params.id);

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

// @desc    Update project section (Admin)
// @route   PUT /api/admin/projects/:id/sections/:sectionId
// @access  Private (Admin)
router.put(
  "/projects/:id/sections/:sectionId",
  asyncHandler(async (req, res) => {
    const project = await Project.findById(req.params.id);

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
    Object.keys(req.body).forEach((key) => {
      if (req.body[key] !== undefined) {
        section[key] = req.body[key];
      }
    });

    await project.save();

    res.status(200).json({
      success: true,
      message: "Section updated successfully",
      messageAr: "تم تحديث القسم بنجاح",
      data: section,
    });
  })
);

// @desc    Delete project section (Admin)
// @route   DELETE /api/admin/projects/:id/sections/:sectionId
// @access  Private (Admin)
router.delete(
  "/projects/:id/sections/:sectionId",
  asyncHandler(async (req, res) => {
    const project = await Project.findById(req.params.id);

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

module.exports = router;
