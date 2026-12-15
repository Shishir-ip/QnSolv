import { Suspense, lazy, useEffect, useState } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  Bell,
  CircleUser,
  CodeXml,
  Ellipsis,
  LogOut,
  Menu as MenuIcon,
  Moon,
  Palette,
  Plus,
  Settings,
  ShieldCheck,
  Sun,
  X,
} from 'lucide-react';
import { Logo } from '@/components/brand/Logo';
import { GithubIcon } from '@/components/brand/BrandIcons';
import { Avatar } from '@/components/ui/Avatar';
import { IconButton } from '@/components/ui/Button';
import { useAuth } from '@/stores/authStore';
import { useTheme } from '@/stores/themeStore';
import { useUnreadCount } from '@/data/notifications';
import { cn } from '@/lib/cn';
import { useDocumentTitle, useLockBodyScroll, useMediaQuery } from '@/lib/hooks';
import { useIsTeacher, useSession } from './session';
import { STUDENT_NAV, TEACHER_NAV, type NavItem } from './nav';
import { APP_VERSION, GITHUB_URL } from '@/platform';
import { hapticTap } from '@/lib/haptics';

const UpdateBadge = lazy(() => import('@/features/common/UpdateBadge'));

function isActive(item: NavItem, pathname: string): boolean {
  if (item.end) return pathname === item.to || pathname === `${item.to}/`;
  return pathname === item.to || pathname.startsWith(`${item.to}/`);
}

function BadgedIcon({ item }: { item: NavItem }) {
  const unread = useUnreadCount();
  return (
    <span className="relative grid place-items-center">
      <item.icon aria-hidden strokeWidth={1.9} />
      {item.badge === 'unread' && unread > 0 && (
        <span
          aria-label={`${unread} unread`}
          className="absolute -top-1.5 -right-2 grid h-4 min-w-4 place-items-center rounded-full bg-ink px-1 text-[10px] leading-none font-semibold text-ink-foreground tabular"
        >
          {unread > 99 ? '99+' : unread}
        </span>
      )}
    </span>
  );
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

function MobileNavSheet({ open, onClose, onSignOut }: { open: boolean; onClose: () => void; onSignOut: () => void }) {
  const isTeacher = useIsTeacher();
  const record = useAuth((s) => s.record);
  const navigate = useNavigate();
  useLockBodyScroll(open);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const go = (to: string) => {
    onClose();
    navigate(to);
  };

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[65] lg:hidden">
          <motion.button
            type="button"
            aria-label="Close menu"
            tabIndex={-1}
            onClick={onClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-[var(--scrim)] backdrop-blur-[2px]"
          />
          <motion.nav
            aria-label="Menu"
            initial={{ x: '-100%' }}
            animate={{ x: 0 }}
            exit={{ x: '-100%' }}
            transition={{ type: 'spring', stiffness: 420, damping: 38 }}
            className="absolute inset-y-0 left-0 flex w-[84vw] max-w-80 flex-col bg-surface shadow-float safe-top safe-bottom"
          >
            <div className="flex items-center justify-between px-4 py-3">
              <Logo size="sm" />
              <IconButton aria-label="Close menu" onClick={onClose} className="text-muted">
                <X />
              </IconButton>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto px-3 py-2">
              {(isTeacher ? TEACHER_NAV : STUDENT_NAV).map((item) => (
                <button
                  key={item.to}
                  type="button"
                  onClick={() => go(item.to)}
                  className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-[15px] font-medium text-foreground transition-colors hover:bg-surface-2 active:bg-surface-3"
                >
                  <span className="text-muted [&_svg]:size-5">
                    <item.icon aria-hidden strokeWidth={1.9} />
                  </span>
                  {item.label}
                </button>
              ))}
            </div>
            <div className="space-y-3 border-t border-line p-4">
              <div className="flex items-center gap-3">
                <Avatar name={record?.name} src={record?.photoURL} size="sm" />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-foreground">{record?.name}</p>
                  <p className="truncate text-xs text-muted">
                    {record?.username ? `@${record?.username}` : ''} · {record?.publicId}
                  </p>
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => go('/profile')}
                  className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-line py-2 text-[13px] font-medium text-foreground"
                >
                  <CircleUser className="size-4" /> Profile
                </button>
                <button
                  type="button"
                  onClick={() => go('/settings')}
                  className="flex flex-1 items-center justify-center gap-2 rounded-lg border border-line py-2 text-[13px] font-medium text-foreground"
                >
                  <Settings className="size-4" /> Settings
                </button>
              </div>
              <button
                type="button"
                onClick={() => {
                  onClose();
                  void onSignOut();
                }}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-danger-soft py-2.5 text-sm font-semibold text-danger active:scale-[0.99]"
              >
                <LogOut className="size-4" /> Sign out
              </button>
            </div>
          </motion.nav>
        </div>
      )}
    </AnimatePresence>
  );
}

