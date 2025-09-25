const nodemailer = require("nodemailer");

// Create transporter
const createTransporter = () => {
  return nodemailer.createTransport({
    host: process.env.EMAIL_HOST,
    port: process.env.EMAIL_PORT,
    secure: false, // true for 465, false for other ports
    auth: {
      user: process.env.EMAIL_USERNAME,
      pass: process.env.EMAIL_PASSWORD,
    },
    tls: {
      rejectUnauthorized: false,
    },
  });
};

// Email templates
const emailTemplates = {
  emailVerification: {
    ar: {
      subject: "تأكيد البريد الإلكتروني - منصة التعلم",
      html: (data) => `
        <div dir="rtl" style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <div style="background: linear-gradient(135deg, #059669 0%, #10b981 100%); padding: 30px; text-align: center;">
            <h1 style="color: white; margin: 0;">منصة التعلم الإلكتروني</h1>
          </div>
          <div style="padding: 30px; background: #f9fafb;">
            <h2 style="color: #1f2937;">مرحباً ${data.name}</h2>
            <p style="color: #4b5563; line-height: 1.6;">
              شكراً لانضمامك إلى منصة التعلم الإلكتروني. يرجى النقر على الرابط أدناه لتأكيد بريدك الإلكتروني:
            </p>
            <div style="text-align: center; margin: 30px 0;">
              <a href="${data.verificationUrl}" 
                 style="background: #059669; color: white; padding: 15px 30px; text-decoration: none; border-radius: 8px; display: inline-block;">
                تأكيد البريد الإلكتروني
              </a>
            </div>
            <p style="color: #6b7280; font-size: 14px;">
              إذا لم تقم بإنشاء هذا الحساب، يرجى تجاهل هذه الرسالة.
            </p>
          </div>
        </div>
      `,
    },
    en: {
      subject: "Email Verification - LMS Platform",
      html: (data) => `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <div style="background: linear-gradient(135deg, #059669 0%, #10b981 100%); padding: 30px; text-align: center;">
            <h1 style="color: white; margin: 0;">Learning Management System</h1>
          </div>
          <div style="padding: 30px; background: #f9fafb;">
            <h2 style="color: #1f2937;">Hello ${data.name}</h2>
            <p style="color: #4b5563; line-height: 1.6;">
              Thank you for joining our Learning Management System. Please click the link below to verify your email address:
            </p>
            <div style="text-align: center; margin: 30px 0;">
              <a href="${data.verificationUrl}" 
                 style="background: #059669; color: white; padding: 15px 30px; text-decoration: none; border-radius: 8px; display: inline-block;">
                Verify Email Address
              </a>
            </div>
            <p style="color: #6b7280; font-size: 14px;">
              If you didn't create this account, please ignore this email.
            </p>
          </div>
        </div>
      `,
    },
  },

  passwordReset: {
    ar: {
      subject: "إعادة تعيين كلمة المرور - منصة التعلم",
      html: (data) => `
        <div dir="rtl" style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <div style="background: linear-gradient(135deg, #059669 0%, #10b981 100%); padding: 30px; text-align: center;">
            <h1 style="color: white; margin: 0;">منصة التعلم الإلكتروني</h1>
          </div>
          <div style="padding: 30px; background: #f9fafb;">
            <h2 style="color: #1f2937;">مرحباً ${data.name}</h2>
            <p style="color: #4b5563; line-height: 1.6;">
              تلقينا طلباً لإعادة تعيين كلمة المرور الخاصة بك. انقر على الرابط أدناه لإعادة تعيين كلمة المرور:
            </p>
            <div style="text-align: center; margin: 30px 0;">
              <a href="${data.resetUrl}" 
                 style="background: #dc2626; color: white; padding: 15px 30px; text-decoration: none; border-radius: 8px; display: inline-block;">
                إعادة تعيين كلمة المرور
              </a>
            </div>
            <p style="color: #6b7280; font-size: 14px;">
              هذا الرابط صالح لمدة 10 دقائق فقط. إذا لم تطلب إعادة تعيين كلمة المرور، يرجى تجاهل هذه الرسالة.
            </p>
          </div>
        </div>
      `,
    },
    en: {
      subject: "Password Reset - LMS Platform",
      html: (data) => `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <div style="background: linear-gradient(135deg, #059669 0%, #10b981 100%); padding: 30px; text-align: center;">
            <h1 style="color: white; margin: 0;">Learning Management System</h1>
          </div>
          <div style="padding: 30px; background: #f9fafb;">
            <h2 style="color: #1f2937;">Hello ${data.name}</h2>
            <p style="color: #4b5563; line-height: 1.6;">
              We received a request to reset your password. Click the link below to reset your password:
            </p>
            <div style="text-align: center; margin: 30px 0;">
              <a href="${data.resetUrl}" 
                 style="background: #dc2626; color: white; padding: 15px 30px; text-decoration: none; border-radius: 8px; display: inline-block;">
                Reset Password
              </a>
            </div>
            <p style="color: #6b7280; font-size: 14px;">
              This link is valid for 10 minutes only. If you didn't request a password reset, please ignore this email.
            </p>
          </div>
        </div>
      `,
    },
  },

  contactConfirmation: {
    ar: {
      subject: "تم استلام رسالتك - منصة التعلم",
      html: (data) => `
        <div dir="rtl" style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <div style="background: linear-gradient(135deg, #059669 0%, #10b981 100%); padding: 30px; text-align: center;">
            <h1 style="color: white; margin: 0;">منصة التعلم الإلكتروني</h1>
          </div>
          <div style="padding: 30px; background: #f9fafb;">
            <h2 style="color: #1f2937;">مرحباً ${data.name}</h2>
            <p style="color: #4b5563; line-height: 1.6;">
              شكراً لتواصلك معنا. تم استلام رسالتك بخصوص "${data.subject}" وسنقوم بالرد عليك في أقرب وقت ممكن.
            </p>
            <p style="color: #6b7280; font-size: 14px;">
              فريق دعم العملاء<br>
              منصة التعلم الإلكتروني
            </p>
          </div>
        </div>
      `,
    },
    en: {
      subject: "Contact Form Received - LMS Platform",
      html: (data) => `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <div style="background: linear-gradient(135deg, #059669 0%, #10b981 100%); padding: 30px; text-align: center;">
            <h1 style="color: white; margin: 0;">Learning Management System</h1>
          </div>
          <div style="padding: 30px; background: #f9fafb;">
            <h2 style="color: #1f2937;">Hello ${data.name}</h2>
            <p style="color: #4b5563; line-height: 1.6;">
              Thank you for contacting us. We have received your message regarding "${data.subject}" and will respond to you as soon as possible.
            </p>
            <p style="color: #6b7280; font-size: 14px;">
              Customer Support Team<br>
              Learning Management System
            </p>
          </div>
        </div>
      `,
    },
  },

  contactResponse: {
    ar: {
      subject: (data) => `رد: ${data.originalSubject} - منصة التعلم`,
      html: (data) => `
        <div dir="rtl" style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <div style="background: linear-gradient(135deg, #059669 0%, #10b981 100%); padding: 30px; text-align: center;">
            <h1 style="color: white; margin: 0;">منصة التعلم الإلكتروني</h1>
          </div>
          <div style="padding: 30px; background: #f9fafb;">
            <h2 style="color: #1f2937;">مرحباً ${data.name}</h2>
            <p style="color: #4b5563; line-height: 1.6;">
              نشكرك على تواصلك معنا. إليك رد فريق الدعم على استفسارك:
            </p>
            <div style="background: white; padding: 20px; border-radius: 8px; margin: 20px 0; border-right: 4px solid #059669;">
              <h3 style="color: #1f2937; margin-top: 0;">رد فريق الدعم:</h3>
              <p style="color: #4b5563; line-height: 1.6;">${data.response}</p>
              <p style="color: #6b7280; font-size: 14px; margin-bottom: 0;">
                - ${data.adminName}
              </p>
            </div>
            <div style="background: #f3f4f6; padding: 15px; border-radius: 8px; margin: 20px 0;">
              <h4 style="color: #374151; margin-top: 0;">رسالتك الأصلية:</h4>
              <p style="color: #6b7280; font-size: 14px; margin-bottom: 0;">${data.originalMessage}</p>
            </div>
          </div>
        </div>
      `,
    },
    en: {
      subject: (data) => `Re: ${data.originalSubject} - LMS Platform`,
      html: (data) => `
        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
          <div style="background: linear-gradient(135deg, #059669 0%, #10b981 100%); padding: 30px; text-align: center;">
            <h1 style="color: white; margin: 0;">Learning Management System</h1>
          </div>
          <div style="padding: 30px; background: #f9fafb;">
            <h2 style="color: #1f2937;">Hello ${data.name}</h2>
            <p style="color: #4b5563; line-height: 1.6;">
              Thank you for contacting us. Here's the response from our support team:
            </p>
            <div style="background: white; padding: 20px; border-radius: 8px; margin: 20px 0; border-left: 4px solid #059669;">
              <h3 style="color: #1f2937; margin-top: 0;">Support Team Response:</h3>
              <p style="color: #4b5563; line-height: 1.6;">${data.response}</p>
              <p style="color: #6b7280; font-size: 14px; margin-bottom: 0;">
                - ${data.adminName}
              </p>
            </div>
            <div style="background: #f3f4f6; padding: 15px; border-radius: 8px; margin: 20px 0;">
              <h4 style="color: #374151; margin-top: 0;">Your Original Message:</h4>
              <p style="color: #6b7280; font-size: 14px; margin-bottom: 0;">${data.originalMessage}</p>
            </div>
          </div>
        </div>
      `,
    },
  },
};

