// backend/src/routes/admin.routes.js
import { Router } from '../core/router.js';
import { asyncHandler } from '../utils/errors.js';
import { authenticate, requireRole, enforcePasswordChange } from '../middleware/auth.js';
import * as Admin from '../controllers/admin.controller.js';

const router = new Router();

router.get('/api/admin/stats', authenticate, enforcePasswordChange, requireRole('admin'), asyncHandler(Admin.getStats));
router.get('/api/admin/interns', authenticate, enforcePasswordChange, requireRole('admin'), asyncHandler(Admin.listInterns));
router.get('/api/admin/interns/:id', authenticate, enforcePasswordChange, requireRole('admin'), asyncHandler(Admin.getIntern));
router.get('/api/admin/interns/:id/progress', authenticate, enforcePasswordChange, requireRole('admin'), asyncHandler(Admin.getInternProgress));
router.get('/api/admin/interns/:id/weekly-progress', authenticate, enforcePasswordChange, requireRole('admin'), asyncHandler(Admin.getInternWeeklyProgress));

export default router;
