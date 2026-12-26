/** Every route the teacher screens link to. Kept in one place so paths never drift from the router. */
export const links = {
  home: '/teacher',
  exams: '/teacher/exams',
  newExam: '/teacher/exams/new',
  aiStudio: '/teacher/ai-studio',
  bank: '/teacher/bank',
  students: '/teacher/students',
  analytics: '/teacher/analytics',
  profile: '/profile',
  editExam: (examId: string) => `/teacher/exams/${examId}/edit`,
  shareExam: (examId: string) => `/teacher/exams/${examId}/share`,
  results: (examId: string) => `/teacher/exams/${examId}/results`,
  review: (examId: string, submissionId: string) => `/teacher/exams/${examId}/results/${submissionId}`,
  leaderboard: (examId: string) => `/teacher/exams/${examId}/leaderboard`,
} as const;
