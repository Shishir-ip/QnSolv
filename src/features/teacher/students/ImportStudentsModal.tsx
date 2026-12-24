import { useMemo, useRef, useState } from 'react';
import { FileUp, ListChecks, Upload } from 'lucide-react';
import type { PublicProfile } from '@shared/types';
import { addStudents } from '@/data/roster';
import { extractTokens, IMPORT_ROW_LIMIT, IMPORT_TEMPLATE, resolveImport, type ImportRow } from '@/data/rosterImport';
import { describeError, toast } from '@/stores/toastStore';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Controls';
import { Modal } from '@/components/ui/Overlay';
import { pluralize } from '@/lib/format';
import { StudentCell } from '../lib/ui';

export interface ImportStudentsModalProps {
  open: boolean;
  onClose: () => void;
  /** Uids already on the roster — shown as "On roster" and never re-added. */
  rosterIds: Set<string>;
}

type Phase = 'input' | 'resolving' | 'review';

const selectClass =
  'h-9 w-full cursor-pointer rounded-md border border-line bg-surface px-2 text-sm text-foreground outline-none transition-[border-color,box-shadow] duration-200 focus:border-foreground focus:ring-[3px] focus:ring-foreground/10';

export function ImportStudentsModal({ open, onClose, rosterIds }: ImportStudentsModalProps) {
  const [phase, setPhase] = useState<Phase>('input');
  const [text, setText] = useState('');
  const [rows, setRows] = useState<ImportRow[]>([]);
  const [skipped, setSkipped] = useState<Array<{ token: string; note: string }>>([]);
  const [progress, setProgress] = useState({ done: 0, total: 0 });
  const [checked, setChecked] = useState<Set<number>>(() => new Set());
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const reset = () => {
    setPhase('input');
    setText('');
    setRows([]);
    setSkipped([]);
    setChecked(new Set());
    setProgress({ done: 0, total: 0 });
  };

  const close = () => {
    if (saving) return;
    reset();
    onClose();
  };

  const pickFile = async (file: File) => {
    if (file.size > 512 * 1024) {
      toast.error('File too large', 'Keep the list under 512 KB (200 students per batch).');
      return;
    }
    const content = await file.text();
    setText((prev) => (prev.trim() ? `${prev.trim()}\n${content}` : content));
  };

  const runResolve = async () => {
    const { tokens, skipped: skippedRows } = extractTokens(text);
    if (tokens.length === 0) {
      toast.error('Nothing to import', 'Paste at least one @username, student ID or name — one per line.');
      return;
    }
    setSkipped(skippedRows);
    setPhase('resolving');
    setProgress({ done: 0, total: tokens.length });
    const resolved = await resolveImport(tokens, (done, total) => setProgress({ done, total }));
    setRows(resolved);
    const initial = new Set<number>();
    resolved.forEach((row, i) => {
      if (row.status === 'matched' && row.profile && !rosterIds.has(row.profile.uid)) initial.add(i);
    });
    setChecked(initial);
    setPhase('review');
  };

  const chooseCandidate = (index: number, uid: string) => {
    setRows((prev) =>
      prev.map((row, i) => {
        if (i !== index) return row;
        const profile = row.candidates.find((c) => c.uid === uid) ?? null;
        return { ...row, profile, status: profile ? 'matched' : 'ambiguous' };
      }),
    );
    setChecked((prev) => {
      const next = new Set(prev);
      const profile = rows[index]?.candidates.find((c) => c.uid === uid);
      if (profile && !rosterIds.has(profile.uid)) next.add(index);
      else next.delete(index);
      return next;
    });
  };

  const toggle = (index: number, on: boolean) => {
    setChecked((prev) => {
      const next = new Set(prev);
      if (on) next.add(index);
      else next.delete(index);
      return next;
    });
  };

  const selectedUids = useMemo(() => {
    const uids = new Set<string>();
    for (const i of checked) {
      const p = rows[i]?.profile;
      if (p && !rosterIds.has(p.uid)) uids.add(p.uid);
    }
    return [...uids];
  }, [checked, rows, rosterIds]);

  const save = async () => {
    if (selectedUids.length === 0) return;
    setSaving(true);
    try {
      await addStudents(selectedUids);
      toast.success(`${pluralize(selectedUids.length, 'student')} imported`, 'They are now on your roster — assign them to any exam.');
      reset();
      onClose();
    } catch (err) {
      toast.error('Could not import students', describeError(err));
    } finally {
      setSaving(false);
    }
  };

  const downloadTemplate = () => {
    const blob = new Blob([IMPORT_TEMPLATE], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'qnsolv-students-template.csv';
    a.click();
    URL.revokeObjectURL(url);
  };

  const matchedCount = rows.filter((r) => r.status === 'matched' && r.profile && !rosterIds.has(r.profile.uid)).length;
  const onRosterCount = rows.filter((r) => r.profile && rosterIds.has(r.profile.uid)).length;
  const problemCount = rows.filter((r) => r.status === 'notfound' || r.status === 'skipped').length + skipped.length;

  return (
    <Modal
      open={open}
      onClose={close}
      title="Import students in bulk"
      description={`Paste a list or upload a CSV — up to ${IMPORT_ROW_LIMIT} students per batch. Nothing is saved until you confirm.`}
      size="lg"
      footer={
        phase === 'review' ? (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-muted">
              {matchedCount} ready · {onRosterCount} already on roster{problemCount > 0 ? ` · ${problemCount} unresolved` : ''}
            </p>
            <div className="flex gap-2">
              <Button variant="secondary" onClick={reset} disabled={saving}>Back</Button>
              <Button loading={saving} disabled={selectedUids.length === 0} onClick={() => void save()}>
                <ListChecks aria-hidden /> Add {selectedUids.length > 0 ? pluralize(selectedUids.length, 'student') : 'students'}
              </Button>
            </div>
          </div>
        ) : undefined
      }
    >
      {phase === 'input' && (
        <div className="space-y-3">
          <div className="rounded-lg border border-line bg-surface-2 px-3 py-2.5 text-xs text-muted">
            One student per line: <span className="font-medium text-foreground">@username</span>, <span className="font-medium text-foreground">student ID</span> or <span className="font-medium text-foreground">full name</span>.
            CSV columns work too (Name, Username, ID) — emails are not searchable.{' '}
            <button type="button" onClick={downloadTemplate} className="font-semibold text-foreground underline underline-offset-2 hover:opacity-70">
              Download template
            </button>
          </div>
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={8}
            placeholder={'@asha_rahman\n@tanvir_ahmed\n123456789\nNusrat Jahan'}
            aria-label="Student list to import"
            className="w-full rounded-md border border-line bg-surface px-3 py-2 font-mono text-sm text-foreground outline-none transition-[border-color,box-shadow] duration-200 focus:border-foreground focus:ring-[3px] focus:ring-foreground/10"
          />
          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileRef}
              type="file"
              accept=".csv,.txt,text/csv,text/plain"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void pickFile(file);
                e.target.value = '';
              }}
            />
            <Button variant="secondary" onClick={() => fileRef.current?.click()}>
              <FileUp aria-hidden /> Upload CSV / TXT
            </Button>
            <Button className="ml-auto" disabled={text.trim().length === 0} onClick={() => void runResolve()}>
              <Upload aria-hidden /> Find students
            </Button>
          </div>
        </div>
      )}

      {phase === 'resolving' && (
        <div className="space-y-3 py-6 text-center" role="status">
          <p className="text-sm font-medium text-foreground">Matching students… {progress.done} / {progress.total}</p>
          <div className="mx-auto h-1.5 w-64 overflow-hidden rounded-full bg-surface-2">
            <div
              className="h-full rounded-full bg-foreground transition-[width] duration-300"
              style={{ width: `${progress.total > 0 ? Math.round((progress.done / progress.total) * 100) : 0}%` }}
            />
          </div>
          <p className="text-xs text-muted">Checking each entry against student profiles.</p>
        </div>
      )}

      {phase === 'review' && (
        <div className="space-y-2">
          <ul className="max-h-[46vh] space-y-2 overflow-y-auto pr-1">
            {rows.map((row, i) => {
              const p = row.profile;
              const onRoster = p !== null && rosterIds.has(p.uid);
              return (
                <li key={`${row.token}-${i}`} className="rounded-lg border border-line px-3 py-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    {p && !onRoster ? (
                      <Checkbox checked={checked.has(i)} onChange={(on) => toggle(i, on)} className="shrink-0" />
                    ) : (
                      <span className="w-5 shrink-0" aria-hidden />
                    )}
                    <div className="min-w-0 flex-1">
                      {p ? (
                        <StudentCell name={p.name} username={p.username} publicId={p.publicId} photoURL={p.photoURL} />
                      ) : (
                        <p className="truncate text-sm font-medium text-foreground">{row.token}</p>
                      )}
                      <p className="text-xs text-muted">
                        {onRoster ? 'Already on your roster' : row.note ?? (row.status === 'matched' ? 'Exact match' : '')}
                      </p>
                    </div>
                    {onRoster ? (
                      <Badge tone="success">On roster</Badge>
                    ) : row.status === 'matched' ? (
                      <Badge tone="success">Matched</Badge>
                    ) : row.status === 'ambiguous' ? (
                      <Badge tone="warning">Pick one</Badge>
                    ) : (
                      <Badge tone="danger">Not found</Badge>
                    )}
                  </div>
                  {row.status === 'ambiguous' && row.candidates.length > 0 && (
                    <select
                      aria-label={`Choose the right student for ${row.token}`}
                      className={`${selectClass} mt-2`}
                      value={p?.uid ?? ''}
                      onChange={(e) => chooseCandidate(i, e.target.value)}
                    >
                      <option value="">— Skip this entry —</option>
                      {row.candidates.map((c: PublicProfile) => (
                        <option key={c.uid} value={c.uid}>
                          {c.name} (@{c.username}) · ID {c.publicId}
                        </option>
                      ))}
                    </select>
                  )}
                </li>
              );
            })}
          </ul>
          {skipped.length > 0 && (
            <div className="rounded-lg border border-warning/30 bg-warning-soft px-3 py-2 text-xs text-foreground">
              <p className="font-semibold">{pluralize(skipped.length, 'line')} skipped:</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                {skipped.slice(0, 5).map((s, i) => (
                  <li key={i}><span className="font-medium">{s.token}</span> — {s.note}</li>
                ))}
                {skipped.length > 5 && <li>…and {skipped.length - 5} more</li>}
              </ul>
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}