const { authenticateSocket } = require('../middleware/auth');
const VideoCall = require('../models/VideoCall');
const Notification = require('../models/Notification');

// Store active connections
const activeConnections = new Map();
const callRooms = new Map();

const initializeSocket = (io) => {
  console.log('🔌 Initializing Socket.IO server');

  // Authentication middleware
  io.use(authenticateSocket);

  io.on('connection', (socket) => {
    console.log(`✅ User connected: ${socket.user.fullName} (${socket.userId})`);
    
    // Store connection
    activeConnections.set(socket.userId, {
      socket,
      user: socket.user,
      connectedAt: new Date()
    });

    // Join user to their personal notification room
    socket.join(`user_${socket.userId}`);

    // Emit user online status
    socket.broadcast.emit('user_online', {
      userId: socket.userId,
      userName: socket.user.fullName
    });

    // Handle video call events
    setupVideoCallHandlers(socket, io);

    // Handle notification events
    setupNotificationHandlers(socket, io);

    // Handle chat events
    setupChatHandlers(socket, io);

    // Handle disconnection
    socket.on('disconnect', (reason) => {
      console.log(`🔌 User disconnected: ${socket.user.fullName} (${reason})`);
      
      // Remove from active connections
      activeConnections.delete(socket.userId);
      
      // Leave all call rooms
      for (const [roomId, room] of callRooms.entries()) {
        if (room.participants.has(socket.userId)) {
          handleLeaveCall(socket, roomId, io);
        }
      }

      // Emit user offline status
      socket.broadcast.emit('user_offline', {
        userId: socket.userId,
        userName: socket.user.fullName
      });
    });
  });

  console.log('✅ Socket.IO server initialized');
};

// Video call event handlers
const setupVideoCallHandlers = (socket, io) => {
  // Join call room
  socket.on('join_call', async (callId) => {
    try {
      console.log(`📞 User ${socket.user.fullName} joining call: ${callId}`);

      // Validate call access
      const call = await VideoCall.findOne({
        $or: [
          { _id: callId },
          { callId: callId }
        ]
      });

      if (!call) {
        socket.emit('error', { message: 'Call not found' });
        return;
      }

      // Check if user is participant
      const isTeacher = call.teacher.toString() === socket.userId;
      const isStudent = call.students.some(student => student.toString() === socket.userId);

      if (!isTeacher && !isStudent) {
        socket.emit('error', { message: 'Access denied' });
        return;
      }

      // Join the call room
      socket.join(callId);
      
      // Initialize room if it doesn't exist
      if (!callRooms.has(callId)) {
        callRooms.set(callId, {
          callId,
          participants: new Map(),
          createdAt: new Date()
        });
      }

      const room = callRooms.get(callId);
      
      // Add participant to room
      room.participants.set(socket.userId, {
        userId: socket.userId,
        userName: socket.user.fullName,
        role: isTeacher ? 'teacher' : 'student',
        joinedAt: new Date(),
        socket: socket
      });

      console.log(`✅ User ${socket.user.fullName} joined call room: ${callId}`);

      // Notify other participants
      socket.to(callId).emit('user_joined', {
        userId: socket.userId,
        userName: socket.user.fullName,
        role: isTeacher ? 'teacher' : 'student'
      });

      // Send current participants to the new user
      const participants = Array.from(room.participants.values()).map(p => ({
        userId: p.userId,
        userName: p.userName,
        role: p.role
      }));

      socket.emit('room_participants', { participants });

    } catch (error) {
      console.error('Error joining call:', error);
      socket.emit('error', { message: 'Failed to join call' });
    }
  });

  // Leave call room
  socket.on('leave_call', (callId) => {
    handleLeaveCall(socket, callId, io);
  });

  // WebRTC signaling
  socket.on('offer', (data) => {
    console.log(`📤 Relaying offer from ${socket.userId} to ${data.to} for call ${data.callId}`);
    socket.to(data.callId).emit('offer', {
      offer: data.offer,
      from: socket.userId,
      callId: data.callId
    });
  });

  socket.on('answer', (data) => {
    console.log(`📤 Relaying answer from ${socket.userId} to ${data.to} for call ${data.callId}`);
    socket.to(data.callId).emit('answer', {
      answer: data.answer,
      from: socket.userId,
      callId: data.callId
    });
  });

  socket.on('ice_candidate', (data) => {
    console.log(`🧊 Relaying ICE candidate from ${socket.userId} to ${data.to} for call ${data.callId}`);
    socket.to(data.callId).emit('ice_candidate', {
      candidate: data.candidate,
      from: socket.userId,
      callId: data.callId
    });
  });

  // Media controls
  socket.on('media_control', (data) => {
    console.log(`🎥 Media control from ${socket.userId}:`, data);
    socket.to(data.callId).emit('user_media_changed', {
      userId: socket.userId,
      type: data.type,
      enabled: data.enabled
    });
  });

  // Screen sharing
  socket.on('start_screen_share', (data) => {
    console.log(`🖥️ Screen share started by ${socket.userId} in call ${data.callId}`);
    socket.to(data.callId).emit('screen_share_started', {
      userId: socket.userId,
      callId: data.callId
    });
  });

  socket.on('stop_screen_share', (data) => {
    console.log(`🖥️ Screen share stopped by ${socket.userId} in call ${data.callId}`);
    socket.to(data.callId).emit('screen_share_stopped', {
      userId: socket.userId,
      callId: data.callId
    });
  });

  // Call response (teacher accepting/rejecting calls)
  socket.on('call_response', async (data) => {
    try {
      console.log(`📞 Call response from ${socket.userId}:`, data);

      const { callId, status, notes } = data;

      // Update call in database
      const call = await VideoCall.findOne({
        $or: [
          { _id: callId },
          { callId: callId }
        ],
        teacher: socket.userId
      });

      if (!call) {
        socket.emit('error', { message: 'Call not found' });
        return;
      }

      call.status = status;
      call.respondedAt = new Date();
      call.teacherNotes = notes;

      if (status === 'rejected') {
        call.rejectionReason = notes;
        
        // Refund points to all participants
        const User = require('../models/User');
        const pointField = call.pointType === 'one_to_one_points' ? 'oneToOneCallPoints' : 'groupCallPoints';
        
        if (call.type === 'group') {
          // Refund points to all students in group call
          const bulkOps = call.students.map((studentId) => ({
            updateOne: {
              filter: { _id: studentId },
              update: { $inc: { [pointField]: call.pointsUsed } },
            },
          }));
          
          await User.bulkWrite(bulkOps);
          console.log(`✅ Socket: Refunded ${call.pointsUsed} ${call.pointType} to ${call.students.length} participants due to call rejection`);
        } else {
          // Refund points to single student in one-to-one call
          await User.findByIdAndUpdate(call.students[0], {
            $inc: { [pointField]: call.pointsUsed }
          });
          console.log(`✅ Socket: Refunded ${call.pointsUsed} ${call.pointType} to student ${call.students[0]} due to call rejection`);
        }
      }

      await call.save();

      // Notify all participants about status change
      call.students.forEach(studentId => {
        io.to(`user_${studentId}`).emit('call_status_updated', {
          callId: call.callId || call._id,
          status: call.status,
          teacherNotes: call.teacherNotes
        });
      });

      console.log(`✅ Call ${status} successfully`);

    } catch (error) {
      console.error('Error processing call response:', error);
      socket.emit('error', { message: 'Failed to process call response' });
    }
  });
};

