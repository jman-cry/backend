const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');
require('dotenv').config();

// Import models
const User = require('../models/User');
const Project = require('../models/Project');
const Payment = require('../models/Payment');
const Contact = require('../models/Contact');

// Connect to database
const connectDB = async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI, {
      useNewUrlParser: true,
      useUnifiedTopology: true,
    });
    console.log('✅ MongoDB Connected for seeding');
  } catch (error) {
    console.error('❌ Database connection error:', error);
    process.exit(1);
  }
};

// Seed data
const seedData = async () => {
  try {
    console.log('🌱 Starting database seeding...');

    // Clear existing data
    await User.deleteMany({});
    await Project.deleteMany({});
    await Payment.deleteMany({});
    await Contact.deleteMany({});

    console.log('🧹 Cleared existing data');

    // Create admin user
    const adminUser = await User.create({
      firstName: 'Admin',
      lastName: 'User',
      email: 'admin@lms-saudi.com',
      password: 'admin123',
      role: 'admin',
      phoneNumber: '+966501234567',
      isEmailVerified: true,
      isActive: true
    });

    console.log('👤 Created admin user');

    // Create teacher users
    const teachers = await User.create([
      {
        firstName: 'أحمد',
        lastName: 'محمد',
        email: 'ahmed@lms-saudi.com',
        password: 'teacher123',
        role: 'teacher',
        phoneNumber: '+966501234568',
        specialization: 'علوم الحاسوب',
        experience: 5,
        bio: 'مدرس علوم الحاسوب مع خبرة 5 سنوات في التدريس والبرمجة',
        isEmailVerified: true,
        isActive: true,
        isAvailableForCalls: true
      },
      {
        firstName: 'فاطمة',
        lastName: 'علي',
        email: 'fatima@lms-saudi.com',
        password: 'teacher123',
        role: 'teacher',
        phoneNumber: '+966501234569',
        specialization: 'الهندسة',
        experience: 8,
        bio: 'مهندسة مدنية مع خبرة في التدريس والمشاريع الهندسية',
        isEmailVerified: true,
        isActive: true,
        isAvailableForCalls: true
      },
      {
        firstName: 'خالد',
        lastName: 'السعد',
        email: 'khalid@lms-saudi.com',
        password: 'teacher123',
        role: 'teacher',
        phoneNumber: '+966501234570',
        specialization: 'إدارة الأعمال',
        experience: 10,
        bio: 'خبير في إدارة الأعمال والتسويق مع خبرة 10 سنوات',
        isEmailVerified: true,
        isActive: true,
        isAvailableForCalls: true
      }
    ]);

    console.log('👨‍🏫 Created teacher users');

    // Create student users
    const students = await User.create([
      {
        firstName: 'سارة',
        lastName: 'أحمد',
        email: 'sara@student.com',
        password: 'student123',
        role: 'student',
        phoneNumber: '+966501234571',
        oneToOneCallPoints: 5,
        groupCallPoints: 3,
        isEmailVerified: true,
        isActive: true
      },
      {
        firstName: 'محمد',
        lastName: 'عبدالله',
        email: 'mohammed@student.com',
        password: 'student123',
        role: 'student',
        phoneNumber: '+966501234572',
        oneToOneCallPoints: 2,
        groupCallPoints: 5,
        isEmailVerified: true,
        isActive: true
      },
      {
        firstName: 'نورا',
        lastName: 'حسن',
        email: 'nora@student.com',
        password: 'student123',
        role: 'student',
        phoneNumber: '+966501234573',
        oneToOneCallPoints: 10,
        groupCallPoints: 8,
        isEmailVerified: true,
        isActive: true
      }
    ]);

    console.log('👨‍🎓 Created student users');

    // Create projects
    const projects = await Project.create([
      {
        title: 'مقدمة في البرمجة بـ JavaScript',
        description: 'تعلم أساسيات البرمجة باستخدام لغة JavaScript من الصفر',
        fullDescription: 'دورة شاملة لتعلم البرمجة باستخدام JavaScript تغطي جميع الأساسيات من المتغيرات والدوال إلى البرمجة الكائنية والتطبيقات العملية. مناسبة للمبتدئين الذين يريدون دخول عالم البرمجة.',
        category: 'Computer Science',
        difficulty: 'Beginner',
        estimatedHours: 40,
        price: 2500,
        teacher: teachers[0]._id,
        tags: ['JavaScript', 'البرمجة', 'مبتدئ', 'ويب'],
        prerequisites: ['معرفة أساسية بالحاسوب', 'الرغبة في التعلم'],
        learningOutcomes: [
          'فهم أساسيات البرمجة',
          'كتابة برامج JavaScript بسيطة',
          'التعامل مع DOM',
          'إنشاء تطبيقات ويب تفاعلية'
        ],
        isApproved: true,
        isPublished: true,
        approvedBy: adminUser._id,
        approvedAt: new Date(),
        publishedAt: new Date(),
        sections: [
          {
            title: 'مقدمة في JavaScript',
            description: 'تعرف على لغة JavaScript وأساسياتها',
            content: 'في هذا القسم سنتعرف على لغة JavaScript وتاريخها وأهميتها في تطوير الويب...',
            order: 1
          },
          {
            title: 'المتغيرات والأنواع',
            description: 'تعلم كيفية إنشاء المتغيرات والتعامل مع الأنواع المختلفة',
            content: 'المتغيرات هي أساس أي لغة برمجة. في JavaScript يمكننا إنشاء المتغيرات باستخدام var, let, const...',
            order: 2
          }
        ]
      },
      {
        title: 'أساسيات الهندسة المدنية',
        description: 'مقدمة شاملة في الهندسة المدنية والإنشاءات',
        fullDescription: 'دورة تأسيسية في الهندسة المدنية تغطي المبادئ الأساسية للتصميم والإنشاء. تشمل الدورة دراسة المواد الهندسية، أساسيات التصميم الإنشائي، وإدارة المشاريع الهندسية.',
        category: 'Engineering',
        difficulty: 'Intermediate',
        estimatedHours: 60,
        price: 3500,
        teacher: teachers[1]._id,
        tags: ['هندسة مدنية', 'إنشاءات', 'تصميم'],
        prerequisites: ['معرفة أساسية بالرياضيات', 'معرفة بالفيزياء'],
        learningOutcomes: [
          'فهم مبادئ الهندسة المدنية',
          'التعرف على المواد الهندسية',
          'أساسيات التصميم الإنشائي',
          'إدارة المشاريع الهندسية'
        ],
        isApproved: true,
        isPublished: true,
        approvedBy: adminUser._id,
        approvedAt: new Date(),
        publishedAt: new Date()
      },
      {
        title: 'إدارة الأعمال الحديثة',
        description: 'تعلم مبادئ إدارة الأعمال والقيادة في العصر الحديث',
        fullDescription: 'دورة متقدمة في إدارة الأعمال تغطي استراتيجيات الإدارة الحديثة، القيادة، التسويق، والإدارة المالية. مصممة للمهنيين الذين يريدون تطوير مهاراتهم الإدارية.',
        category: 'Business',
        difficulty: 'Advanced',
        estimatedHours: 50,
        price: 4000,
        teacher: teachers[2]._id,
        tags: ['إدارة', 'قيادة', 'تسويق', 'أعمال'],
        prerequisites: ['خبرة عملية في الأعمال', 'معرفة أساسية بالاقتصاد'],
        learningOutcomes: [
          'تطوير مهارات القيادة',
          'فهم استراتيجيات التسويق',
          'إدارة الفرق والموارد البشرية',
          'التخطيط الاستراتيجي'
        ],
        isApproved: false, // Pending approval
        isPublished: false
      }
    ]);

    console.log('📚 Created projects');

    // Create video calls
    const videoCalls = await VideoCall.create([
      {
        type: 'one-to-one',
        subject: 'مساعدة في JavaScript',
        description: 'مكالمة لمساعدة الطالب في فهم أساسيات JavaScript',
        teacher: teachers[0]._id,
        students: [students[0]._id],
        scheduledAt: new Date(Date.now() + 24 * 60 * 60 * 1000), // Tomorrow
        pointsUsed: 1,
        pointType: 'one_to_one_points',
        status: 'accepted'
      },
      {
        type: 'group',
        subject: 'ورشة عمل في الهندسة المدنية',
        description: 'ورشة عمل جماعية لمناقشة مشاريع الهندسة المدنية',
        teacher: teachers[1]._id,
        students: [students[1]._id, students[2]._id],
        scheduledAt: new Date(Date.now() + 48 * 60 * 60 * 1000), // Day after tomorrow
        pointsUsed: 1,
        pointType: 'group_points',
        status: 'pending'
      }
    ]);

    console.log('📞 Created video calls');

    // Create sample payments
    const payments = await Payment.create([
      {
        user: students[0]._id,
        amount: 2500,
        type: 'project_purchase',
        description: 'Purchase project: مقدمة في البرمجة بـ JavaScript',
        project: projects[0]._id,
        status: 'completed',
        completedAt: new Date()
      },
      {
        user: students[1]._id,
        amount: 1500,
        type: 'one_to_one_points',
        description: 'Purchase 10 one-to-one call points',
        pointsPurchased: 10,
        pointsType: 'one_to_one_points',
        status: 'completed',
        completedAt: new Date()
      }
    ]);

    console.log('💳 Created payments');

    // Create contact messages
    const contacts = await Contact.create([
      {
        name: 'عبدالرحمن محمد',
        email: 'abdulrahman@example.com',
        subject: 'استفسار عن المشاريع',
        message: 'أريد معرفة المزيد عن المشاريع المتاحة في علوم الحاسوب',
        category: 'general',
        priority: 'medium'
      },
      {
        name: 'ريم أحمد',
        email: 'reem@example.com',
        subject: 'مشكلة في الدفع',
        message: 'واجهت مشكلة أثناء محاولة شراء نقاط المكالمات',
        category: 'billing',
        priority: 'high'
      }
    ]);

    console.log('📧 Created contact messages');

    // Update user relationships
    // Add purchased projects to students
    await User.findByIdAndUpdate(students[0]._id, {
      $addToSet: { purchasedProjects: projects[0]._id }
    });

    // Update project enrollments
    await Project.findByIdAndUpdate(projects[0]._id, {
      $inc: { totalEnrollments: 1 }
    });

    // Add earnings to teachers
    await User.findByIdAndUpdate(teachers[0]._id, {
      $inc: { 
        'earnings.total': 1000, // 40% of 2500
        'earnings.pending': 1000
      }
    });

    console.log('🔗 Updated relationships');

    console.log('✅ Database seeding completed successfully!');
    console.log('\n📋 Seeded data summary:');
    console.log(`👤 Users: ${await User.countDocuments()}`);
    console.log(`📚 Projects: ${await Project.countDocuments()}`);
    console.log(`💳 Payments: ${await Payment.countDocuments()}`);
    console.log(`📧 Contact Messages: ${await Contact.countDocuments()}`);
    
    console.log('\n🔑 Login credentials:');
    console.log('Admin: admin@lms-saudi.com / admin123');
    console.log('Teacher: ahmed@lms-saudi.com / teacher123');
    console.log('Student: sara@student.com / student123');

  } catch (error) {
    console.error('❌ Seeding error:', error);
  }
};

// Run seeding
const runSeed = async () => {
  await connectDB();
  await seedData();
  process.exit(0);
};

// Check if script is run directly
if (require.main === module) {
  runSeed();
}

module.exports = { seedData };