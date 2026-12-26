import { Suspense, lazy, type ReactNode } from 'react';
import { Navigate, Outlet, Route, Routes, useLocation } from 'react-router-dom';
import type { Role } from '@shared/types';
import { useAuth } from '@/stores/authStore';
import { useSession } from '@/features/shell/session';
import { AppShell } from '@/features/shell/AppShell';
import { homeFor } from '@/features/shell/nav';
import { PageLoader } from '@/components/ui/Navigation';

const AuthPage = lazy(() => import('@/features/auth/AuthPage').then((m) => ({ default: m.AuthPage })));
const ForgotPage = lazy(() => import('@/features/auth/RecoveryPages').then((m) => ({ default: m.ForgotPage })));
const ResetPage = lazy(() => import('@/features/auth/RecoveryPages').then((m) => ({ default: m.ResetPage })));
const OnboardingPage = lazy(() => import('@/features/auth/OnboardingPage').then((m) => ({ default: m.OnboardingPage })));
const LandingPage = lazy(() => import('@/features/landing/LandingPage').then((m) => ({ default: m.LandingPage })));
const DownloadPage = lazy(() => import('@/features/common/DownloadPage').then((m) => ({ default: m.DownloadPage })));
const PrivacyPage = lazy(() => import('@/features/common/PrivacyPage').then((m) => ({ default: m.PrivacyPage })));
const NotFoundPage = lazy(() => import('@/features/common/NotFoundPage').then((m) => ({ default: m.NotFoundPage })));
const JoinExamPage = lazy(() => import('@/features/join/JoinExamPage').then((m) => ({ default: m.JoinExamPage })));

const TeacherHomePage = lazy(() => import('@/features/teacher/TeacherHomePage').then((m) => ({ default: m.TeacherHomePage })));
const ExamListPage = lazy(() => import('@/features/teacher/exams/ExamListPage').then((m) => ({ default: m.ExamListPage })));
const ExamBuilderPage = lazy(() => import('@/features/teacher/exams/ExamBuilderPage').then((m) => ({ default: m.ExamBuilderPage })));
const ShareExamPage = lazy(() => import('@/features/teacher/exams/ShareExamPage').then((m) => ({ default: m.ShareExamPage })));
const ExamResultsPage = lazy(() => import('@/features/teacher/results/ExamResultsPage').then((m) => ({ default: m.ExamResultsPage })));
const ReviewSubmissionPage = lazy(() => import('@/features/teacher/results/ReviewSubmissionPage').then((m) => ({ default: m.ReviewSubmissionPage })));
const ExamLeaderboardPage = lazy(() => import('@/features/teacher/results/ExamLeaderboardPage').then((m) => ({ default: m.ExamLeaderboardPage })));
const QuestionBankPage = lazy(() => import('@/features/teacher/bank/QuestionBankPage').then((m) => ({ default: m.QuestionBankPage })));
const AiStudioPage = lazy(() => import('@/features/teacher/ai/AiStudioPage').then((m) => ({ default: m.AiStudioPage })));
const StudentsPage = lazy(() => import('@/features/teacher/students/StudentsPage').then((m) => ({ default: m.StudentsPage })));
const AnalyticsPage = lazy(() => import('@/features/teacher/analytics/AnalyticsPage').then((m) => ({ default: m.AnalyticsPage })));

const StudentHomePage = lazy(() => import('@/features/student/StudentHomePage').then((m) => ({ default: m.StudentHomePage })));
const ExamEntryPage = lazy(() => import('@/features/student/ExamEntryPage').then((m) => ({ default: m.ExamEntryPage })));
const ExamRunnerPage = lazy(() => import('@/features/student/ExamRunnerPage').then((m) => ({ default: m.ExamRunnerPage })));
const ResultPage = lazy(() => import('@/features/student/ResultPage').then((m) => ({ default: m.ResultPage })));
const HistoryPage = lazy(() => import('@/features/student/HistoryPage').then((m) => ({ default: m.HistoryPage })));
const LeaderboardPage = lazy(() => import('@/features/student/LeaderboardPage').then((m) => ({ default: m.LeaderboardPage })));
const GuestLeaderboardPage = lazy(() => import('@/features/student/GuestLeaderboardPage').then((m) => ({ default: m.GuestLeaderboardPage })));

