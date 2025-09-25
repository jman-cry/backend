const mongoose = require("mongoose");

const videoCallSchema = new mongoose.Schema(
  {
    callId: {
      type: String,
      unique: true,
      required: false,
    },
    type: {
      type: String,
      enum: ["one-to-one", "group"],
      required: [true, "Call type is required"],
    },
    subject: {
      type: String,
      required: [true, "Call subject is required"],
      trim: true,
      maxlength: [200, "Subject cannot exceed 200 characters"],
    },
    description: {
      type: String,
      maxlength: [1000, "Description cannot exceed 1000 characters"],
    },
    teacher: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Teacher is required"],
    },
    students: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],
    scheduledAt: {
      type: Date,
      required: [true, "Scheduled time is required"],
    },
    duration: {
      type: Number, // in minutes
      min: [1, "Duration must be at least 1 minute"],
    },
    status: {
      type: String,
      enum: [
        "scheduled",
        "pending",
        "accepted",
        "rejected",
        "ongoing",
        "completed",
        "cancelled",
      ],
      default: "pending",
    },

    // Call management
    startedAt: Date,
    endedAt: Date,
    actualDuration: Number, // actual call duration in minutes

    // Teacher response
    respondedAt: Date,
    teacherNotes: String,
    rejectionReason: String,

    // Points and payment
    pointsUsed: {
      type: Number,
      required: true,
      min: 1,
    },
    pointType: {
      type: String,
      enum: ["one_to_one_points", "group_points"],
      required: true,
    },

    // Feedback and ratings
    feedback: [
      {
        user: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "User",
          required: true,
        },
        rating: {
          type: Number,
          required: true,
          min: 1,
          max: 5,
        },
        comment: {
          type: String,
          maxlength: [500, "Comment cannot exceed 500 characters"],
        },
        createdAt: {
          type: Date,
          default: Date.now,
        },
      },
    ],

    // WebRTC connection details
    roomId: String,
    participants: [
      {
        userId: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "User",
        },
      },
    ],
    qualitySettings: {
      video: {
        resolution: {
          type: String,
          enum: ["720p", "1080p"],
          default: "720p",
        },
        frameRate: {
          type: Number,
          default: 30,
        },
      },
      audio: {
        bitrate: {
          type: Number,
          default: 128,
        },
      },
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// Indexes
videoCallSchema.index({ callId: 1 });
videoCallSchema.index({ teacher: 1 });
videoCallSchema.index({ students: 1 });
videoCallSchema.index({ status: 1 });
videoCallSchema.index({ scheduledAt: 1 });
videoCallSchema.index({ type: 1 });
videoCallSchema.index({ createdAt: -1 });

// Virtual for average rating
videoCallSchema.virtual("averageRating").get(function () {
  if (this.feedback.length === 0) return 0;

  const totalRating = this.feedback.reduce((sum, fb) => sum + fb.rating, 0);
  return Math.round((totalRating / this.feedback.length) * 10) / 10;
});

// Pre-save middleware to generate callId
videoCallSchema.pre("save", function (next) {
  if (!this.callId) {
    this.callId = `call_${Date.now()}_${Math.random()
      .toString(36)
      .substr(2, 9)}`;
  }
  next();
});

// Method to add participant
videoCallSchema.methods.addParticipant = function (userId) {
  const existingParticipant = this.participants.find(
    (p) => p.userId.toString() === userId.toString()
  );

  if (!existingParticipant) {
    this.participants.push({
      userId,
      joinedAt: new Date(),
    });
  }

  return this.save();
};

// Method to remove participant
videoCallSchema.methods.removeParticipant = function (userId) {
  const participant = this.participants.find(
    (p) => p.userId.toString() === userId.toString()
  );

  if (participant && !participant.leftAt) {
    participant.leftAt = new Date();
  }

  return this.save();
};

// Method to calculate earnings for teacher
videoCallSchema.methods.calculateTeacherEarnings = function () {
  const baseRate = this.type === "one-to-one" ? 150 : 100; // SAR per point
  const teacherShare = 0.4; // 40% to teacher
  return this.pointsUsed * baseRate * teacherShare;
};

module.exports = mongoose.model("VideoCall", videoCallSchema);
