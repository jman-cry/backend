const Course = require('../models/Course');

// Store active course sessions
const activeSessions = new Map();

const initializeCourseSocket = (io) => {
  console.log('🎓 Initializing Course Socket handlers');

  io.on('connection', (socket) => {
    // Join course session room
    socket.on('join_course_session', async (data) => {
      try {
        const { courseId, sessionId } = data;
        console.log(`📚 User ${socket.user.fullName} joining course session: ${sessionId}`);

        // Validate session access
        const course = await Course.findById(courseId);
        if (!course) {
          socket.emit('error', { message: 'Course not found' });
          return;
        }

        const session = course.sessions.id(sessionId);
        if (!session) {
          socket.emit('error', { message: 'Session not found' });
          return;
        }

        // Check if user has access
        const isTeacher = course.teacher.toString() === socket.userId;
        const isEnrolledStudent = session.enrolledStudents.some(
          enrollment => enrollment.student.toString() === socket.userId
        );

        if (!isTeacher && !isEnrolledStudent) {
          socket.emit('error', { message: 'Access denied to session' });
          return;
        }

        // Join the session room
        const roomId = session.roomId;
        socket.join(roomId);

        // Initialize session if it doesn't exist
        if (!activeSessions.has(roomId)) {
          activeSessions.set(roomId, {
            courseId,
            sessionId,
            roomId,
            participants: new Map(),
            teacher: null,
            createdAt: new Date()
          });
        }

        const sessionRoom = activeSessions.get(roomId);

        // Add participant to session
        sessionRoom.participants.set(socket.userId, {
          userId: socket.userId,
          userName: socket.user.fullName,
          role: isTeacher ? 'teacher' : 'student',
          socket: socket,
          joinedAt: new Date()
        });

        if (isTeacher) {
          sessionRoom.teacher = socket.userId;
        }

        console.log(`✅ User ${socket.user.fullName} joined course session room: ${roomId}`);

        // Notify other participants
        socket.to(roomId).emit('participant_joined', {
          userId: socket.userId,
          userName: socket.user.fullName,
          role: isTeacher ? 'teacher' : 'student'
        });

        // Send current participants to the new user
        const participants = Array.from(sessionRoom.participants.values()).map(p => ({
          userId: p.userId,
          userName: p.userName,
          role: p.role
        }));

        socket.emit('session_participants', { participants });

        // Log connection in database
        await session.logConnection(socket.userId, 'joined');

      } catch (error) {
        console.error('Error joining course session:', error);
        socket.emit('error', { message: 'Failed to join session' });
      }
    });

    // Leave course session room
    socket.on('leave_course_session', async (data) => {
      await handleLeaveSession(socket, data.roomId);
    });

    // WebRTC signaling for course sessions
    socket.on('course_offer', (data) => {
      console.log(`📤 Relaying course offer from ${socket.userId} to ${data.to} for session ${data.roomId}`);
      socket.to(data.roomId).emit('course_offer', {
        offer: data.offer,
        from: socket.userId,
        roomId: data.roomId
      });
    });

    socket.on('course_answer', (data) => {
      console.log(`📤 Relaying course answer from ${socket.userId} to ${data.to} for session ${data.roomId}`);
      socket.to(data.roomId).emit('course_answer', {
        answer: data.answer,
        from: socket.userId,
        roomId: data.roomId
      });
    });

    socket.on('course_ice_candidate', (data) => {
      console.log(`🧊 Relaying course ICE candidate from ${socket.userId} for session ${data.roomId}`);
      socket.to(data.roomId).emit('course_ice_candidate', {
        candidate: data.candidate,
        from: socket.userId,
        roomId: data.roomId
      });
    });

    // Media controls for course sessions
    socket.on('course_media_control', (data) => {
      console.log(`🎥 Course media control from ${socket.userId}:`, data);
      socket.to(data.roomId).emit('participant_media_changed', {
        userId: socket.userId,
        type: data.type,
        enabled: data.enabled
      });
    });

    // Screen sharing for course sessions
    socket.on('start_course_screen_share', (data) => {
      console.log(`🖥️ Course screen share started by ${socket.userId} in session ${data.roomId}`);
      socket.to(data.roomId).emit('course_screen_share_started', {
        userId: socket.userId,
        roomId: data.roomId
      });
    });

    socket.on('stop_course_screen_share', (data) => {
      console.log(`🖥️ Course screen share stopped by ${socket.userId} in session ${data.roomId}`);
      socket.to(data.roomId).emit('course_screen_share_stopped', {
        userId: socket.userId,
        roomId: data.roomId
      });
    });

    // Session chat
    socket.on('course_chat_message', async (data) => {
      try {
        const { text, roomId } = data;

        if (!text || !roomId) {
          socket.emit('error', { message: 'Invalid chat message data' });
          return;
        }

        // Validate that user is in the session
        const sessionRoom = activeSessions.get(roomId);
        if (!sessionRoom || !sessionRoom.participants.has(socket.userId)) {
          socket.emit('error', { message: 'Not in session room' });
          return;
        }

        const message = {
          id: `msg_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
          text: text.trim(),
          sender: {
            _id: socket.userId,
            firstName: socket.user.firstName,
            lastName: socket.user.lastName,
            role: sessionRoom.participants.get(socket.userId).role
          },
          timestamp: new Date(),
          roomId
        };

        // Broadcast message to all participants in the session
        io.to(roomId).emit('course_chat_message', message);

        console.log(`💬 Course chat message sent in session ${roomId} by ${socket.user.fullName}`);

      } catch (error) {
        console.error('Error handling course chat message:', error);
        socket.emit('error', { message: 'Failed to send message' });
      }
    });

    // Handle disconnection
    socket.on('disconnect', () => {
      // Clean up from all active sessions
      for (const [roomId, sessionRoom] of activeSessions.entries()) {
        if (sessionRoom.participants.has(socket.userId)) {
          handleLeaveSession(socket, roomId);
        }
      }
    });
  });
};

// Helper function to handle leaving session
const handleLeaveSession = async (socket, roomId) => {
  try {
    console.log(`📚 User ${socket.user.fullName} leaving course session: ${roomId}`);

    const sessionRoom = activeSessions.get(roomId);
    if (sessionRoom && sessionRoom.participants.has(socket.userId)) {
      // Remove participant from session
      sessionRoom.participants.delete(socket.userId);

      // Leave socket room
      socket.leave(roomId);

      // Notify other participants
      socket.to(roomId).emit('participant_left', {
        userId: socket.userId,
        userName: socket.user.fullName
      });

      // Log disconnection in database
      try {
        const course = await Course.findById(sessionRoom.courseId);
        if (course) {
          const session = course.sessions.id(sessionRoom.sessionId);
          if (session) {
            await session.logConnection(socket.userId, 'left');
            await session.markAttendance(socket.userId, false);
          }
        }
      } catch (dbError) {
        console.error('Error logging session leave:', dbError);
      }

      // Clean up empty sessions
      if (sessionRoom.participants.size === 0) {
        activeSessions.delete(roomId);
        console.log(`🧹 Cleaned up empty course session: ${roomId}`);
      }

      console.log(`✅ User ${socket.user.fullName} left course session: ${roomId}`);
    }
  } catch (error) {
    console.error('Error leaving course session:', error);
  }
};

// Get active sessions count
const getActiveSessionsCount = () => {
  return activeSessions.size;
};

// Get active session details
const getActiveSessionDetails = () => {
  return Array.from(activeSessions.entries()).map(([roomId, session]) => ({
    roomId,
    courseId: session.courseId,
    sessionId: session.sessionId,
    participantCount: session.participants.size,
    hasTeacher: !!session.teacher,
    participants: Array.from(session.participants.values()).map(p => ({
      userId: p.userId,
      userName: p.userName,
      role: p.role,
      joinedAt: p.joinedAt
    }))
  }));
};

module.exports = {
  initializeCourseSocket,
  getActiveSessionsCount,
  getActiveSessionDetails
};