function MoreSheet({ open, onClose, onSignOut }: { open: boolean; onClose: () => void; onSignOut: () => void }) {
  const isAdmin = useSession((s) => s.isAdmin);
  const navigate = useNavigate();
  useLockBodyScroll(open);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const go = (to: string) => {
    onClose();
    navigate(to);
  };

  const row =
    'flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left text-[15px] font-medium text-foreground transition-colors hover:bg-surface-2 active:bg-surface-3 [&_svg]:size-5 [&_svg]:text-muted';

  return (
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[65] lg:hidden">
          <motion.button
            type="button"
            aria-label="Close"
            tabIndex={-1}
            onClick={onClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="absolute inset-0 bg-[var(--scrim)] backdrop-blur-[2px]"
          />
          <motion.div
            role="dialog"
            aria-modal="true"
            aria-label="More"
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 420, damping: 36 }}
            className="absolute inset-x-0 bottom-0 rounded-t-2xl bg-surface p-3 pb-[max(env(safe-area-inset-bottom),12px)] shadow-float"
          >
            <div aria-hidden className="mx-auto mb-3 h-1 w-10 rounded-full bg-line-strong" />
            <div className="grid grid-cols-2 gap-1">
              <button type="button" className={row} onClick={() => go('/profile')}>
                <CircleUser /> Profile
              </button>
              <button type="button" className={row} onClick={() => go('/settings')}>
                <Palette /> Appearance
              </button>
              <button type="button" className={row} onClick={() => go('/about')}>
                <CodeXml /> About
              </button>
              {isAdmin && (
                <button type="button" className={row} onClick={() => go('/admin')}>
                  <ShieldCheck /> Admin
                </button>
              )}
            </div>
            <div className="mt-2 grid grid-cols-2 gap-1 border-t border-line pt-2">
              <a
                href={GITHUB_URL}
                target="_blank"
                rel="noopener noreferrer"
                className={row}
              >
                <GithubIcon /> GitHub
              </a>
              <button
                type="button"
                className="flex w-full items-center gap-3 rounded-lg px-3 py-3 text-left text-[15px] font-medium text-danger transition-colors hover:bg-danger-soft active:scale-[0.99] [&_svg]:size-5"
                onClick={() => {
                  onClose();
                  void onSignOut();
                }}
              >
                <LogOut /> Sign out
              </button>
            </div>
            <p className="mt-2 text-center text-[11px] text-muted-2">QnSolv {APP_VERSION}</p>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}

