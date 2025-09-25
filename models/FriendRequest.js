const mongoose = require("mongoose");

const friendRequestSchema = new mongoose.Schema(
  {
    from: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Sender is required"],
    },
    to: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: [true, "Recipient is required"],
    },
    status: {
      type: String,
      enum: ["pending", "accepted", "rejected"],
      default: "pending",
    },
    message: {
      type: String,
      maxlength: [200, "Message cannot exceed 200 characters"],
    },
    respondedAt: Date,
    expiresAt: {
      type: Date,
      default: function () {
        return new Date(Date.now() + 30 * 24 * 60 * 60 * 1000); // 30 days
      },
    },
  },
  {
    timestamps: true,
  }
);

// Indexes
friendRequestSchema.index({ from: 1 });
friendRequestSchema.index({ to: 1 });
friendRequestSchema.index({ status: 1 });
friendRequestSchema.index({ createdAt: -1 });
friendRequestSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

// Compound index to prevent duplicate requests
friendRequestSchema.index({ from: 1, to: 1 }, { unique: true });

// Pre-save validation
friendRequestSchema.pre("save", function (next) {
  if (this.from.toString() === this.to.toString()) {
    return next(new Error("Cannot send friend request to yourself"));
  }
  next();
});

// Post-save middleware to update user's friends list when accepted
friendRequestSchema.post("save", async function () {
  if (this.status === "accepted" && this.isModified("status")) {
    try {
      const User = mongoose.model("User");

      // Add each user to the other's friends list
      await User.findByIdAndUpdate(this.from, {
        $addToSet: { friends: this.to },
      });

      await User.findByIdAndUpdate(this.to, {
        $addToSet: { friends: this.from },
      });

      this.respondedAt = new Date();
    } catch (error) {
      console.error("Error updating friends list:", error);
    }
  }
});

// Static method to check if friendship exists
friendRequestSchema.statics.checkFriendship = async function (
  userId1,
  userId2
) {
  const request = await this.findOne({
    $or: [
      { from: userId1, to: userId2, status: "accepted" },
      { from: userId2, to: userId1, status: "accepted" },
    ],
  });

  return !!request;
};

// Static method to check if request exists
friendRequestSchema.statics.checkExistingRequest = async function (
  fromId,
  toId
) {
  const request = await this.findOne({
    $or: [
      { from: fromId, to: toId, status: "pending" },
      { from: toId, to: fromId, status: "pending" },
    ],
  });

  return request;
};

module.exports = mongoose.model("FriendRequest", friendRequestSchema);
