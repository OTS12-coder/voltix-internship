// backend/src/routes/submissions.routes.js
import { Router } from '../core/router.js';
import { asyncHandler } from '../utils/errors.js';
import { authenticate, requireRole, enforcePasswordChange } from '../middleware/auth.js';
import * as Submissions from '../controllers/submissions.controller.js';

const router = new Router();

router.post('/api/submissions', authenticate, enforcePasswordChange, requireRole('intern'), asyncHandler(Submissions.create));
router.get('/api/submissions/progress', authenticate, enforcePasswordChange, requireRole('intern'), asyncHandler(Submissions.getProgress));
router.get('/api/submissions/weekly-progress', authenticate, enforcePasswordChange, requireRole('intern'), asyncHandler(Submissions.getWeeklyProgress));
router.get('/api/submissions/completion-status', authenticate, enforcePasswordChange, requireRole('intern'), asyncHandler(Submissions.getCompletionStatus));
router.get('/api/submissions/stats', authenticate, enforcePasswordChange, requireRole('admin'), asyncHandler(Submissions.getStats));
router.get('/api/submissions', authenticate, enforcePasswordChange, asyncHandler(Submissions.list));
router.get('/api/submissions/:id', authenticate, enforcePasswordChange, asyncHandler(Submissions.get));
router.post('/api/submissions/:id/resubmit', authenticate, enforcePasswordChange, requireRole('intern'), asyncHandler(Submissions.resubmit));
router.patch('/api/submissions/:id/review', authenticate, enforcePasswordChange, requireRole('admin'), asyncHandler(Submissions.review));

export default router;
