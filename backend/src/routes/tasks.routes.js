// backend/src/routes/tasks.routes.js
import { Router } from '../core/router.js';
import { asyncHandler } from '../utils/errors.js';
import { authenticate, requireRole, enforcePasswordChange } from '../middleware/auth.js';
import * as Tasks from '../controllers/tasks.controller.js';

const router = new Router();

router.get('/api/tasks', authenticate, enforcePasswordChange, asyncHandler(Tasks.list));
router.get('/api/tasks/:id', authenticate, enforcePasswordChange, asyncHandler(Tasks.get));
router.post('/api/tasks', authenticate, enforcePasswordChange, requireRole('admin'), asyncHandler(Tasks.create));
router.patch('/api/tasks/:id', authenticate, enforcePasswordChange, requireRole('admin'), asyncHandler(Tasks.update));
router.delete('/api/tasks/:id', authenticate, enforcePasswordChange, requireRole('admin'), asyncHandler(Tasks.remove));
router.patch('/api/tasks/:id/publish', authenticate, enforcePasswordChange, requireRole('admin'), asyncHandler(Tasks.publish));
router.patch('/api/tasks/:id/unpublish', authenticate, enforcePasswordChange, requireRole('admin'), asyncHandler(Tasks.unpublish));

export default router;
