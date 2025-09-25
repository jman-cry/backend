const mongoose = require('mongoose');

const courseSessionSchema = new mongoose.Schema({
  title: {
    type: String,
    required: [true, 'Session title is required'],
    trim: true,
    maxlength: [200, 'Title cannot exceed 200 characters']
  },
  description: {
    type: String,
    required: [true, 'Session description is required'],
    maxlength: [1000, 'Description cannot exceed 1000 characters']
  },
  scheduledAt: {
    type: Date,
    required: [true, 'Session schedule is required']
  },
  duration: {
    type: Number,
    required: [true, 'Session duration is required'],
    min: [30, 'Minimum session duration is 30 minutes'],
    max: [180, 'Maximum session duration is 180 minutes']
  },
  maxStudents: {
    type: Number,
    default: 10,
    min: [1, 'Minimum 1 student required'],
    max: [10, 'Maximum 10 students allowed']
  },
  enrolledStudents: [{
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    enrolledAt: {
      type: Date,
      default: Date.now
    },
    paymentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Payment'
    },
    attended: {
      type: Boolean,
      default: false
    },
    joinedAt: Date,
    leftAt: Date
  }],
  status: {
    type: String,
    enum: ['scheduled', 'ongoing', 'completed', 'cancelled'],
    default: 'scheduled'
  },
  roomId: {
    type: String,
    unique: true
  },
  startedAt: Date,
  endedAt: Date,
  actualDuration: Number, // in minutes
  
  // WebRTC and connection details
  connectionLogs: [{
    studentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    action: {
      type: String,
      enum: ['joined', 'left', 'connection_failed', 'reconnected']
    },
    timestamp: {
      type: Date,
      default: Date.now
    },
    details: String
  }],
  
  // Session feedback
  feedback: [{
    student: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    rating: {
      type: Number,
      min: 1,
      max: 5
    },
    comment: String,
    submittedAt: {
      type: Date,
      default: Date.now
    }
  }]
}, {
  timestamps: true
});

const courseSchema = new mongoose.Schema({
  title: {
    type: String,
    required: [true, 'Course title is required'],
    trim: true,
    maxlength: [200, 'Title cannot exceed 200 characters']
  },
  description: {
    type: String,
    required: [true, 'Course description is required'],
    maxlength: [2000, 'Description cannot exceed 2000 characters']
  },
  teacher: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: [true, 'Teacher is required']
  },
  category: {
    type: String,
    required: [true, 'Category is required'],
    enum: ['Computer Science', 'Engineering', 'Business', 'Medicine', 'Arts', 'Other']
  },
  difficulty: {
    type: String,
    required: [true, 'Difficulty level is required'],
    enum: ['Beginner', 'Intermediate', 'Advanced'],
    default: 'Intermediate'
  },
  pricePerSession: {
    type: Number,
    required: [true, 'Price per session is required'],
    default: 100, // 100 SAR per student per session
    min: [50, 'Minimum price is 50 SAR'],
    max: [500, 'Maximum price is 500 SAR']
  },
  thumbnail: {
    public_id: String,
    url: String,
    originalName: String
  },
  tags: [{
    type: String,
    trim: true
  }],
  
  // Course sessions
  sessions: [courseSessionSchema],
  
  // Course statistics
  totalEnrollments: {
    type: Number,
    default: 0
  },
  totalRevenue: {
    type: Number,
    default: 0
  },
  rating: {
    average: {
      type: Number,
      default: 0,
      min: 0,
      max: 5
    },
    count: {
      type: Number,
      default: 0
    }
  },
  
  // Status and approval
  isActive: {
    type: Boolean,
    default: true
  },
  isApproved: {
    type: Boolean,
    default: false
  },
  approvedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  approvedAt: Date,
  rejectionReason: String
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Indexes
courseSchema.index({ teacher: 1 });
courseSchema.index({ category: 1 });
courseSchema.index({ isActive: 1 });
courseSchema.index({ isApproved: 1 });
courseSchema.index({ 'rating.average': -1 });
courseSchema.index({ createdAt: -1 });

// Session indexes
courseSessionSchema.index({ scheduledAt: 1 });
courseSessionSchema.index({ status: 1 });
courseSessionSchema.index({ roomId: 1 });

// Pre-save middleware to generate room ID
courseSessionSchema.pre('save', function(next) {
  if (!this.roomId) {
    this.roomId = `room_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
  }
  next();
});

// Method to add student to session
courseSessionSchema.methods.addStudent = function(studentId, paymentId) {
  const existingEnrollment = this.enrolledStudents.find(
    enrollment => enrollment.student.toString() === studentId.toString()
  );
  
  if (existingEnrollment) {
    throw new Error('Student already enrolled in this session');
  }
  
  if (this.enrolledStudents.length >= this.maxStudents) {
    throw new Error('Session is full');
  }
  
  this.enrolledStudents.push({
    student: studentId,
    paymentId: paymentId
  });
  
  return this.save();
};

// Method to mark student attendance
courseSessionSchema.methods.markAttendance = function(studentId, joined = true) {
  const enrollment = this.enrolledStudents.find(
    enrollment => enrollment.student.toString() === studentId.toString()
  );
  
  if (enrollment) {
    enrollment.attended = joined;
    if (joined) {
      enrollment.joinedAt = new Date();
    } else {
      enrollment.leftAt = new Date();
    }
  }
  
  return this.save();
};

// Method to log connection events
courseSessionSchema.methods.logConnection = function(studentId, action, details = '') {
  this.connectionLogs.push({
    studentId,
    action,
    details
  });
  
  return this.save();
};

// Method to calculate teacher earnings for session
courseSessionSchema.methods.calculateTeacherEarnings = function() {
  const paidStudents = this.enrolledStudents.length;
  const pricePerStudent = this.parent().pricePerSession;
  const teacherShare = 0.4; // 40%
  
  return paidStudents * pricePerStudent * teacherShare;
};

// Static method to get upcoming sessions
courseSessionSchema.statics.getUpcomingSessions = function(teacherId) {
  return this.find({
    teacher: teacherId,
    scheduledAt: { $gte: new Date() },
    status: 'scheduled'
  }).sort({ scheduledAt: 1 });
};

// Method to calculate average rating
courseSchema.methods.calculateAverageRating = async function() {
  const Rating = mongoose.model('Rating');
  
  const stats = await Rating.aggregate([
    {
      $match: {
        course: this._id,
        isApproved: true
      }
    },
    {
      $group: {
        _id: null,
        averageRating: { $avg: '$score' },
        totalRatings: { $sum: 1 }
      }
    }
  ]);

  if (stats.length > 0) {
    this.rating.average = Math.round(stats[0].averageRating * 10) / 10;
    this.rating.count = stats[0].totalRatings;
  } else {
    this.rating.average = 0;
    this.rating.count = 0;
  }

  await this.save();
};
module.exports = mongoose.model('Course', courseSchema);