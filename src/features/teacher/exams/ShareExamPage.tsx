import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  Archive,
  Bell,
  ClockPlus,
  KeyRound,
  Link2,
  Lock,
  QrCode as QrCodeIcon,
  RotateCcw,
  Search,
  Share2,
  Trash2,
  UserMinus,
  UserPlus,
  Users,
} from 'lucide-react';
import type { ExamAccess, ExamException, RosterEntry } from '@shared/types';
import type { AssignResponse, DeleteExamResponse, PasswordResponse, RemindResponse, UnassignResponse } from '@shared/api-contract';
import { apiPost } from '@/api/client';
import { getException, setExamStatus, updateExam } from '@/data/exams';
import { searchProfiles } from '@/data/onboarding';
import { addStudents, useRoster } from '@/data/roster';
import { useAuth } from '@/stores/authStore';
import { confirm } from '@/stores/confirmStore';
import { describeError, toast } from '@/stores/toastStore';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { Button, buttonLinkClass } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Switch } from '@/components/ui/Controls';
import { Field, PasswordInput } from '@/components/ui/Field';
import { EmptyState, Skeleton } from '@/components/ui/Navigation';
import { Modal } from '@/components/ui/Overlay';
import { QrCode } from '@/components/ui/QrCode';
import { PageHeader } from '@/components/kit/PageHeader';
import { formatDateTime, pluralize } from '@/lib/format';
import { sharePayload } from '@/lib/share';
import { examLink } from '@/platform';
import { CopyButton, DataError, ExamBadge, SearchInput, StudentCell } from '../lib/ui';
import { useExam, useExamAccess } from '../lib/hooks';
import { ExceptionModal, hasException } from '../results/ExceptionModal';
import { links } from '../lib/links';

