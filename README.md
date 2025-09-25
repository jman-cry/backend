# LMS Backend - Saudi Arabian Learning Management System

A comprehensive backend API for a Learning Management System built with Express.js, MongoDB, and Socket.IO, specifically designed for the Saudi Arabian market.

## 🚀 Features

### Core Features
- **User Management**: Students, Teachers, and Admins with role-based access
- **Project Management**: Educational projects with sections, files, and ratings
- **Video Calls**: Real-time video calls with WebRTC and Socket.IO
- **Payment Integration**: Tap Payments integration for Saudi market
- **File Management**: Cloudinary integration for file uploads
- **Real-time Notifications**: Socket.IO powered notifications
- **Email System**: Nodemailer for email notifications

### Saudi-Specific Features
- **Arabic Language Support**: RTL support and Arabic content
- **Saudi Phone Validation**: +966 phone number validation
- **Tap Payments**: Saudi payment gateway integration
- **Saudi Business Hours**: Business logic for Saudi working hours
- **SAR Currency**: Saudi Riyal as default currency

## 🛠 Tech Stack

- **Runtime**: Node.js
- **Framework**: Express.js
- **Database**: MongoDB with Mongoose
- **Real-time**: Socket.IO
- **Authentication**: JWT
- **File Storage**: Cloudinary
- **Payment Gateway**: Tap Payments
- **Email**: Nodemailer
- **Validation**: Express Validator
- **Security**: Helmet, CORS, Rate Limiting

## 📦 Installation

1. **Clone and navigate to backend directory**:
```bash
cd backend
```

2. **Install dependencies**:
```bash
npm install
```

3. **Environment Setup**:
```bash
cp .env.example .env
```

4. **Configure environment variables** in `.env`:
```env
# Database
MONGODB_URI=mongodb://localhost:27017/lms_saudi

# JWT
JWT_SECRET=your_super_secret_jwt_key_here
JWT_EXPIRE=7d

# Email (Gmail example)
EMAIL_HOST=smtp.gmail.com
EMAIL_PORT=587
EMAIL_USERNAME=your_email@gmail.com
EMAIL_PASSWORD=your_app_password

# Cloudinary
CLOUDINARY_CLOUD_NAME=your_cloud_name
CLOUDINARY_API_KEY=your_api_key
CLOUDINARY_API_SECRET=your_api_secret

# Tap Payments
TAP_SECRET_KEY=sk_test_your_secret_key
TAP_PUBLIC_KEY=pk_test_your_public_key

# Frontend URL
FRONTEND_URL=http://localhost:3000
```

5. **Start the server**:
```bash
# Development
npm run dev

# Production
npm start
```

6. **Seed the database** (optional):
```bash
npm run seed
```

## 📚 API Documentation

### Authentication Endpoints
- `POST /api/auth/register` - Register new user
- `POST /api/auth/login` - User login
- `GET /api/auth/profile` - Get user profile
- `PUT /api/auth/profile` - Update user profile
- `POST /api/auth/forgot-password` - Request password reset
- `POST /api/auth/reset-password` - Reset password
- `GET /api/auth/verify-email/:token` - Verify email

### Student Endpoints
- `GET /api/student/dashboard` - Student dashboard data
- `GET /api/student/projects` - Browse projects
- `GET /api/student/projects/:id` - Get project details
- `POST /api/student/projects/:id/purchase` - Purchase project
- `POST /api/student/projects/:id/rate` - Rate project
- `GET /api/student/recordings` - Browse recordings
- `POST /api/student/points/purchase` - Purchase call points
- `GET /api/student/calls` - Get my calls
- `POST /api/student/calls/one-to-one` - Schedule 1-on-1 call
- `POST /api/student/calls/group` - Schedule group call
- `GET /api/student/friends` - Get friends list
- `POST /api/student/friend-requests/send` - Send friend request

### Teacher Endpoints
- `GET /api/teacher/dashboard` - Teacher dashboard data
- `GET /api/teacher/projects` - Get my projects
- `POST /api/teacher/projects` - Create project
- `PUT /api/teacher/projects/:id` - Update project
- `DELETE /api/teacher/projects/:id` - Delete project
- `POST /api/teacher/projects/:id/sections` - Add project section
- `GET /api/teacher/calls/incoming` - Get incoming calls
- `GET /api/teacher/calls/history` - Get call history
- `PUT /api/teacher/calls/:id/respond` - Respond to call
- `GET /api/teacher/earnings` - Get earnings data
- `POST /api/teacher/payout` - Request payout

### Admin Endpoints
- `GET /api/admin/dashboard` - Admin dashboard stats
- `GET /api/admin/users` - Get all users
- `POST /api/admin/users` - Create user
- `PUT /api/admin/users/:id` - Update user
- `DELETE /api/admin/users/:id` - Delete user
- `GET /api/admin/projects` - Get all projects
- `PUT /api/admin/projects/:id/approve` - Approve project
- `GET /api/admin/payments` - Get payment history

