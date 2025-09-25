const mongoose = require('mongoose');

const ratingSchema = new mongoose.Schema({
  user: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: [true, 'User is required']
  },
  score: {
    type: Number,
    required: [true, 'Rating score is required'],
    min: [1, 'Rating must be at least 1'],
    max: [5, 'Rating cannot exceed 5']
  },
  review: {
    type: String,
    required: [true, 'Review is required'],
    minlength: [10, 'Review must be at least 10 characters'],
    maxlength: [500, 'Review cannot exceed 500 characters']
  },
  
  // What is being rated
  teacher: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  course: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Course'
  },
  
  // Moderation
  isApproved: {
    type: Boolean,
    default: true
  },
  moderatedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  moderatedAt: Date,
  moderationReason: String,
  
  // Helpful votes
  helpfulVotes: {
    type: Number,
    default: 0
  },
  votedBy: [{
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User'
    },
    isHelpful: Boolean,
    votedAt: {
      type: Date,
      default: Date.now
    }
  }]
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Indexes
ratingSchema.index({ user: 1 });
ratingSchema.index({ project: 1 });
ratingSchema.index({ course: 1 });
ratingSchema.index({ videoCallRecording: 1 });
ratingSchema.index({ teacher: 1 });
ratingSchema.index({ score: 1 });
ratingSchema.index({ createdAt: -1 });
ratingSchema.index({ isApproved: 1 });

// Compound indexes
ratingSchema.index({ user: 1, teacher: 1 }, { unique: true, sparse: true });
ratingSchema.index({ user: 1, course: 1 }, { unique: true, sparse: true });

// Virtual for rating type
ratingSchema.virtual('ratingType').get(function() {
  if (this.course) return 'course';
  if (this.teacher) return 'teacher';
  return 'unknown';
});

// Pre-save validation to ensure only one target is set
ratingSchema.pre('save', function(next) {
  const targets = [this.project, this.course, this.teacher].filter(Boolean);
  
  if (targets.length !== 1) {
    return next(new Error('Rating must have exactly one target (project, course, or teacher)'));
  }
  
  next();
});

// Post-save middleware to update target's average rating
ratingSchema.post('save', async function() {
  try {
    if (this.project) {
      const Project = mongoose.model('Project');
      const project = await Project.findById(this.project);
      if (project) {
        await project.calculateAverageRating();
      }
    } else if (this.course) {
      const Course = mongoose.model('Course');
      const course = await Course.findById(this.course);
      if (course) {
        await course.calculateAverageRating();
      }
    } else if (this.teacher) {
      // Calculate teacher's average rating across all their content
      const stats = await this.constructor.aggregate([
        {
          $match: {
            teacher: this.teacher,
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
        const User = mongoose.model('User');
        await User.findByIdAndUpdate(this.teacher, {
          'rating.average': Math.round(stats[0].averageRating * 10) / 10,
          'rating.count': stats[0].totalRatings
        });
      }
    }
  } catch (error) {
    console.error('Error updating average rating:', error);
  }
});

// Method to vote on helpfulness
ratingSchema.methods.voteHelpful = function(userId, isHelpful) {
  const existingVote = this.votedBy.find(vote => vote.user.toString() === userId.toString());
  
  if (existingVote) {
    existingVote.isHelpful = isHelpful;
  } else {
    this.votedBy.push({
      user: userId,
      isHelpful
    });
  }
  
  // Recalculate helpful votes
  this.helpfulVotes = this.votedBy.filter(vote => vote.isHelpful).length;
  
  return this.save();
};

module.exports = mongoose.model('Rating', ratingSchema);