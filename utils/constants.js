// Payment types
export const PAYMENT_TYPES = {
  PROJECT_PURCHASE: 'project_purchase',
  COURSE_SESSION: 'course_session',
  ONE_TO_ONE_POINTS: 'one_to_one_points',
  GROUP_POINTS: 'group_points',
  TEACHER_PAYOUT: 'teacher_payout',
}

export const PAYMENT_TYPE_LABELS = {
  ar: {
    [PAYMENT_TYPES.PROJECT_PURCHASE]: 'شراء مشروع',
    [PAYMENT_TYPES.COURSE_SESSION]: 'تسجيل في جلسة',
    [PAYMENT_TYPES.ONE_TO_ONE_POINTS]: 'نقاط المكالمات الفردية',
    [PAYMENT_TYPES.GROUP_POINTS]: 'نقاط المكالمات الجماعية',
    [PAYMENT_TYPES.TEACHER_PAYOUT]: 'دفع للمعلم',
  },
  en: {
    [PAYMENT_TYPES.PROJECT_PURCHASE]: 'Project Purchase',
    [PAYMENT_TYPES.COURSE_SESSION]: 'Course Session Enrollment',
    [PAYMENT_TYPES.ONE_TO_ONE_POINTS]: 'One-to-One Points',
    [PAYMENT_TYPES.GROUP_POINTS]: 'Group Points',
    [PAYMENT_TYPES.TEACHER_PAYOUT]: 'Teacher Payout',
  }
}