### Video Call Endpoints
- `GET /api/video-calls/:id` - Get call details
- `POST /api/video-calls/:id/start` - Start call (Teacher)
- `POST /api/video-calls/:id/end` - End call (Teacher)
- `POST /api/video-calls/:id/join` - Join call (Student)
- `POST /api/video-calls/:id/leave` - Leave call (Student)
- `POST /api/video-calls/:id/feedback` - Add feedback

### Payment Endpoints
- `GET /api/payments/status/:paymentId` - Get payment status
- `POST /api/payments/webhook/tap` - Tap payments webhook
- `POST /api/payments/refund/:paymentId` - Process refund (Admin)

### Contact Endpoints
- `POST /api/contact` - Submit contact form
- `GET /api/contact/messages` - Get all messages (Admin)
- `POST /api/contact/messages/:id/respond` - Respond to message (Admin)

## 🔌 Socket.IO Events

### Video Call Events
- `join_call` - Join a call room
- `leave_call` - Leave a call room
- `offer` - WebRTC offer
- `answer` - WebRTC answer
- `ice_candidate` - ICE candidate
- `media_control` - Toggle audio/video
- `start_screen_share` - Start screen sharing
- `stop_screen_share` - Stop screen sharing
- `call_response` - Teacher accept/reject call

### Notification Events
- `notification` - Receive real-time notification
- `notification_read` - Mark notification as read
- `get_unread_count` - Get unread notification count

### Chat Events
- `chat_message` - Send chat message in call
- `user_joined` - User joined call
- `user_left` - User left call

## 🗄 Database Models

### User Model
- Personal information (name, email, phone)
- Role-based fields (teacher specialization, student points)
- Authentication fields (password, tokens)
- Preferences and settings

### Project Model
- Project information and content
- Sections with files and materials
- Approval workflow
- Statistics and ratings

### VideoCall Model
- Call scheduling and management
- Participant tracking
- WebRTC session data
- Feedback and ratings

### Payment Model
- Payment processing with Tap
- Transaction tracking
- Refund management
- Earnings calculation

### Notification Model
- Real-time notifications
- Multi-language support
- Delivery tracking

## 🔒 Security Features

- **JWT Authentication**: Secure token-based authentication
- **Role-based Access Control**: Different permissions for each role
- **Rate Limiting**: Prevent API abuse
- **Input Validation**: Comprehensive input validation
- **Data Sanitization**: Prevent NoSQL injection
- **CORS Protection**: Configured for frontend domain
- **Helmet Security**: Security headers
- **Password Hashing**: bcrypt with salt rounds

## 🌍 Internationalization

- **Arabic (RTL)**: Primary language with RTL support
- **English (LTR)**: Secondary language support
- **Error Messages**: Bilingual error messages
- **Email Templates**: Arabic and English templates
- **Phone Validation**: Saudi phone number format

## 📊 Monitoring & Logging

- **Morgan Logging**: HTTP request logging
- **Error Handling**: Comprehensive error handling
- **Health Check**: `/health` endpoint for monitoring
- **Performance**: Compression and optimization

## 🚀 Deployment

### Environment Variables
Ensure all required environment variables are set:
- Database connection
- JWT secret
- Email configuration
- Cloudinary credentials
- Tap Payments keys
- Frontend URL

### Production Considerations
- Use MongoDB Atlas or dedicated MongoDB server
- Configure Redis for session storage (optional)
- Set up SSL certificates
- Configure reverse proxy (nginx)
- Set up monitoring and logging
- Configure backup strategy

## 🧪 Testing

```bash
# Run tests
npm test

# Run with coverage
npm run test:coverage
```

## 📝 API Response Format

### Success Response
```json
{
  "success": true,
  "message": "Operation successful",
  "messageAr": "تم بنجاح",
  "data": { ... }
}
```

### Error Response
```json
{
  "success": false,
  "message": "Error message",
  "messageAr": "رسالة الخطأ",
  "errors": { ... }
}
```

### Pagination Response
```json
{
  "success": true,
  "data": [...],
  "pagination": {
    "current": 1,
    "pages": 5,
    "total": 50,
    "limit": 10
  }
}
```

## 🤝 Contributing

1. Fork the repository
2. Create a feature branch
3. Make your changes
4. Add tests if applicable
5. Submit a pull request

## 📄 License

This project is licensed under the MIT License.

## 🆘 Support

For support and questions:
- Email: support@lms-saudi.com
- Documentation: [API Docs](./docs/api.md)
- Issues: [GitHub Issues](./issues)

---

Built with ❤️ for the Saudi Arabian education sector