// Notification event handlers
const setupNotificationHandlers = (socket, io) => {
  // Mark notification as read
  socket.on('notification_read', async (notificationId) => {
    try {
      const notification = await Notification.findOne({
        _id: notificationId,
        recipient: socket.userId
      });

      if (notification && !notification.isRead) {
        await notification.markAsRead();
        console.log(`📖 Notification marked as read: ${notificationId}`);
      }
    } catch (error) {
      console.error('Error marking notification as read:', error);
    }
  });

  // Get unread notification count
  socket.on('get_unread_count', async () => {
    try {
      const count = await Notification.getUnreadCount(socket.userId);
      socket.emit('unread_count', { count });
    } catch (error) {
      console.error('Error getting unread count:', error);
    }
  });
};

// Chat event handlers
const setupChatHandlers = (socket, io) => {
  // Send chat message in call
  socket.on('chat_message', async (data) => {
    try {
      const { text, callId } = data;

      if (!text || !callId) {
        socket.emit('error', { message: 'Invalid chat message data' });
        return;
      }

      // Validate that user is in the call
      const room = callRooms.get(callId);
      if (!room || !room.participants.has(socket.userId)) {
        socket.emit('error', { message: 'Not in call room' });
        return;
      }

      const message = {
        id: `msg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
        text: text.trim(),
        sender: {
          _id: socket.userId,
          firstName: socket.user.firstName,
          lastName: socket.user.lastName
        },
        timestamp: new Date(),
        callId
      };

      // Broadcast message to all participants in the call
      io.to(callId).emit('chat_message', message);

      console.log(`💬 Chat message sent in call ${callId} by ${socket.user.fullName}`);

    } catch (error) {
      console.error('Error handling chat message:', error);
      socket.emit('error', { message: 'Failed to send message' });
    }
  });
};

// Helper function to handle leaving call
const handleLeaveCall = (socket, callId, io) => {
  try {
    console.log(`📞 User ${socket.user.fullName} leaving call: ${callId}`);

    const room = callRooms.get(callId);
    if (room && room.participants.has(socket.userId)) {
      // Remove participant from room
      room.participants.delete(socket.userId);

      // Leave socket room
      socket.leave(callId);

      // Notify other participants
      socket.to(callId).emit('user_left', {
        userId: socket.userId,
        userName: socket.user.fullName
      });

      // Clean up empty rooms
      if (room.participants.size === 0) {
        callRooms.delete(callId);
        console.log(`🧹 Cleaned up empty call room: ${callId}`);
      }

      console.log(`✅ User ${socket.user.fullName} left call: ${callId}`);
    }
  } catch (error) {
    console.error('Error leaving call:', error);
  }
};

// Helper function to send notification to user
const sendNotificationToUser = async (userId, notification, io) => {
  try {
    // Send via Socket.IO if user is connected
    const connection = activeConnections.get(userId.toString());
    if (connection) {
      connection.socket.emit('notification', notification);
      console.log(`📨 Notification sent to ${connection.user.fullName}`);
      return true;
    }
    
    console.log(`📭 User ${userId} not connected, notification stored in database`);
    return false;
  } catch (error) {
    console.error('Error sending notification:', error);
    return false;
  }
};

// Get active connections count
const getActiveConnectionsCount = () => {
  return activeConnections.size;
};

// Get active call rooms
const getActiveCallRooms = () => {
  return Array.from(callRooms.entries()).map(([callId, room]) => ({
    callId,
    participantCount: room.participants.size,
    participants: Array.from(room.participants.values()).map(p => ({
      userId: p.userId,
      userName: p.userName,
      role: p.role,
      joinedAt: p.joinedAt
    }))
  }));
};

module.exports = {
  initializeSocket,
  sendNotificationToUser,
  getActiveConnectionsCount,
  getActiveCallRooms
};