const NotificationsPage = lazy(() => import('@/features/common/NotificationsPage').then((m) => ({ default: m.NotificationsPage })));
const ProfilePage = lazy(() => import('@/features/common/ProfilePage').then((m) => ({ default: m.ProfilePage })));
const SettingsPage = lazy(() => import('@/features/common/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const AboutPage = lazy(() => import('@/features/common/AboutPage').then((m) => ({ default: m.AboutPage })));

const AdminShell = lazy(() => import('@/features/admin/AdminShell').then((m) => ({ default: m.AdminShell })));
const AdminPage = lazy(() => import('@/features/admin/AdminPage').then((m) => ({ default: m.AdminPage })));
const AdminUsersPage = lazy(() => import('@/features/admin/AdminUsersPage').then((m) => ({ default: m.AdminUsersPage })));
const AdminUserDetailPage = lazy(() => import('@/features/admin/AdminUserDetailPage').then((m) => ({ default: m.AdminUserDetailPage })));
const AdminExamsPage = lazy(() => import('@/features/admin/AdminExamsPage').then((m) => ({ default: m.AdminExamsPage })));
const AdminBroadcastPage = lazy(() => import('@/features/admin/AdminBroadcastPage').then((m) => ({ default: m.AdminBroadcastPage })));
const AdminStoragePage = lazy(() => import('@/features/admin/AdminStoragePage').then((m) => ({ default: m.AdminStoragePage })));
const AdminLogPage = lazy(() => import('@/features/admin/AdminLogPage').then((m) => ({ default: m.AdminLogPage })));

function WithLoader({ children }: { children: ReactNode }) {
  return <Suspense fallback={<PageLoader />}>{children}</Suspense>;
}

/** Waits for the auth state, then requires a completed profile. */
function RequireUser() {
  const status = useAuth((s) => s.status);
  const location = useLocation();
  if (status === 'loading') return <PageLoader />;
  if (status === 'error') return <Navigate to="/login" replace />;
  if (status === 'signedOut') {
    const next = `${location.pathname}${location.search}`;
    return <Navigate to={`/login${next && next !== '/' ? `?next=${encodeURIComponent(next)}` : ''}`} replace />;
  }
  if (status === 'needsOnboarding') return <Navigate to="/onboarding" replace state={{ next: `${location.pathname}${location.search}` }} />;
  return <Outlet />;
}

/** Restricts a branch of the tree to one role. */
function RequireRole({ role }: { role: Role }) {
  const record = useAuth((s) => s.record);
  const location = useLocation();
  if (!record) return <PageLoader />;
  if (record.role !== role) return <Navigate to={homeFor(record.role)} replace state={{ from: location }} />;
  return <Outlet />;
}

/** Guest exam pages: anonymous takers only. Signed-in users go to the student version. */
function RequireGuest() {
  const status = useAuth((s) => s.status);
  const location = useLocation();
  if (status === 'loading') return <PageLoader />;
  if (status === 'guest') return <Outlet />;
  if (status === 'ready') {
    return <Navigate to={location.pathname.replace('/guest/exams/', '/student/exams/')} replace />;
  }
  const examId = location.pathname.split('/')[3] ?? '';
  return <Navigate to={examId ? `/e/${examId}` : '/'} replace />;
}

function RequireAdmin() {
  const { me, isAdmin } = useSession();
  if (!me) return <PageLoader />;
  if (!isAdmin) return <Navigate to="/about" replace />;
  return <Outlet />;
}

function HomeRedirect() {
  const record = useAuth((s) => s.record);
  return <Navigate to={homeFor(record?.role)} replace />;
}

export function AppRoutes() {
  return (
    <WithLoader>
      <Routes>
        {/* ───── public ───── */}
        <Route path="/" element={<LandingPage />} />
        <Route path="/login" element={<AuthPage mode="login" />} />
        <Route path="/signup" element={<AuthPage mode="signup" />} />
        <Route path="/forgot" element={<ForgotPage />} />
        <Route path="/reset" element={<ResetPage />} />
        <Route path="/onboarding" element={<OnboardingPage />} />
        <Route path="/download" element={<DownloadPage />} />
        <Route path="/privacy" element={<PrivacyPage />} />

        {/* ───── share links (public: guests join without an account) ───── */}
        <Route path="/e/:examId" element={<JoinExamPage />} />

        {/* ───── guest exam taking (anonymous, no app shell) ───── */}
        <Route element={<RequireGuest />}>
          <Route path="/guest/exams/:examId" element={<ExamEntryPage />} />
          <Route path="/guest/exams/:examId/take/:submissionId" element={<ExamRunnerPage />} />
          <Route path="/guest/exams/:examId/result/:submissionId" element={<ResultPage />} />
          <Route path="/guest/exams/:examId/leaderboard" element={<GuestLeaderboardPage />} />
        </Route>

        {/* ───── timed exam (no navigation chrome) ───── */}
        <Route element={<RequireUser />}>
          <Route element={<RequireRole role="student" />}>
            <Route path="/student/exams/:examId/take/:submissionId" element={<ExamRunnerPage />} />
          </Route>
        </Route>

        {/* ───── signed-in app ───── */}
        <Route element={<RequireUser />}>
          <Route element={<AppShell />}>
            <Route path="/home" element={<HomeRedirect />} />

            <Route element={<RequireRole role="teacher" />}>
              <Route path="/teacher" element={<TeacherHomePage />} />
              <Route path="/teacher/exams" element={<ExamListPage />} />
              <Route path="/teacher/exams/new" element={<ExamBuilderPage />} />
              <Route path="/teacher/exams/:examId/edit" element={<ExamBuilderPage />} />
              <Route path="/teacher/exams/:examId/share" element={<ShareExamPage />} />
              <Route path="/teacher/exams/:examId/results" element={<ExamResultsPage />} />
              <Route path="/teacher/exams/:examId/results/:submissionId" element={<ReviewSubmissionPage />} />
              <Route path="/teacher/exams/:examId/leaderboard" element={<ExamLeaderboardPage />} />
              <Route path="/teacher/ai-studio" element={<AiStudioPage />} />
              <Route path="/teacher/bank" element={<QuestionBankPage />} />
              <Route path="/teacher/students" element={<StudentsPage />} />
              <Route path="/teacher/analytics" element={<AnalyticsPage />} />
            </Route>

            <Route element={<RequireRole role="student" />}>
              <Route path="/student" element={<StudentHomePage />} />
              <Route path="/student/exams/:examId" element={<ExamEntryPage />} />
              <Route path="/student/exams/:examId/result/:submissionId" element={<ResultPage />} />
              <Route path="/student/history" element={<HistoryPage />} />
              <Route path="/student/leaderboard" element={<LeaderboardPage />} />
            </Route>

            <Route path="/notifications" element={<NotificationsPage />} />
            <Route path="/profile" element={<ProfilePage />} />
            <Route path="/settings" element={<SettingsPage />} />
            <Route path="/about" element={<AboutPage />} />

            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Route>

        {/* ───── admin console (its own chrome, never the teacher/student nav) ───── */}
        <Route element={<RequireUser />}>
          <Route element={<RequireAdmin />}>
            <Route element={<AdminShell />}>
              <Route path="/admin" element={<AdminPage />} />
              <Route path="/admin/users" element={<AdminUsersPage />} />
              <Route path="/admin/users/:uid" element={<AdminUserDetailPage />} />
              <Route path="/admin/exams" element={<AdminExamsPage />} />
              <Route path="/admin/announcements" element={<AdminBroadcastPage />} />
              <Route path="/admin/storage" element={<AdminStoragePage />} />
              <Route path="/admin/activity" element={<AdminLogPage />} />
              <Route path="*" element={<NotFoundPage />} />
            </Route>
          </Route>
        </Route>
      </Routes>
    </WithLoader>
  );
}
