// backend/src/routes/certificates.routes.js
import { Router } from '../core/router.js';
import { asyncHandler } from '../utils/errors.js';
import { authenticate, requireRole, enforcePasswordChange } from '../middleware/auth.js';
import * as Certificates from '../controllers/certificates.controller.js';

const router = new Router();

router.get('/api/certificates', authenticate, enforcePasswordChange, requireRole('admin'), asyncHandler(Certificates.list));
router.get('/api/certificates/stats', authenticate, enforcePasswordChange, requireRole('admin'), asyncHandler(Certificates.getStats));
router.get('/api/certificates/admin-list', authenticate, enforcePasswordChange, requireRole('admin'), asyncHandler(Certificates.adminList));
router.post('/api/certificates/issue', authenticate, enforcePasswordChange, requireRole('admin'), asyncHandler(Certificates.issue));
router.get('/api/certificates/:id', authenticate, enforcePasswordChange, requireRole('admin'), asyncHandler(Certificates.get));

router.get('/api/certificates/verify/:certificateId', asyncHandler(Certificates.verifyPublic));
router.get('/api/certificates/eligibility', authenticate, enforcePasswordChange, requireRole('intern'), asyncHandler(Certificates.getEligibility));

export default router;