// Send email function
const sendEmail = async (options) => {
  try {
    const transporter = createTransporter();

    // Get template
    const template = emailTemplates[options.template];
    if (!template) {
      throw new Error(`Email template '${options.template}' not found`);
    }

    const language = options.data?.language || "ar";
    const templateData = template[language];

    if (!templateData) {
      throw new Error(
        `Template '${options.template}' not available in language '${language}'`
      );
    }

    // Prepare email content
    const subject =
      typeof templateData.subject === "function"
        ? templateData.subject(options.data)
        : templateData.subject;

    const html =
      typeof templateData.html === "function"
        ? templateData.html(options.data)
        : templateData.html;

    const mailOptions = {
      from: `${process.env.EMAIL_FROM_NAME || "LMS Platform"} <${
        process.env.EMAIL_FROM
      }>`,
      to: options.email,
      subject: options.subject || subject,
      html: html,
    };

    // Add text version
    mailOptions.text = html.replace(/<[^>]*>/g, "");

    const info = await transporter.sendMail(mailOptions);

    console.log("✅ Email sent successfully:", info.messageId);
    return info;
  } catch (error) {
    console.error("❌ Email sending error:", error);
    throw error;
  }
};

// Send bulk emails
const sendBulkEmails = async (emails) => {
  const results = [];

  for (const emailData of emails) {
    try {
      const result = await sendEmail(emailData);
      results.push({
        success: true,
        messageId: result.messageId,
        email: emailData.email,
      });
    } catch (error) {
      results.push({
        success: false,
        error: error.message,
        email: emailData.email,
      });
    }
  }

  return results;
};

// Verify email configuration
const verifyEmailConfig = async () => {
  try {
    const transporter = createTransporter();
    await transporter.verify();
    console.log("✅ Email configuration verified");
    return true;
  } catch (error) {
    console.error("❌ Email configuration error:", error);
    return false;
  }
};

// Send notification email
const sendNotificationEmail = async (user, notification) => {
  try {
    const language = user.language || "ar";

    const emailData = {
      email: user.email,
      subject:
        language === "ar"
          ? notification.titleAr || notification.title
          : notification.title,
      template: "notification",
      data: {
        name: user.fullName,
        title:
          language === "ar"
            ? notification.titleAr || notification.title
            : notification.title,
        message:
          language === "ar"
            ? notification.messageAr || notification.message
            : notification.message,
        actionUrl: notification.actionUrl,
        language,
      },
    };

    return await sendEmail(emailData);
  } catch (error) {
    console.error("Error sending notification email:", error);
    throw error;
  }
};

module.exports = {
  sendEmail,
  sendBulkEmails,
  verifyEmailConfig,
  sendNotificationEmail,
  emailTemplates,
};
