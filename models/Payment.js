const mongoose = require("mongoose");

const paymentSchema = new mongoose.Schema(
  {
    transactionId: {
      type: String,
      required: false,
      unique: true,
    },
    tapPaymentId: {
      type: String,
      unique: true,
      sparse: true,
    },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "User is required"],
    },
    amount: {
      type: Number,
      required: [true, "Amount is required"],
      min: [0, "Amount cannot be negative"],
    },
    currency: {
      type: String,
      default: "SAR",
      enum: ["SAR", "USD", "EUR"],
    },
    type: {
      type: String,
      required: [true, "Payment type is required"],
      enum: [
        "project_purchase",
        "course_session",
        "one_to_one_points",
        "group_points",
        "teacher_payout",
        "teacher_earning_from_call",
      ],
    },
    status: {
      type: String,
      enum: [
        "pending",
        "completed",
        "failed",
        "refunded",
        "cancelled",
        "redirected",
      ],
      default: "pending",
    },
    description: {
      type: String,
      required: true,
    },

    // Related items
    project: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Project",
    },
    course: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Course",
    },
    session: {
      type: mongoose.Schema.Types.ObjectId,
    },
    videoCall: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "VideoCall",
    },

    // Points purchase details
    pointsPurchased: Number,
    pointsType: {
      type: String,
      enum: ["one_to_one_points", "group_points"],
    },

    // Payment gateway details
    paymentMethod: {
      type: String,
      enum: ["card", "hosted_page", "apple_pay", "google_pay", "mada"],
      default: "hosted_page",
    },
    gatewayResponse: {
      id: String,
      status: String,
      reference: String,
      track: String,
      receipt: String,
      acquirer: String,
      code: String,
      message: String,
      response: mongoose.Schema.Types.Mixed,
    },

    // Refund information
    refundAmount: Number,
    refundReason: String,
    refundedAt: Date,
    refundedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
    },

    // Failure information
    failureReason: String,
    failureCode: String,

    // Teacher payout details (for teacher payments)
    payoutDetails: {
      bankAccount: String,
      accountHolder: String,
      bankName: String,
      swiftCode: String,
      notes: String,
    },

    // Metadata
    ipAddress: String,
    userAgent: String,

    // Timestamps for different states
    completedAt: Date,
    failedAt: Date,

    // Webhook tracking
    webhookReceived: {
      type: Boolean,
      default: false,
    },
    webhookData: mongoose.Schema.Types.Mixed,
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// Indexes
paymentSchema.index({ transactionId: 1 });
paymentSchema.index({ tapPaymentId: 1 });
paymentSchema.index({ user: 1 });
paymentSchema.index({ status: 1 });
paymentSchema.index({ type: 1 });
paymentSchema.index({ createdAt: -1 });
paymentSchema.index({ amount: 1 });

// Virtual for formatted amount
paymentSchema.virtual("formattedAmount").get(function () {
  return `${this.amount} ${this.currency}`;
});

// Pre-save middleware to generate transaction ID
paymentSchema.pre("save", function (next) {
  if (!this.transactionId) {
    this.transactionId = `txn_${Date.now()}_${Math.random()
      .toString(36)
      .substr(2, 9)}`;
  }
  next();
});

// Method to mark as completed
paymentSchema.methods.markCompleted = function (gatewayData = {}) {
  this.status = "completed";
  this.completedAt = new Date();
  this.gatewayResponse = { ...this.gatewayResponse, ...gatewayData };
  return this.save();
};

// Method to mark as failed
paymentSchema.methods.markFailed = function (reason, code = null) {
  this.status = "failed";
  this.failedAt = new Date();
  this.failureReason = reason;
  this.failureCode = code;
  return this.save();
};

// Method to process refund
paymentSchema.methods.processRefund = function (amount, reason, adminId) {
  this.status = "refunded";
  this.refundAmount = amount || this.amount;
  this.refundReason = reason;
  this.refundedAt = new Date();
  this.refundedBy = adminId;
  return this.save();
};

// Static method to get payment statistics
paymentSchema.statics.getStatistics = async function (filters = {}) {
  const pipeline = [
    { $match: filters },
    {
      $group: {
        _id: null,
        totalAmount: { $sum: "$amount" },
        completedAmount: {
          $sum: {
            $cond: [{ $eq: ["$status", "completed"] }, "$amount", 0],
          },
        },
        pendingAmount: {
          $sum: {
            $cond: [{ $eq: ["$status", "pending"] }, "$amount", 0],
          },
        },
        failedAmount: {
          $sum: {
            $cond: [{ $eq: ["$status", "failed"] }, "$amount", 0],
          },
        },
        totalCount: { $sum: 1 },
        completedCount: {
          $sum: {
            $cond: [{ $eq: ["$status", "completed"] }, 1, 0],
          },
        },
      },
    },
  ];

  const result = await this.aggregate(pipeline);
  return (
    result[0] || {
      totalAmount: 0,
      completedAmount: 0,
      pendingAmount: 0,
      failedAmount: 0,
      totalCount: 0,
      completedCount: 0,
    }
  );
};

module.exports = mongoose.model("Payment", paymentSchema);