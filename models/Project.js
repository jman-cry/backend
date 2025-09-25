const mongoose = require('mongoose');

const projectSectionSchema = new mongoose.Schema({
  title: {
    type: String,
    required: [true, 'Section title is required'],
    trim: true
  },
  description: {
    type: String,
    required: [true, 'Section description is required']
  },
  content: {
    type: String,
    required: [true, 'Section content is required']
  },
  order: {
    type: Number,
    required: true,
    min: 1
  },
  pdfFile: {
    public_id: String,
    url: String,
    originalName: String,
    size: Number
  },
  optionalPdfFile: {
    public_id: String,
    url: String,
    originalName: String,
    size: Number
  }
}, {
  timestamps: true
});

const projectSchema = new mongoose.Schema({
  title: {
    type: String,
    required: [true, 'Project title is required'],
    trim: true,
    maxlength: [200, 'Title cannot exceed 200 characters']
  },
  description: {
    type: String,
    required: [true, 'Project description is required'],
    maxlength: [500, 'Description cannot exceed 500 characters']
  },
  fullDescription: {
    type: String,
    required: [true, 'Full description is required'],
    maxlength: [2000, 'Full description cannot exceed 2000 characters']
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
  estimatedHours: {
    type: Number,
    required: [true, 'Estimated hours is required'],
    min: [1, 'Estimated hours must be at least 1']
  },
  price: {
    type: Number,
    required: [true, 'Price is required'],
    min: [0, 'Price cannot be negative'],
    default: 2500
  },
  teacher: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: [true, 'Teacher is required']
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
  prerequisites: [{
    type: String,
    trim: true
  }],
  learningOutcomes: [{
    type: String,
    trim: true
  }],
  sections: [projectSectionSchema],
  
  // Status and approval
  isApproved: {
    type: Boolean,
    default: false
  },
  approvedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  approvedAt: Date,
  rejectionReason: String,
  
  // Statistics
  totalEnrollments: {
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
  views: {
    type: Number,
    default: 0
  },
  
  // SEO and metadata
  slug: {
    type: String,
    unique: true
  },
  metaDescription: String,
  metaKeywords: [String],
  
  // Visibility
  isPublished: {
    type: Boolean,
    default: false
  },
  publishedAt: Date
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Indexes
projectSchema.index({ title: 'text', description: 'text', tags: 'text' });
projectSchema.index({ category: 1 });
projectSchema.index({ difficulty: 1 });
projectSchema.index({ teacher: 1 });
projectSchema.index({ isApproved: 1 });
projectSchema.index({ isPublished: 1 });
projectSchema.index({ 'rating.average': -1 });
projectSchema.index({ totalEnrollments: -1 });
projectSchema.index({ createdAt: -1 });
projectSchema.index({ price: 1 });

// Virtual for teacher earnings from this project
projectSchema.virtual('teacherEarnings').get(function() {
  return this.totalEnrollments * (this.price * 0.4); // 40% to teacher
});

// Pre-save middleware to generate slug
projectSchema.pre('save', function(next) {
  if (this.isModified('title')) {
    this.slug = this.title
      .toLowerCase()
      .replace(/[^a-z0-9\s-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .trim('-');
  }
  next();
});

// Method to calculate average rating
projectSchema.methods.calculateAverageRating = async function() {
  const Rating = mongoose.model('Rating');
  
  const stats = await Rating.aggregate([
    {
      $match: {
        project: this._id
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

module.exports = mongoose.model('Project', projectSchema);