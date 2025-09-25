const express = require("express");
const crypto = require("crypto");
const Payment = require("../models/Payment");
const User = require("../models/User");
const Project = require("../models/Project");
const { authenticateToken, optionalAuth } = require("../middleware/auth");
const { asyncHandler } = require("../middleware/errorHandler");
const { verifyTapWebhook, getTapPayment } = require("../utils/tapPayments");

const router = express.Router();

// @desc    Get payment status
// @route   GET /api/payments/status/:paymentId
// @access  Private
router.get(
  "/status/:paymentId",
  authenticateToken,
  asyncHandler(async (req, res) => {
    const { paymentId } = req.params;

    console.log("Getting payment status for:", paymentId);

    // Try to find payment by transaction ID first, then by MongoDB ID
    let payment;

    try {
      // First try to find by transactionId
      payment = await Payment.findOne({
        transactionId: paymentId,
        user: req.user.id,
      })
        .populate("project", "title")
        .populate("course", "title");

      // If not found by transactionId, try by MongoDB _id (if it's a valid ObjectId)
      if (!payment && paymentId.match(/^[0-9a-fA-F]{24}$/)) {
        payment = await Payment.findOne({
          _id: paymentId,
          user: req.user.id,
        })
          .populate("project", "title")
          .populate("course", "title");
      }
    } catch (error) {
      console.error("Error querying payment:", error);
    }

    if (!payment) {
      console.log("Payment not found in database:", paymentId);
      return res.status(404).json({
        success: false,
        message: "Payment not found",
        messageAr: "المعاملة غير موجودة",
        debug: {
          searchedId: paymentId,
          userId: req.user.id,
          timestamp: new Date().toISOString(),
        },
      });
    }

    console.log(
      "Found payment:",
      payment.transactionId,
      "Status:",
      payment.status
    );

    // If payment is still pending or redirected, check with Tap
    if (
      ["pending", "redirected"].includes(payment.status) &&
      payment.tapPaymentId
    ) {
      try {
        console.log("Checking Tap payment status for:", payment.tapPaymentId);
        const tapPayment = await getTapPayment(payment.tapPaymentId);

        console.log("Tap payment status:", tapPayment.status);

        // Update payment status based on Tap response
        if (tapPayment.status === "CAPTURED") {
          payment.status = "completed";
          payment.completedAt = new Date();
          payment.gatewayResponse = tapPayment;

          // Process the successful payment
          await processSuccessfulPayment(payment);
          await payment.save();

          console.log("Payment marked as completed");
        } else if (tapPayment.status === "FAILED") {
          payment.status = "failed";
          payment.failedAt = new Date();
          payment.failureReason =
            tapPayment.response?.message || "Payment failed";
          await payment.save();

          console.log("Payment marked as failed");
        }
      } catch (error) {
        console.error("Error checking Tap payment status:", error);
        // Don't update status if we can't reach Tap
      }
    }

    res.status(200).json({
      success: true,
      data: payment,
    });
  })
);

