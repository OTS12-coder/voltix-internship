// backend/src/routes/tracks.routes.js
import { Router } from '../core/router.js';
import { asyncHandler } from '../utils/errors.js';
import { authenticate, requireRole, enforcePasswordChange } from '../middleware/auth.js';
import * as Tracks from '../controllers/tracks.controller.js';

const router = new Router();

router.get('/api/tracks', asyncHandler(Tracks.list));
router.post('/api/tracks', authenticate, enforcePasswordChange, requireRole('admin'), asyncHandler(Tracks.create));

export default router;
