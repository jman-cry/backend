const mongoose = require('mongoose');

const directMessageSchema = new mongoose.Schema({
  sender: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: [true, 'Sender is required']
  },
  recipient: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: [true, 'Recipient is required']
  },
  subject: {
    type: String,
    required: [true, 'Subject is required'],
    trim: true,
    maxlength: [200, 'Subject cannot exceed 200 characters']
  },
  message: {
    type: String,
    required: [true, 'Message is required'],
    maxlength: [2000, 'Message cannot exceed 2000 characters']
  },
  
  // Message status
  isRead: {
    type: Boolean,
    default: false
  },
  readAt: Date,
  
  // Reply information
  isReply: {
    type: Boolean,
    default: false
  },
  originalMessage: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'DirectMessage'
  },
  
  // Priority
  priority: {
    type: String,
    enum: ['low', 'medium', 'high'],
    default: 'medium'
  },
  
  // Metadata
  ipAddress: String,
  userAgent: String,
  
  // Soft delete
  isDeleted: {
    type: Boolean,
    default: false
  },
  deletedAt: Date,
  deletedBy: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  }
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Indexes
directMessageSchema.index({ sender: 1 });
directMessageSchema.index({ recipient: 1 });
directMessageSchema.index({ isRead: 1 });
directMessageSchema.index({ createdAt: -1 });
directMessageSchema.index({ isDeleted: 1 });

// Compound indexes
directMessageSchema.index({ recipient: 1, isRead: 1 });
directMessageSchema.index({ recipient: 1, createdAt: -1 });
directMessageSchema.index({ sender: 1, recipient: 1, createdAt: -1 });

// Text search index
directMessageSchema.index({
  subject: 'text',
  message: 'text'
});

// Virtual for conversation thread
directMessageSchema.virtual('conversationId').get(function() {
  const senderId = this.sender.toString();
  const recipientId = this.recipient.toString();
  
  // Create consistent conversation ID regardless of message direction
  return [senderId, recipientId].sort().join('_');
});

// Method to mark as read
directMessageSchema.methods.markAsRead = function() {
  this.isRead = true;
  this.readAt = new Date();
  return this.save();
};

// Method to soft delete
directMessageSchema.methods.softDelete = function(deletedBy) {
  this.isDeleted = true;
  this.deletedAt = new Date();
  this.deletedBy = deletedBy;
  return this.save();
};

// Static method to get conversation between two users
directMessageSchema.statics.getConversation = async function(userId1, userId2, options = {}) {
  const { page = 1, limit = 20 } = options;
  const skip = (page - 1) * limit;

  const messages = await this.find({
    $or: [
      { sender: userId1, recipient: userId2 },
      { sender: userId2, recipient: userId1 }
    ],
    isDeleted: false
  })
  .populate('sender', 'firstName lastName profileImage')
  .populate('recipient', 'firstName lastName profileImage')
  .sort({ createdAt: -1 })
  .skip(skip)
  .limit(limit);

  const total = await this.countDocuments({
    $or: [
      { sender: userId1, recipient: userId2 },
      { sender: userId2, recipient: userId1 }
    ],
    isDeleted: false
  });

  return {
    messages: messages.reverse(), // Reverse to show oldest first
    pagination: {
      current: page,
      pages: Math.ceil(total / limit),
      total,
      limit
    }
  };
};

// Static method to get unread count for user
directMessageSchema.statics.getUnreadCount = async function(userId) {
  return await this.countDocuments({
    recipient: userId,
    isRead: false,
    isDeleted: false
  });
};

// Static method to mark all messages as read for a conversation
directMessageSchema.statics.markConversationAsRead = async function(userId, otherUserId) {
  return await this.updateMany(
    {
      sender: otherUserId,
      recipient: userId,
      isRead: false,
      isDeleted: false
    },
    {
      isRead: true,
      readAt: new Date()
    }
  );
};

// Pre-save validation
directMessageSchema.pre('save', function(next) {
  if (this.sender.toString() === this.recipient.toString()) {
    return next(new Error('Cannot send message to yourself'));
  }
  next();
});

module.exports = mongoose.model('DirectMessage', directMessageSchema);