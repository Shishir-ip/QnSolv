import { useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeft,
  FileText,
  HardDrive,
  History,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu as MenuIcon,
  Moon,
  ShieldCheck,
  Sun,
  Users,
  X,
  type LucideIcon,
} from 'lucide-react';
import { Logo } from '@/components/brand/Logo';
import { Avatar } from '@/components/ui/Avatar';
import { IconButton } from '@/components/ui/Button';
import { useAuth } from '@/stores/authStore';
import { useTheme } from '@/stores/themeStore';
import { cn } from '@/lib/cn';
import { useDocumentTitle, useLockBodyScroll, useMediaQuery } from '@/lib/hooks';
import { homeFor } from '@/features/shell/nav';
import { hapticTap } from '@/lib/haptics';

interface AdminNavItem {
  to: string;
  label: string;
  short: string;
  icon: LucideIcon;
  end?: boolean;
}

const ADMIN_NAV: AdminNavItem[] = [
  { to: '/admin', label: 'Overview', short: 'Overview', icon: LayoutDashboard, end: true },
  { to: '/admin/users', label: 'Users', short: 'Users', icon: Users },
  { to: '/admin/exams', label: 'Exams', short: 'Exams', icon: FileText },
  { to: '/admin/announcements', label: 'Announcements', short: 'Announce', icon: Megaphone },
  { to: '/admin/storage', label: 'Storage', short: 'Storage', icon: HardDrive },
  { to: '/admin/activity', label: 'Activity log', short: 'Activity', icon: History },
];

function isActive(item: AdminNavItem, pathname: string): boolean {
  if (item.end) return pathname === item.to || pathname === `${item.to}/`;
  return pathname === item.to || pathname.startsWith(`${item.to}/`);
}

function ThemeToggle({ className }: { className?: string }) {
  const isDark = useTheme((s) => s.isDark);
  const toggle = useTheme((s) => s.toggle);
  return (
    <IconButton
      aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
      onClick={toggle}
      className={cn('text-muted hover:text-foreground', className)}
    >
      {isDark ? <Sun /> : <Moon />}
    </IconButton>
  );
}

