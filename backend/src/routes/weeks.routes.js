// backend/src/routes/weeks.routes.js
import { Router } from '../core/router.js';
import { asyncHandler } from '../utils/errors.js';
import { authenticate, requireRole, enforcePasswordChange } from '../middleware/auth.js';
import * as Weeks from '../controllers/weeks.controller.js';

const router = new Router();

router.get('/api/weeks', authenticate, enforcePasswordChange, asyncHandler(Weeks.list));
router.post('/api/weeks', authenticate, enforcePasswordChange, requireRole('admin'), asyncHandler(Weeks.create));
router.get('/api/weeks/:id', authenticate, enforcePasswordChange, asyncHandler(Weeks.get));
router.patch('/api/weeks/:id', authenticate, enforcePasswordChange, requireRole('admin'), asyncHandler(Weeks.update));
router.delete('/api/weeks/:id', authenticate, enforcePasswordChange, requireRole('admin'), asyncHandler(Weeks.remove));

export default router;
