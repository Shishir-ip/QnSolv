import { useState } from 'react';
import { Link } from 'react-router-dom';
import { BadgeCheck, Camera, Check, Mail, Pencil, Settings, Trash2, X } from 'lucide-react';
import { cleanName, validateName } from '@shared/account';
import { useAuth } from '@/stores/authStore';
import { describeError, toast } from '@/stores/toastStore';
import { resendVerification } from '@/features/auth/service';
import { Avatar } from '@/components/ui/Avatar';
import { Badge } from '@/components/ui/Badge';
import { Button, buttonLinkClass } from '@/components/ui/Button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/Card';
import { Field, Input } from '@/components/ui/Field';
import { PageHeader } from '@/components/kit/PageHeader';
import { pickImages, uploadPickedImage } from '@/components/ui/ImageInput';
import { formatDate } from '@/lib/format';
import { useDocumentTitle } from '@/lib/hooks';
import { CopyButton } from '@/features/teacher/lib/ui';

export function ProfilePage() {
  useDocumentTitle('Profile');
  const record = useAuth((s) => s.record);
  const user = useAuth((s) => s.user);
  const updateProfile = useAuth((s) => s.updateProfile);

  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const [savingName, setSavingName] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [resending, setResending] = useState(false);

  if (!record) return null;

  const startEdit = () => {
    setName(record.name);
    setNameError(null);
    setEditing(true);
  };

  const saveName = async () => {
    const problem = validateName(name);
    if (problem) {
      setNameError(problem);
      return;
    }
    setSavingName(true);
    try {
      await updateProfile({ name: cleanName(name) });
      toast.success('Name updated', 'Everyone will see your new name.');
      setEditing(false);
    } catch (err) {
      toast.error('Could not update your name', describeError(err));
    } finally {
      setSavingName(false);
    }
  };

  const changePhoto = async () => {
    const files = await pickImages('gallery');
    const file = files[0];
    if (!file) return;
    setPhotoBusy(true);
    try {
      const result = await uploadPickedImage(file, 'answer');
      await updateProfile({ photoURL: result.url });
      toast.success('Photo updated');
    } catch (err) {
      toast.error('Could not update your photo', describeError(err));
    } finally {
      setPhotoBusy(false);
    }
  };

  const removePhoto = async () => {
    setPhotoBusy(true);
    try {
      await updateProfile({ photoURL: null });
      toast.success('Photo removed', 'Your initials are shown instead.');
    } catch (err) {
      toast.error('Could not remove your photo', describeError(err));
    } finally {
      setPhotoBusy(false);
    }
  };

  const resendEmail = async () => {
    if (!user) return;
    setResending(true);
    try {
      await resendVerification(user);
      toast.success('Verification email sent', `Check ${record.email ?? 'your inbox'} and follow the link.`);
    } catch (err) {
      toast.error('Could not send the email', describeError(err));
    } finally {
      setResending(false);
    }
  };

  return (
    <>
      <PageHeader
        title="Profile"
        description="How you appear to teachers and other students."
        actions={
          <Link to="/settings" className={buttonLinkClass('secondary', 'md')}>
            <Settings aria-hidden /> Settings
          </Link>
        }
      />

      <Card>
        <CardContent className="flex flex-col gap-5 p-5 sm:flex-row sm:items-center">
          <div className="relative shrink-0">
            <Avatar name={record.name} src={record.photoURL} size="xl" />
            <button
              type="button"
              aria-label="Change profile photo"
              onClick={() => void changePhoto()}
              disabled={photoBusy}
              className="absolute -right-1 -bottom-1 grid size-8 place-items-center rounded-full border border-line bg-surface text-foreground shadow-sm transition-colors hover:bg-surface-2 disabled:opacity-50 [&_svg]:size-4"
            >
              <Camera aria-hidden />
            </button>
          </div>
          <div className="min-w-0 flex-1">
            {editing ? (
              <div className="max-w-sm space-y-2">
                <Field label="Display name" error={nameError} htmlFor="profile-name">
                  <Input
                    id="profile-name"
                    value={name}
                    onChange={(event) => {
                      setName(event.target.value);
                      setNameError(null);
                    }}
                    maxLength={60}
                    autoFocus
                    invalid={!!nameError}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') void saveName();
                      if (event.key === 'Escape') setEditing(false);
                    }}
                  />
                </Field>
                <div className="flex items-center gap-2">
                  <Button size="sm" onClick={() => void saveName()} loading={savingName}>
                    <Check aria-hidden /> Save
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setEditing(false)} disabled={savingName}>
                    <X aria-hidden /> Cancel
                  </Button>
                </div>
              </div>
            ) : (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-xl font-semibold tracking-[-0.02em] text-foreground">{record.name}</h2>
                  <Badge tone={record.role === 'teacher' ? 'info' : 'neutral'}>{record.role === 'teacher' ? 'Teacher' : 'Student'}</Badge>
                  <Button variant="ghost" size="icon-sm" aria-label="Edit display name" onClick={startEdit} className="text-muted hover:text-foreground">
                    <Pencil />
                  </Button>
                </div>
                <p className="mt-1 text-sm text-muted">
                  @{record.username ?? '—'} · #{record.publicId ?? '—'}
                </p>
                <p className="mt-0.5 text-xs text-muted-2">Member since {formatDate(record.createdAt)}</p>
              </>
            )}
          </div>
          {record.photoURL && !editing && (
            <Button variant="ghost" size="sm" onClick={() => void removePhoto()} loading={photoBusy} className="shrink-0 text-muted hover:text-danger">
              <Trash2 aria-hidden /> Remove photo
            </Button>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <div>
              <CardTitle>Identity</CardTitle>
              <CardDescription>These are permanent and owned by the server — they keep your account findable and safe.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-medium tracking-wide text-muted uppercase">Username</p>
                <p className="mt-0.5 truncate text-sm font-medium text-foreground">@{record.username ?? '—'}</p>
              </div>
              {record.username && <CopyButton text={`@${record.username}`} label="Copy username" />}
            </div>
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-medium tracking-wide text-muted uppercase">Public ID</p>
                <p className="mt-0.5 text-sm font-medium text-foreground tabular">#{record.publicId ?? '—'}</p>
                <p className="mt-0.5 text-xs text-muted">Teachers can find you with this number.</p>
              </div>
              {record.publicId && <CopyButton text={record.publicId} label="Copy public ID" />}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div>
              <CardTitle>Email</CardTitle>
              <CardDescription>Used for sign-in and important account notices.</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex items-center gap-2">
              <Mail className="size-4 shrink-0 text-muted" aria-hidden />
              <span className="min-w-0 truncate text-sm font-medium text-foreground">{record.email ?? 'No email on this account'}</span>
            </div>
            {record.email &&
              (record.emailVerified ? (
                <Badge tone="success">
                  <BadgeCheck className="size-3.5" aria-hidden /> Verified
                </Badge>
              ) : (
                <div className="space-y-2">
                  <Badge tone="warning" dot>
                    Not verified
                  </Badge>
                  <p className="text-xs leading-5 text-muted">
                    Verify your email to secure your account and recover access if you forget your password.
                  </p>
                  <Button variant="secondary" size="sm" onClick={() => void resendEmail()} loading={resending}>
                    Resend verification email
                  </Button>
                </div>
              ))}
            {!record.email && (
              <p className="text-xs leading-5 text-muted">
                You signed in with {record.provider === 'google.com' ? 'Google' : record.provider}. Your email is managed by that provider.
              </p>
            )}
          </CardContent>
        </Card>
      </div>
    </>
  );
}

export default ProfilePage;