/** The admin console has its own chrome — never the teacher/student navigation. */
export function AdminShell() {
  const { record, signOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  useLockBodyScroll(menuOpen && !isDesktop);

  useDocumentTitle();

  useEffect(() => {
    setMenuOpen(false);
    window.scrollTo({ top: 0 });
  }, [location.pathname]);

  const onSignOut = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  const backToApp = () => navigate(homeFor(record?.role));

  const navLinks = (onGo?: () => void) =>
    ADMIN_NAV.map((item) => {
      const active = isActive(item, location.pathname);
      return (
        <NavLink
          key={item.to}
          to={item.to}
          onClick={() => {
            void hapticTap();
            onGo?.();
          }}
          className={cn(
            'relative flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors duration-150',
            active ? 'text-ink-foreground' : 'text-muted hover:bg-surface-2 hover:text-foreground',
          )}
        >
          {active && (
            <motion.span
              layoutId="admin-sidebar-nav"
              className="absolute inset-0 rounded-lg bg-ink"
              transition={{ type: 'spring', stiffness: 500, damping: 40 }}
            />
          )}
          <span className="relative [&_svg]:size-[18px]">
            <item.icon aria-hidden strokeWidth={1.9} />
          </span>
          <span className="relative">{item.label}</span>
        </NavLink>
      );
    });

  return (
    <div className="min-h-dvh bg-background">
      {/* ───── Desktop sidebar ───── */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-58 flex-col border-r border-line bg-surface lg:flex">
        <div className="flex h-16 items-center gap-2 px-5">
          <Logo />
          <span className="inline-flex items-center gap-1 rounded-full bg-ink px-2 py-0.5 text-[10px] font-bold tracking-wide text-ink-foreground uppercase">
            <ShieldCheck className="size-3" aria-hidden /> Admin
          </span>
        </div>
        <div className="px-3">
          <button
            type="button"
            onClick={backToApp}
            className="flex h-10 w-full items-center justify-center gap-2 rounded-lg border border-line bg-surface-2 text-sm font-semibold text-foreground transition-colors hover:bg-surface-3 active:scale-[0.98]"
          >
            <ArrowLeft className="size-4" aria-hidden /> Back to the app
          </button>
        </div>
        <nav aria-label="Admin" className="mt-4 flex-1 space-y-0.5 overflow-y-auto px-3">
          {navLinks()}
        </nav>
        <div className="border-t border-line p-3">
          <div className="flex items-center gap-1">
            <ThemeToggle className="h-9 w-9" />
            <button
              type="button"
              onClick={() => navigate('/profile')}
              className="ml-auto flex min-w-0 items-center gap-2 rounded-lg px-2 py-1.5 transition-colors hover:bg-surface-2"
              aria-label="Your profile"
            >
              <Avatar name={record?.name} src={record?.photoURL} size="xs" />
              <span className="max-w-24 truncate text-xs font-medium text-foreground">{record?.name}</span>
            </button>
            <IconButton aria-label="Sign out" onClick={() => void onSignOut()} className="h-9 w-9 text-muted hover:text-danger">
              <LogOut className="size-[18px]" />
            </IconButton>
          </div>
        </div>
      </aside>

      {/* ───── Phone / tablet top bar ───── */}
      <header className="sticky top-0 z-40 flex min-h-14 items-center gap-2 border-b border-line bg-background/85 px-3 backdrop-blur-md lg:hidden safe-top">
        <IconButton aria-label="Open admin menu" onClick={() => setMenuOpen(true)} className="text-foreground">
          <MenuIcon />
        </IconButton>
        <button type="button" onClick={() => navigate('/admin')} aria-label="Admin overview" className="flex items-center gap-2">
          <Logo size="sm" className="[&_span]:hidden sm:[&_span]:inline" />
          <span className="inline-flex items-center gap-1 rounded-full bg-ink px-2 py-0.5 text-[10px] font-bold tracking-wide text-ink-foreground uppercase">
            <ShieldCheck className="size-3" aria-hidden /> Admin
          </span>
        </button>
        <div className="ml-auto flex items-center gap-1">
          <ThemeToggle />
          <IconButton aria-label="Back to the app" onClick={backToApp} className="text-muted hover:text-foreground">
            <ArrowLeft />
          </IconButton>
        </div>
      </header>

      <div className="lg:pl-58">
        <main className="mx-auto w-full max-w-6xl px-4 pt-5 pb-24 lg:px-10 lg:pt-8 lg:pb-12">
          <div key={location.pathname.split('/').slice(0, 3).join('/')} className="flex flex-col gap-6 animate-fade-in">
            <Outlet />
          </div>
        </main>
      </div>

      {/* ───── Phone bottom navigation ───── */}
      <nav
        aria-label="Admin"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-background/92 backdrop-blur-md lg:hidden safe-bottom"
      >
        <div className="mx-auto grid h-16 max-w-lg grid-cols-6">
          {ADMIN_NAV.map((item) => {
            const active = isActive(item, location.pathname);
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => void hapticTap()}
                className="relative flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors"
              >
                <span className={cn('transition-colors [&_svg]:size-5', active ? 'text-foreground' : 'text-muted')}>
                  <item.icon aria-hidden strokeWidth={1.9} />
                </span>
                <span className={cn('transition-colors', active ? 'text-foreground' : 'text-muted')}>{item.short}</span>
                {active && <motion.span layoutId="admin-bottom-nav" className="absolute top-0 h-0.5 w-8 rounded-full bg-foreground" />}
              </NavLink>
            );
          })}
        </div>
      </nav>

      {/* ───── Phone menu sheet ───── */}
      <AnimatePresence>
        {menuOpen && !isDesktop && (
          <div className="fixed inset-0 z-[65] lg:hidden">
            <motion.button
              type="button"
              aria-label="Close menu"
              tabIndex={-1}
              onClick={() => setMenuOpen(false)}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="absolute inset-0 bg-[var(--scrim)] backdrop-blur-[2px]"
            />
            <motion.nav
              aria-label="Admin menu"
              initial={{ x: '-100%' }}
              animate={{ x: 0 }}
              exit={{ x: '-100%' }}
              transition={{ type: 'spring', stiffness: 420, damping: 38 }}
              className="absolute inset-y-0 left-0 flex w-[84vw] max-w-80 flex-col bg-surface shadow-float safe-top safe-bottom"
            >
              <div className="flex items-center justify-between px-4 py-3">
                <div className="flex items-center gap-2">
                  <Logo size="sm" />
                  <span className="rounded-full bg-ink px-2 py-0.5 text-[10px] font-bold tracking-wide text-ink-foreground uppercase">Admin</span>
                </div>
                <IconButton aria-label="Close menu" onClick={() => setMenuOpen(false)} className="text-muted">
                  <X />
                </IconButton>
              </div>
              <div className="min-h-0 flex-1 space-y-0.5 overflow-y-auto px-3 py-2">{navLinks(() => setMenuOpen(false))}</div>
              <div className="space-y-2 border-t border-line p-4">
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    backToApp();
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-lg border border-line py-2.5 text-sm font-semibold text-foreground"
                >
                  <ArrowLeft className="size-4" aria-hidden /> Back to the app
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    void onSignOut();
                  }}
                  className="flex w-full items-center justify-center gap-2 rounded-lg bg-danger-soft py-2.5 text-sm font-semibold text-danger active:scale-[0.99]"
                >
                  <LogOut className="size-4" aria-hidden /> Sign out
                </button>
              </div>
            </motion.nav>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default AdminShell;
