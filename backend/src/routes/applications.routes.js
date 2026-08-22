// backend/src/routes/applications.routes.js
import { Router } from '../core/router.js';
import { asyncHandler } from '../utils/errors.js';
import { authenticate, requireRole, enforcePasswordChange } from '../middleware/auth.js';
import * as Applications from '../controllers/applications.controller.js';

const router = new Router();

// Public submission (the frontend application form posts here).
router.post('/api/applications', asyncHandler(Applications.create));
// Admin-only management.
router.get('/api/applications', authenticate, enforcePasswordChange, requireRole('admin'), asyncHandler(Applications.list));
router.get('/api/applications/:id', authenticate, enforcePasswordChange, requireRole('admin'), asyncHandler(Applications.get));
router.patch('/api/applications/:id', authenticate, enforcePasswordChange, requireRole('admin'), asyncHandler(Applications.updateStatus));
router.post('/api/applications/:id/resend-email', authenticate, enforcePasswordChange, requireRole('admin'), asyncHandler(Applications.resendAcceptanceEmail));

export default router;