// @desc    Tap Payments webhook
// @route   POST /api/payments/webhook/tap
// @access  Public (but verified)
router.post(
  "/webhook/tap",
  express.raw({ type: "application/json" }),
  asyncHandler(async (req, res) => {
    console.log("📨 Received Tap webhook");

    try {
      // Verify webhook signature
      const signature = req.headers["x-tap-signature"];
      if (
        process.env.TAP_WEBHOOK_SECRET &&
        !verifyTapWebhook(req.body, signature)
      ) {
        console.error("❌ Invalid webhook signature");
        return res.status(400).json({ error: "Invalid signature" });
      }

      const webhookData = JSON.parse(req.body);
      console.log("✅ Webhook verified, data:", webhookData);

      // Find payment by Tap payment ID
      const payment = await Payment.findOne({
        tapPaymentId: webhookData.id,
      });

      if (!payment) {
        console.error("❌ Payment not found for Tap ID:", webhookData.id);

        // Try to find by reference (transaction ID)
        const paymentByRef = await Payment.findOne({
          transactionId: webhookData.reference?.transaction,
        });

        if (!paymentByRef) {
          console.error(
            "❌ Payment not found by reference either:",
            webhookData.reference?.transaction
          );
          return res.status(404).json({ error: "Payment not found" });
        }

        // Update the payment with Tap ID
        paymentByRef.tapPaymentId = webhookData.id;
        await paymentByRef.save();

        console.log("✅ Found payment by reference and updated Tap ID");
        return res.status(404).json({ error: "Payment not found" });
      }

      console.log("💳 Processing webhook for payment:", payment.transactionId);

      // Update payment with webhook data
      payment.webhookReceived = true;
      payment.webhookData = webhookData;
      payment.gatewayResponse = webhookData;

      // Update payment status based on webhook
      switch (webhookData.status) {
        case "CAPTURED":
          if (payment.status !== "completed") {
            payment.status = "completed";
            payment.completedAt = new Date();

            // Process the successful payment
            await processSuccessfulPayment(payment);
            console.log("✅ Payment completed via webhook");
          }
          break;

        case "FAILED":
          payment.status = "failed";
          payment.failedAt = new Date();
          payment.failureReason =
            webhookData.response?.message || "Payment failed";
          console.log("❌ Payment failed via webhook");
          break;

        case "CANCELLED":
          payment.status = "cancelled";
          console.log("🚫 Payment cancelled via webhook");
          break;
      }

      await payment.save();

      res.status(200).json({ received: true });
    } catch (error) {
      console.error("❌ Webhook processing error:", error);
      res.status(500).json({ error: "Webhook processing failed" });
    }
  })
);

// Helper function to process successful payments
const processSuccessfulPayment = async (payment) => {
  console.log("🎯 Processing successful payment:", payment.type);

  try {
    switch (payment.type) {
      case "course_session":
        if (payment.course && payment.session) {
          // Add student to session enrollment
          const Course = require("../models/Course");
          const course = await Course.findById(payment.course);
          if (course) {
            const session = course.sessions.id(payment.session);
            if (session) {
              try {
                await session.addStudent(payment.user, payment._id);
              } catch (enrollmentError) {
                console.error(
                  "Error enrolling student in session:",
                  enrollmentError
                );
                // Don't throw error if student is already enrolled
                if (!enrollmentError.message.includes("already enrolled")) {
                  throw enrollmentError;
                }
              }

              // Update course statistics
              course.totalEnrollments += 1;
              course.totalRevenue += payment.amount;
              await course.save();

              console.log("✅ Student enrolled in course session");
            } else {
              console.error("Session not found:", payment.session);
            }
          } else {
            console.error("Course not found:", payment.course);
          }
        }
        break;

      case "one_to_one_points":
      case "group_points":
        // Add points to user account
        const pointField =
          payment.type === "one_to_one_points"
            ? "oneToOneCallPoints"
            : "groupCallPoints";
        await User.findByIdAndUpdate(payment.user, {
          $inc: { [pointField]: payment.pointsPurchased },
        });

        console.log(
          `✅ ${payment.pointsPurchased} ${payment.type} added to user`
        );
        break;

      default:
        console.log("⚠️ Unknown payment type:", payment.type);
        break;
    }
  } catch (error) {
    console.error("❌ Error processing successful payment:", error);
    throw error;
  }
};

// @desc    Process refund (Admin only)
// @route   POST /api/payments/refund/:paymentId
// @access  Private (Admin)
router.post(
  "/refund/:paymentId",
  authenticateToken,
  asyncHandler(async (req, res) => {
    // Check if user is admin
    if (req.user.role !== "admin") {
      return res.status(403).json({
        success: false,
        message: "Access denied. Admin role required.",
        messageAr: "الوصول مرفوض. يتطلب دور المدير.",
      });
    }

    const { refundAmount, reason } = req.body;

    const payment = await Payment.findById(req.params.paymentId);

    if (!payment) {
      return res.status(404).json({
        success: false,
        message: "Payment not found",
        messageAr: "المعاملة غير موجودة",
      });
    }

    if (payment.status !== "completed") {
      return res.status(400).json({
        success: false,
        message: "Can only refund completed payments",
        messageAr: "يمكن استرداد المدفوعات المكتملة فقط",
      });
    }

    // Process refund
    await payment.processRefund(refundAmount, reason, req.user.id);

    res.status(200).json({
      success: true,
      message: "Refund processed successfully",
      messageAr: "تم معالجة الاسترداد بنجاح",
      data: payment,
    });
  })
);

module.exports = router;