/** Sidebar + top bar + bottom navigation. Every signed-in page renders inside it. */
export function AppShell() {
  const { record, signOut } = useAuth();
  const isTeacher = record?.role === 'teacher';
  const isAdmin = useSession((s) => s.isAdmin);
  const location = useLocation();
  const navigate = useNavigate();
  const unread = useUnreadCount();
  const [menuOpen, setMenuOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const isDesktop = useMediaQuery('(min-width: 1024px)');

  useDocumentTitle();

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 4);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    setMenuOpen(false);
    setMoreOpen(false);
    window.scrollTo({ top: 0 });
  }, [location.pathname]);

  const onSignOut = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  const nav = isTeacher ? TEACHER_NAV : STUDENT_NAV;
  const primary = nav.slice(0, 4);

  const mobileTop = (
    <header
      className={cn(
        // min-h (not fixed h): safe-top padding must ADD to the 56px row, otherwise
        // the status-bar inset squeezes the icons and the border lands mid-content.
        'sticky top-0 z-40 flex min-h-14 items-center gap-2 bg-background/85 px-3 backdrop-blur-md lg:hidden safe-top',
        scrolled && 'border-b border-line',
      )}
    >
      <IconButton aria-label="Open menu" onClick={() => setMenuOpen(true)} className="text-foreground">
        <MenuIcon />
      </IconButton>
      <button type="button" onClick={() => navigate(isTeacher ? '/teacher' : '/student')} aria-label="QnSolv home" className="flex items-center">
        <Logo size="sm" className="[&_span]:hidden sm:[&_span]:inline" />
      </button>
      <div className="ml-auto flex items-center gap-1">
        <ThemeToggle />
        <IconButton
          aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
          onClick={() => navigate('/notifications')}
          className="relative text-muted hover:text-foreground"
        >
          <Bell />
          {unread > 0 && (
            <motion.span
              key={unread}
              initial={{ scale: 0.4, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              className="absolute top-1 right-1 size-2 rounded-full bg-info ring-2 ring-background"
            />
          )}
        </IconButton>
      </div>
    </header>
  );

  const bottomNav = (
    <nav
      aria-label="Primary"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-line bg-background/92 backdrop-blur-md lg:hidden safe-bottom"
    >
      <div className="mx-auto grid h-16 max-w-lg grid-cols-5">
        {primary.map((item) => {
          const active = isActive(item, location.pathname);
          return (
            <NavLink
              key={item.to}
              to={item.to}
              className="relative flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors"
              onClick={() => void hapticTap()}
            >
              <span className={cn('transition-colors [&_svg]:size-5', active ? 'text-foreground' : 'text-muted')}>
                <BadgedIcon item={item} />
              </span>
              <span className={cn('transition-colors', active ? 'text-foreground' : 'text-muted')}>{item.short}</span>
              {active && <motion.span layoutId="bottom-nav" className="absolute top-0 h-0.5 w-8 rounded-full bg-foreground" />}
            </NavLink>
          );
        })}
        <button
          type="button"
          aria-label="More"
          onClick={() => setMoreOpen(true)}
          className={cn(
            'relative flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors',
            moreOpen ? 'text-foreground' : 'text-muted',
          )}
        >
          <Ellipsis className="size-5" aria-hidden />
          More
        </button>
      </div>
    </nav>
  );

  return (
    <div className="min-h-dvh bg-background">
      {/* ───── Desktop sidebar ───── */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-58 flex-col border-r border-line bg-surface lg:flex">
        <div className="flex h-16 items-center px-5">
          <button type="button" onClick={() => navigate(isTeacher ? '/teacher' : '/student')} aria-label="QnSolv home">
            <Logo />
          </button>
        </div>
        <div className="px-3">
          {isTeacher ? (
            <button
              type="button"
              onClick={() => navigate('/teacher/exams/new')}
              className="flex h-10 w-full items-center justify-center gap-2 rounded-lg bg-ink text-sm font-semibold text-ink-foreground transition-[filter,transform] hover:brightness-110 active:scale-[0.98]"
            >
              <Plus className="size-4" aria-hidden /> New exam
            </button>
          ) : (
            <div className="rounded-lg border border-line bg-surface-2 px-3 py-2.5 text-xs leading-5 text-muted">
              Signed in as <span className="font-medium text-foreground">student</span>. Your exams appear on the home screen.
            </div>
          )}
        </div>
        <nav aria-label="Primary" className="mt-4 flex-1 space-y-0.5 overflow-y-auto px-3">
          {nav.map((item) => {
            const active = isActive(item, location.pathname);
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => void hapticTap()}
                className={cn(
                  'relative flex h-10 items-center gap-3 rounded-lg px-3 text-sm font-medium transition-colors duration-150',
                  active ? 'text-ink-foreground' : 'text-muted hover:bg-surface-2 hover:text-foreground',
                )}
              >
                {active && <motion.span layoutId="sidebar-nav" className="absolute inset-0 rounded-lg bg-ink" transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}
                <span className="relative [&_svg]:size-[18px]">
                  <BadgedIcon item={item} />
                </span>
                <span className="relative">{item.label}</span>
              </NavLink>
            );
          })}
        </nav>
        <div className="space-y-1 border-t border-line p-3">
          <div className="flex items-center gap-1">
            <ThemeToggle className="h-9 w-9" />
            <IconButton
              aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
              onClick={() => navigate('/notifications')}
              className="relative h-9 w-9 text-muted hover:text-foreground"
            >
              <Bell className="size-[18px]" />
              {unread > 0 && <span className="absolute top-1.5 right-1.5 size-2 rounded-full bg-info ring-2 ring-surface" />}
            </IconButton>
            <IconButton aria-label="Settings" onClick={() => navigate('/settings')} className="h-9 w-9 text-muted hover:text-foreground">
              <Settings className="size-[18px]" />
            </IconButton>
            <IconButton
              aria-label="Account menu"
              onClick={() => setMenuOpen(true)}
              data-testid="account-menu"
              className="ml-auto h-9 w-9"
            >
              <Avatar name={record?.name} src={record?.photoURL} size="xs" />
            </IconButton>
          </div>
        </div>
      </aside>

      {/* ───── Phone / tablet chrome ───── */}
      {mobileTop}

      <div className="lg:pl-58">
        <main className="mx-auto w-full max-w-6xl px-4 pt-5 pb-24 lg:px-10 lg:pt-8 lg:pb-12">
          {/* A plain CSS fade (not a JS-gated motion transition): motion's enter
              animation can stall at opacity 0 when the incoming page suspends on a
              lazy chunk, leaving the page blank until the next re-render. */}
          <div
            key={location.pathname.split('/').slice(0, 3).join('/')}
            className="flex flex-col gap-6 animate-fade-in"
          >
            <Outlet />
          </div>
        </main>
      </div>

      {bottomNav}

      <MobileNavSheet open={menuOpen && !isDesktop} onClose={() => setMenuOpen(false)} onSignOut={onSignOut} />
      <MoreSheet open={moreOpen && !isDesktop} onClose={() => setMoreOpen(false)} onSignOut={onSignOut} />

      {/* ───── Desktop account popover ───── */}
      <AnimatePresence>
        {menuOpen && isDesktop && (
          <>
            <button type="button" aria-label="Close menu" tabIndex={-1} onClick={() => setMenuOpen(false)} className="fixed inset-0 z-[60] cursor-default" />
            <motion.div
              role="menu"
              aria-label="Account"
              initial={{ opacity: 0, scale: 0.96, y: -6 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: -6 }}
              transition={{ duration: 0.16 }}
              className="fixed bottom-3 left-3 z-[61] w-64 rounded-xl border border-line bg-surface p-1.5 shadow-float"
            >
              <div className="flex items-center gap-3 px-2.5 pt-2 pb-3">
                <Avatar name={record?.name} src={record?.photoURL} size="md" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-foreground">{record?.name}</p>
                  <p className="truncate text-xs text-muted">
                    {record?.username ? `@${record?.username}` : ''} · {record?.publicId}
                  </p>
                </div>
              </div>
              {[
                { to: '/profile', label: 'Profile', icon: CircleUser },
                { to: '/settings', label: 'Settings', icon: Settings },
                { to: '/about', label: 'About & updates', icon: CodeXml },
                ...(isAdmin ? [{ to: '/admin', label: 'Admin dashboard', icon: ShieldCheck }] : []),
              ].map(({ to, label, icon: Icon }) => (
                <button
                  key={to}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false);
                    navigate(to);
                  }}
                  className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm font-medium text-foreground transition-colors hover:bg-surface-2 [&_svg]:size-4 [&_svg]:text-muted"
                >
                  <Icon aria-hidden /> {label}
                </button>
              ))}
              <div className="my-1 h-px bg-line" />
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setMenuOpen(false);
                  void onSignOut();
                }}
                className="flex w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left text-sm font-medium text-danger transition-colors hover:bg-danger-soft [&_svg]:size-4"
              >
                <LogOut aria-hidden /> Sign out
              </button>
            </motion.div>
          </>
        )}
      </AnimatePresence>

      <Suspense fallback={null}>
        <UpdateBadge />
      </Suspense>
    </div>
  );
}
