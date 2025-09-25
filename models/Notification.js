const mongoose = require('mongoose');

const notificationSchema = new mongoose.Schema({
  recipient: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User',
    required: [true, 'Recipient is required']
  },
  type: {
    type: String,
    required: [true, 'Notification type is required'],
    enum: [
      'project_approved',
      'project_rejected',
      'project_purchased',
      'friend_request',
      'friend_accepted',
      'call_request',
      'call_accepted',
      'call_rejected',
      'call_reminder',
      'payment_success',
      'payment_failed',
      'direct_message',
      'teacher_reply',
      'contact_response',
      'system_announcement'
    ]
  },
  title: {
    type: String,
    required: [true, 'Title is required'],
    maxlength: [100, 'Title cannot exceed 100 characters']
  },
  titleAr: {
    type: String,
    maxlength: [100, 'Arabic title cannot exceed 100 characters']
  },
  message: {
    type: String,
    required: [true, 'Message is required'],
    maxlength: [500, 'Message cannot exceed 500 characters']
  },
  messageAr: {
    type: String,
    maxlength: [500, 'Arabic message cannot exceed 500 characters']
  },
  
  // Related data
  relatedProject: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Project'
  },
  relatedVideoCall: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'VideoCall'
  },
  relatedUser: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'User'
  },
  relatedPayment: {
    type: mongoose.Schema.Types.ObjectId,
    ref: 'Payment'
  },
  
  // Action URL for frontend navigation
  actionUrl: String,
  
  // Status
  isRead: {
    type: Boolean,
    default: false
  },
  readAt: Date,
  
  // Priority
  priority: {
    type: String,
    enum: ['low', 'medium', 'high', 'urgent'],
    default: 'medium'
  },
  
  // Delivery
  isDelivered: {
    type: Boolean,
    default: false
  },
  deliveredAt: Date,
  deliveryMethod: {
    type: String,
    enum: ['socket', 'email', 'sms', 'push'],
    default: 'socket'
  },
  
  // Expiration
  expiresAt: Date,
  
  // Metadata
  metadata: mongoose.Schema.Types.Mixed
}, {
  timestamps: true,
  toJSON: { virtuals: true },
  toObject: { virtuals: true }
});

// Indexes
notificationSchema.index({ recipient: 1 });
notificationSchema.index({ type: 1 });
notificationSchema.index({ isRead: 1 });
notificationSchema.index({ priority: 1 });
notificationSchema.index({ createdAt: -1 });
notificationSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

// Compound indexes
notificationSchema.index({ recipient: 1, isRead: 1 });
notificationSchema.index({ recipient: 1, createdAt: -1 });

// Method to mark as read
notificationSchema.methods.markAsRead = function() {
  this.isRead = true;
  this.readAt = new Date();
  return this.save();
};

// Method to mark as delivered
notificationSchema.methods.markAsDelivered = function(method = 'socket') {
  this.isDelivered = true;
  this.deliveredAt = new Date();
  this.deliveryMethod = method;
  return this.save();
};

// Static method to create and send notification
notificationSchema.statics.createAndSend = async function(notificationData, io) {
  try {
    const notification = await this.create(notificationData);
    
    // Populate related data
    await notification.populate([
      { path: 'relatedProject', select: 'title' },
      { path: 'relatedUser', select: 'firstName lastName' },
      { path: 'relatedVideoCall', select: 'subject' }
    ]);
    
    // Send via Socket.IO if available
    if (io) {
      io.to(`user_${notification.recipient}`).emit('notification', {
        id: notification._id,
        type: notification.type,
        title: notification.title,
        titleAr: notification.titleAr,
        message: notification.message,
        messageAr: notification.messageAr,
        actionUrl: notification.actionUrl,
        priority: notification.priority,
        timestamp: notification.createdAt,
        isLive: true
      });
      
      await notification.markAsDelivered('socket');
    }
    
    return notification;
  } catch (error) {
    console.error('Error creating notification:', error);
    throw error;
  }
};

// Static method to get unread count for user
notificationSchema.statics.getUnreadCount = async function(userId) {
  return await this.countDocuments({
    recipient: userId,
    isRead: false
  });
};

// Static method to mark all as read for user
notificationSchema.statics.markAllAsRead = async function(userId) {
  return await this.updateMany(
    { recipient: userId, isRead: false },
    { 
      isRead: true, 
      readAt: new Date() 
    }
  );
};

module.exports = mongoose.model('Notification', notificationSchema);