/**
 * Single Vercel Serverless Function dispatching every /api/* route to its handler.
 * The Hobby plan allows at most 12 functions per deployment; the handlers live in
 * api/_routes/ (underscore-prefixed, never deployed on their own) and are bundled here.
 * scripts/dev-api.ts serves the same handlers individually for local development.
 */
import type { ApiHandler, ApiRequest, ApiResponse } from './_lib/types';
import h_account_delete from './_routes/account/delete';
import h_account_onboard from './_routes/account/onboard';
import h_account_profile from './_routes/account/profile';
import h_admin_broadcast from './_routes/admin/broadcast';
import h_admin_stats from './_routes/admin/stats';
import h_attempts_finish from './_routes/attempts/finish';
import h_attempts_start from './_routes/attempts/start';
import h_config from './_routes/config';
import h_exams_assign from './_routes/exams/assign';
import h_exams_delete from './_routes/exams/delete';
import h_exams_exception from './_routes/exams/exception';
import h_exams_finalize from './_routes/exams/finalize';
import h_exams_password from './_routes/exams/password';
import h_exams_publish from './_routes/exams/publish';
import h_exams_remind from './_routes/exams/remind';
import h_exams_sync from './_routes/exams/sync';
import h_exams_unassign from './_routes/exams/unassign';
import h_grading_review from './_routes/grading/review';
import h_link_join from './_routes/link/join';
import h_me from './_routes/me';
import h_releases_latest from './_routes/releases/latest';
import h_students_add from './_routes/students/add';
import h_students_remove from './_routes/students/remove';
import h_upload from './_routes/upload';

const routes: Record<string, ApiHandler> = {
  '/api/account/delete': h_account_delete,
  '/api/account/onboard': h_account_onboard,
  '/api/account/profile': h_account_profile,
  '/api/admin/broadcast': h_admin_broadcast,
  '/api/admin/stats': h_admin_stats,
  '/api/attempts/finish': h_attempts_finish,
  '/api/attempts/start': h_attempts_start,
  '/api/config': h_config,
  '/api/exams/assign': h_exams_assign,
  '/api/exams/delete': h_exams_delete,
  '/api/exams/exception': h_exams_exception,
  '/api/exams/finalize': h_exams_finalize,
  '/api/exams/password': h_exams_password,
  '/api/exams/publish': h_exams_publish,
  '/api/exams/remind': h_exams_remind,
  '/api/exams/sync': h_exams_sync,
  '/api/exams/unassign': h_exams_unassign,
  '/api/grading/review': h_grading_review,
  '/api/link/join': h_link_join,
  '/api/me': h_me,
  '/api/releases/latest': h_releases_latest,
  '/api/students/add': h_students_add,
  '/api/students/remove': h_students_remove,
  '/api/upload': h_upload,
};

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  const pathname = (req.url ?? '').split('?')[0]?.replace(/\/+$/, '') ?? '';
  const route = routes[pathname];
  if (!route) {
    res.status(404).json({ error: { code: 'not_found', message: `No API function at ${pathname}.` } });
    return;
  }
  await route(req, res);
}
