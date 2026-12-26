/**
 * Single Vercel Serverless Function dispatching every /api/* route to its handler.
 * The Hobby plan allows at most 12 functions per deployment; the handlers live in
 * api/_routes/ (underscore-prefixed, never deployed on their own) and are bundled here.
 * vercel.json rewrites /api/:path* to /api/handler?__path=:path*, so the original route
 * arrives in the __path query parameter. scripts/dev-api.ts serves the same handlers
 * individually for local development.
 */
import type { ApiHandler, ApiRequest, ApiResponse } from './_lib/types.js';
import h_account_delete from './_routes/account/delete.js';
import h_account_onboard from './_routes/account/onboard.js';
import h_account_profile from './_routes/account/profile.js';
import h_ai_chat from './_routes/ai/chat.js';
import h_ai_models from './_routes/ai/models.js';
import h_ai_provider from './_routes/ai/provider.js';
import h_ai_providers from './_routes/ai/providers.js';
import h_admin_broadcast from './_routes/admin/broadcast.js';
import h_admin_exam_action from './_routes/admin/exam-action.js';
import h_admin_exams from './_routes/admin/exams.js';
import h_admin_log from './_routes/admin/log.js';
import h_admin_stats from './_routes/admin/stats.js';
import h_admin_storage from './_routes/admin/storage.js';
import h_admin_user from './_routes/admin/user.js';
import h_admin_user_action from './_routes/admin/user-action.js';
import h_admin_users from './_routes/admin/users.js';
import h_attempts_finish from './_routes/attempts/finish.js';
import h_attempts_start from './_routes/attempts/start.js';
import h_config from './_routes/config.js';
import h_exams_assign from './_routes/exams/assign.js';
import h_exams_delete from './_routes/exams/delete.js';
import h_exams_exception from './_routes/exams/exception.js';
import h_exams_finalize from './_routes/exams/finalize.js';
import h_exams_password from './_routes/exams/password.js';
import h_exams_publish from './_routes/exams/publish.js';
import h_exams_remind from './_routes/exams/remind.js';
import h_exams_sync from './_routes/exams/sync.js';
import h_exams_unassign from './_routes/exams/unassign.js';
import h_grading_review from './_routes/grading/review.js';
import h_link_guest_join from './_routes/link/guest-join.js';
import h_link_info from './_routes/link/info.js';
import h_link_join from './_routes/link/join.js';
import h_me from './_routes/me.js';
import h_media_finalize from './_routes/media/finalize.js';
import h_media_play from './_routes/media/play.js';
import h_media_prepare from './_routes/media/prepare.js';
import h_releases_latest from './_routes/releases/latest.js';
import h_students_add from './_routes/students/add.js';
import h_students_remove from './_routes/students/remove.js';
import h_upload from './_routes/upload.js';

const routes: Record<string, ApiHandler> = {
  '/api/account/delete': h_account_delete,
  '/api/account/onboard': h_account_onboard,
  '/api/account/profile': h_account_profile,
  '/api/ai/chat': h_ai_chat,
  '/api/ai/models': h_ai_models,
  '/api/ai/provider': h_ai_provider,
  '/api/ai/providers': h_ai_providers,
  '/api/admin/broadcast': h_admin_broadcast,
  '/api/admin/exam-action': h_admin_exam_action,
  '/api/admin/exams': h_admin_exams,
  '/api/admin/log': h_admin_log,
  '/api/admin/stats': h_admin_stats,
  '/api/admin/storage': h_admin_storage,
  '/api/admin/user': h_admin_user,
  '/api/admin/user-action': h_admin_user_action,
  '/api/admin/users': h_admin_users,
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
  '/api/link/guest-join': h_link_guest_join,
  '/api/link/info': h_link_info,
  '/api/link/join': h_link_join,
  '/api/me': h_me,
  '/api/media/finalize': h_media_finalize,
  '/api/media/play': h_media_play,
  '/api/media/prepare': h_media_prepare,
  '/api/releases/latest': h_releases_latest,
  '/api/students/add': h_students_add,
  '/api/students/remove': h_students_remove,
  '/api/upload': h_upload,
};

export default async function handler(req: ApiRequest, res: ApiResponse): Promise<void> {
  // The vercel.json rewrite forwards the original route as __path; fall back to the
  // request URL when the function is hit directly (e.g. local dev or /api/handler).
  const raw = req.query?.__path;
  const forwarded = Array.isArray(raw) ? raw.join('/') : raw;
  const pathname = forwarded
    ? `/api/${forwarded}`.replace(/\/+$/, '')
    : ((req.url ?? '').split('?')[0]?.replace(/\/+$/, '') ?? '');
  const route = routes[pathname];
  if (!route) {
    res.status(404).json({ error: { code: 'not_found', message: `No API function at ${pathname}.` } });
    return;
  }
  await route(req, res);
}
