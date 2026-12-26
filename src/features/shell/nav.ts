import {
  Bell,
  ChartColumn,
  FileText,
  History,
  LayoutDashboard,
  LibraryBig,
  Sparkles,
  Trophy,
  Users,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  short: string;
  icon: LucideIcon;
  /** Only active for the exact path (dashboard links). */
  end?: boolean;
  badge?: 'unread';
}

export const TEACHER_NAV: NavItem[] = [
  { to: '/teacher', label: 'Dashboard', short: 'Home', icon: LayoutDashboard, end: true },
  { to: '/teacher/exams', label: 'Exams', short: 'Exams', icon: FileText },
  { to: '/teacher/ai-studio', label: 'AI Studio', short: 'AI', icon: Sparkles },
  { to: '/teacher/bank', label: 'Question bank', short: 'Bank', icon: LibraryBig },
  { to: '/teacher/students', label: 'Students', short: 'Students', icon: Users },
  { to: '/teacher/analytics', label: 'Analytics', short: 'Stats', icon: ChartColumn },
];

export const STUDENT_NAV: NavItem[] = [
  { to: '/student', label: 'Home', short: 'Home', icon: LayoutDashboard, end: true },
  { to: '/student/history', label: 'History', short: 'History', icon: History },
  { to: '/student/leaderboard', label: 'Leaderboard', short: 'Ranks', icon: Trophy },
  { to: '/notifications', label: 'Notifications', short: 'Alerts', icon: Bell, badge: 'unread' },
];

/** Where each role lands after signing in. */
export function homeFor(role: 'teacher' | 'student' | null | undefined): string {
  return role === 'teacher' ? '/teacher' : '/student';
}