export function ShareExamPage() {
  const { examId = '' } = useParams();
  const navigate = useNavigate();
  const uid = useAuth((s) => s.user?.uid);
  const examLive = useExam(examId);
  const accessLive = useExamAccess(examId);
  const roster = useRoster();

  const [search, setSearch] = useState('');
  const [results, setResults] = useState<RosterEntry[]>([]);
  const [searching, setSearching] = useState(false);
  const [busy, setBusy] = useState(false);

  const [passwordInput, setPasswordInput] = useState('');
  const [savingPwd, setSavingPwd] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);

  const [exceptionTarget, setExceptionTarget] = useState<ExamAccess | null>(null);
  const [exceptionExisting, setExceptionExisting] = useState<ExamException | null>(null);

  const exam = examLive.data;
  const assigned = accessLive.data ?? [];
  const assignedIds = useMemo(() => new Set(assigned.map((a) => a.uid)), [assigned]);
  const rosterIds = useMemo(() => new Set((roster ?? []).map((r) => r.uid)), [roster]);

  const runSearch = async () => {
    const q = search.trim();
    if (q.length < 2) return;
    setSearching(true);
    try {
      const profiles = await searchProfiles(q, 'student', 20);
      setResults(
        profiles.map((p) => ({
          uid: p.uid,
          name: p.name,
          username: p.username,
          publicId: p.publicId,
          photoURL: p.photoURL,
          email: null,
          role: p.role,
          addedAt: Date.now(),
          examsAssigned: 0,
        })),
      );
    } catch (err) {
      toast.error('Search failed', describeError(err));
    } finally {
      setSearching(false);
    }
  };

  const assignUids = async (uids: string[]) => {
    if (!exam || uids.length === 0) return;
    setBusy(true);
    try {
      const res = await apiPost<AssignResponse>('/api/exams/assign', { examId: exam.id, uids });
      toast.success(res.assigned > 0 ? `Assigned ${pluralize(res.assigned, 'student')}` : 'Already assigned', 'Students receive a notification and see the exam right away.');
    } catch (err) {
      toast.error('Could not assign students', describeError(err));
    } finally {
      setBusy(false);
    }
  };

  const unassign = async (student: ExamAccess) => {
    if (!exam) return;
    const ok = await confirm({
      title: `Remove ${student.name}?`,
      description: 'They will no longer see this exam in their inbox unless they rejoin through a shared link.',
      confirmLabel: 'Remove student',
      destructive: true,
      icon: UserMinus,
    });
    if (!ok) return;
    setBusy(true);
    try {
      await apiPost<UnassignResponse>('/api/exams/unassign', { examId: exam.id, uids: [student.uid] });
      toast.success(`${student.name} removed`);
    } catch (err) {
      toast.error('Could not remove student', describeError(err));
    } finally {
      setBusy(false);
    }
  };

  const saveToRoster = async (uids: string[]) => {
    setBusy(true);
    try {
      await addStudents(uids);
      toast.success('Saved to your students list');
    } catch (err) {
      toast.error('Could not save student', describeError(err));
    } finally {
      setBusy(false);
    }
  };

  const toggleLinkSharing = async (enabled: boolean) => {
    if (!exam) return;
    try {
      await updateExam(exam.id, { settings: { linkSharing: enabled } });
      await apiPost('/api/exams/sync', { examId: exam.id });
      toast.success(enabled ? 'Link sharing enabled' : 'Link sharing disabled');
    } catch (err) {
      toast.error('Could not update link sharing', describeError(err));
    }
  };

  const savePassword = async (password: string | null) => {
    if (!exam) return;
    setSavingPwd(true);
    try {
      await apiPost<PasswordResponse>('/api/exams/password', { examId: exam.id, password });
      setPasswordInput('');
      toast.success(password ? 'Exam password saved' : 'Password removed');
    } catch (err) {
      toast.error('Could not update password', describeError(err));
    } finally {
      setSavingPwd(false);
    }
  };

  const remindAll = async () => {
    if (!exam) return;
    setBusy(true);
    try {
      const res = await apiPost<RemindResponse>('/api/exams/remind', { examId: exam.id });
      toast.success(res.reminded > 0 ? `Reminded ${pluralize(res.reminded, 'student')}` : 'Everyone has already finished');
    } catch (err) {
      toast.error('Could not send reminders', describeError(err));
    } finally {
      setBusy(false);
    }
  };

  const openException = async (student: ExamAccess) => {
    if (!exam) return;
    setExceptionTarget(student);
    setExceptionExisting(null);
    try {
      setExceptionExisting(await getException(exam.id, student.uid));
    } catch {
      setExceptionExisting(null);
    }
  };

  const toggleArchive = async () => {
    if (!exam) return;
    try {
      const next = exam.status === 'archived' ? 'published' : 'archived';
      await setExamStatus(exam.id, next);
      toast.success(next === 'archived' ? 'Exam archived' : 'Exam restored');
    } catch (err) {
      toast.error('Could not update exam', describeError(err));
    }
  };

  const deleteExam = async () => {
    if (!exam) return;
    const ok = await confirm({
      title: `Delete "${exam.title}"?`,
      description: 'This permanently deletes the exam, questions, submissions and leaderboard.',
      confirmLabel: 'Delete permanently',
      destructive: true,
      icon: Trash2,
    });
    if (!ok) return;
    try {
      await apiPost<DeleteExamResponse>('/api/exams/delete', { examId: exam.id });
      toast.success('Exam deleted');
      navigate('/teacher/exams', { replace: true });
    } catch (err) {
      toast.error('Could not delete exam', describeError(err));
    }
  };

  if (examLive.error) {
    return <DataError message={examLive.error} onRetry={examLive.retry} />;
  }

  if (!exam) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-10 w-60" />
        <Skeleton className="h-48 rounded-xl" />
        <Skeleton className="h-64 rounded-xl" />
      </div>
    );
  }

  const shareUrl = examLink(exam.id);
  const unassignedRoster = (roster ?? []).filter((r) => !assignedIds.has(r.uid));

  return (
    <div className="space-y-6">
      <PageHeader
        back={links.editExam(exam.id)}
        title={`Share · ${exam.title}`}
        description="Share the exam link, protect it with a password, or assign students directly."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ExamBadge status={exam.status} />
            <Link to={links.results(exam.id)} className={buttonLinkClass('secondary', 'sm')}>
              Results
            </Link>
            <Button variant="secondary" size="sm" disabled={busy || exam.status !== 'published'} onClick={() => void remindAll()}>
              <Bell aria-hidden /> Remind unfinished
            </Button>
          </div>
        }
      />

      <div className="grid gap-6 lg:grid-cols-2">
        {/* ───── Shareable link + password ───── */}
        <Card className="space-y-5 p-5">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
                <Link2 className="size-4" aria-hidden /> Shareable exam link
              </h2>
              <p className="mt-0.5 text-xs text-muted">Opens directly in the Android app or on the web.</p>
            </div>
            <Switch checked={exam.settings.linkSharing} onChange={(v) => void toggleLinkSharing(v)} label="Link sharing" />
          </div>

          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-surface-2 px-3 py-2">
            <code className="min-w-0 flex-1 truncate text-xs text-foreground">{shareUrl}</code>
            <CopyButton text={shareUrl} label="Copy" />
            <Button
              variant="secondary"
              size="sm"
              onClick={() => void sharePayload({ title: exam.title, text: `Take "${exam.title}" on QnSolv`, url: shareUrl })}
            >
              <Share2 aria-hidden /> Share
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setQrOpen(true)}>
              <QrCodeIcon aria-hidden /> QR code
            </Button>
          </div>

          <div className="flex items-center gap-3 rounded-lg border border-line bg-surface-2 p-3">
            <button
              type="button"
              onClick={() => setQrOpen(true)}
              className="shrink-0 rounded-md bg-white p-1.5 transition hover:opacity-80"
              aria-label="Show full-screen QR code"
            >
              <QrCode value={shareUrl} size={84} />
            </button>
            <div className="min-w-0 text-xs text-muted">
              <p className="font-medium text-foreground">Scan to join</p>
              <p>Project the full-screen QR in class so students can scan and participate instantly.</p>
              <button type="button" className="mt-1 font-medium text-foreground underline underline-offset-2" onClick={() => setQrOpen(true)}>
                Open full screen
              </button>
            </div>
          </div>

          <div className="border-t border-line pt-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                  <Lock className="size-3.5" aria-hidden /> Password protection
                </h3>
                <p className="text-xs text-muted">
                  {exam.settings.requirePassword ? 'Students opening via link must enter the password.' : 'Anyone with the link can join when link sharing is on.'}
                </p>
              </div>
              {exam.settings.requirePassword && <Badge tone="success">Protected</Badge>}
            </div>

            <form
              className="mt-3 flex flex-wrap items-end gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                if (passwordInput.trim().length >= 4) void savePassword(passwordInput.trim());
              }}
            >
              <Field label={exam.settings.requirePassword ? 'Change password' : 'Set password (4+ chars)'} className="min-w-44 flex-1">
                <PasswordInput
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder={exam.settings.requirePassword ? 'Enter new password' : 'e.g. MATH2026'}
                  autoComplete="new-password"
                />
              </Field>
              <Button type="submit" variant="primary" size="md" loading={savingPwd} disabled={passwordInput.trim().length < 4}>
                <KeyRound aria-hidden /> Save
              </Button>
              {exam.settings.requirePassword && (
                <Button type="button" variant="secondary" size="md" disabled={savingPwd} onClick={() => void savePassword(null)}>
                  Remove
                </Button>
              )}
            </form>
          </div>
        </Card>

        {/* ───── Find & assign students ───── */}
        <Card className="space-y-4 p-5">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-foreground">
              <Search className="size-4" aria-hidden /> Find & assign students
            </h2>
            <p className="mt-0.5 text-xs text-muted">Search by name, @username or 8-digit student ID.</p>
          </div>

          <form
            className="flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void runSearch();
            }}
          >
            <SearchInput value={search} onChange={setSearch} placeholder="Name, @username or ID…" className="flex-1" />
            <Button type="submit" variant="primary" size="md" loading={searching} disabled={search.trim().length < 2}>
              Search
            </Button>
          </form>

          {results.length > 0 && (
            <div className="divide-y divide-line rounded-lg border border-line">
              {results.map((s) => {
                const isAssigned = assignedIds.has(s.uid);
                const inRoster = rosterIds.has(s.uid);
                return (
                  <div key={s.uid} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
                    <StudentCell name={s.name} username={s.username} publicId={s.publicId} photoURL={s.photoURL} />
                    <div className="flex items-center gap-1.5">
                      {!inRoster && (
                        <Button variant="ghost" size="sm" disabled={busy} onClick={() => void saveToRoster([s.uid])}>
                          <UserPlus aria-hidden /> Save
                        </Button>
                      )}
                      <Button variant={isAssigned ? 'ghost' : 'secondary'} size="sm" disabled={busy || isAssigned} onClick={() => void assignUids([s.uid])}>
                        {isAssigned ? 'Assigned' : 'Assign'}
                      </Button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {unassignedRoster.length > 0 && (
            <div className="border-t border-line pt-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">From your saved roster</h3>
                <Button variant="secondary" size="sm" disabled={busy} onClick={() => void assignUids(unassignedRoster.map((r) => r.uid))}>
                  <Users aria-hidden /> Assign all ({unassignedRoster.length})
                </Button>
              </div>
              <div className="max-h-48 divide-y divide-line overflow-y-auto rounded-lg border border-line">
                {unassignedRoster.map((r) => (
                  <div key={r.uid} className="flex items-center justify-between gap-2 px-3 py-2">
                    <StudentCell name={r.name} username={r.username} publicId={r.publicId} photoURL={r.photoURL} />
                    <Button variant="secondary" size="sm" disabled={busy} onClick={() => void assignUids([r.uid])}>
                      Assign
                    </Button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>
      </div>

      {/* ───── Assigned students ───── */}
      <Card className="p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-foreground">Assigned students ({assigned.length})</h2>
            <p className="text-xs text-muted">Students who currently have access to this exam, plus any individual accommodations.</p>
          </div>
          {exam.settings.deadlineAt && <span className="text-xs text-muted">Deadline: {formatDateTime(exam.settings.deadlineAt)}</span>}
        </div>

        {accessLive.data === null ? (
          <div className="space-y-2">
            {[0, 1, 2].map((i) => (
              <Skeleton key={i} className="h-14 rounded-lg" />
            ))}
          </div>
        ) : assigned.length === 0 ? (
          <EmptyState
            compact
            icon={Users}
            title="No students assigned yet"
            description="Search for students above, assign from your roster, or send them the shareable link."
          />
        ) : (
          <div className="divide-y divide-line rounded-lg border border-line">
            {assigned.map((s) => (
              <div key={s.uid} className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <Avatar name={s.name} src={s.photoURL} size="sm" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-sm font-medium text-foreground">{s.name}</span>
                      <Badge>{s.via === 'link' ? 'Via link' : 'Assigned'}</Badge>
                    </div>
                    <p className="truncate text-xs text-muted">
                      @{s.username} · ID {s.publicId}
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button variant="secondary" size="sm" onClick={() => void openException(s)}>
                    <ClockPlus aria-hidden /> Exception
                  </Button>
                  <Button variant="danger-ghost" size="sm" disabled={busy} onClick={() => void unassign(s)}>
                    <UserMinus aria-hidden /> Remove
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}
      </Card>

      {/* ───── Danger / Lifecycle ───── */}
      <Card className="flex flex-wrap items-center justify-between gap-3 p-5">
        <div>
          <h3 className="text-sm font-semibold text-foreground">Exam status & danger zone</h3>
          <p className="text-xs text-muted">Archive hides this exam from students without deleting their results.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="secondary" size="sm" onClick={() => void toggleArchive()}>
            {exam.status === 'archived' ? <RotateCcw aria-hidden /> : <Archive aria-hidden />}
            {exam.status === 'archived' ? 'Restore exam' : 'Archive exam'}
          </Button>
          <Button variant="danger" size="sm" onClick={() => void deleteExam()}>
            <Trash2 aria-hidden /> Delete exam
          </Button>
        </div>
      </Card>

      {exceptionTarget && uid && (
        <ExceptionModal
          open
          onClose={() => setExceptionTarget(null)}
          examId={exam.id}
          uid={exceptionTarget.uid}
          exam={exam}
          existing={hasException(exceptionExisting) ? exceptionExisting : null}
          onSaved={() => {
            setExceptionTarget(null);
            toast.success('Exception saved');
          }}
        />
      )}

      <Modal open={qrOpen} onClose={() => setQrOpen(false)} size="lg" title="Scan to join" description={exam.title}>
        <div className="flex flex-col items-center gap-4 py-2">
          <div className="rounded-xl bg-white p-4">
            <QrCode value={shareUrl} className="size-[min(70vw,46vh)]" />
          </div>
          <code className="max-w-full truncate rounded-lg border border-line bg-surface-2 px-3 py-1.5 text-xs text-foreground">{shareUrl}</code>
          <div className="flex items-center gap-2">
            <CopyButton text={shareUrl} label="Copy link" />
            <Button variant="secondary" size="sm" onClick={() => setQrOpen(false)}>
              Close
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
