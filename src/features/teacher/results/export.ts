/* CSV export of every attempt on one exam. */
import type { Exam, Submission } from '@shared/types';
import { csvStamp, downloadCsv, fileSlug, todayStamp } from '../lib/csv';
import { isScored, submissionStatusMeta, timeUsedSec } from '../lib/stats';

const HEADER = [
  'Student',
  'Username',
  'ID',
  'Email',
  'Attempt',
  'Status',
  'Marks',
  'Out of',
  'Percent',
  'Result',
  'Time used (min)',
  'Started',
  'Submitted',
  'Left screen',
  'Auto-submitted',
] as const;

type Cell = string | number | null | undefined;

/** One row per attempt, by student name. */
export function resultsCsvRows(exam: Exam, subs: Submission[], now = Date.now()): Cell[][] {
  const passPercent = exam.settings.passPercent;
  const rows = [...subs]
    .sort((a, b) => a.student.name.localeCompare(b.student.name) || a.attempt - b.attempt)
    .map((sub) => {
      const grading = sub.grading;
      const scored = isScored(sub);
      const used = timeUsedSec(sub, now);
      return [
        sub.student.name,
        sub.student.username,
        sub.student.publicId,
        sub.student.email ?? '',
        sub.attempt,
        submissionStatusMeta[sub.status].label,
        grading ? grading.obtained : '',
        grading ? grading.total : '',
        grading ? grading.percent : '',
        scored && grading && passPercent > 0 ? (grading.percent >= passPercent ? 'Pass' : 'Below pass mark') : '',
        used === null ? '' : Math.round((used / 60) * 10) / 10,
        csvStamp(sub.startedAt),
        csvStamp(sub.submittedAt),
        sub.visibilityChanges,
        sub.autoSubmitted ? 'Yes' : 'No',
      ];
    });
  return [[...HEADER], ...rows];
}

export function downloadResultsCsv(exam: Exam, subs: Submission[]): void {
  downloadCsv(`${fileSlug(exam.title)}-results-${todayStamp()}.csv`, resultsCsvRows(exam, subs));
}
