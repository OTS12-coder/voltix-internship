// backend/src/routes/config.routes.js
import { Router } from '../core/router.js';
import { asyncHandler } from '../utils/errors.js';
import * as Config from '../controllers/config.controller.js';

const router = new Router();

router.get('/api/config/public', asyncHandler(Config.getPublicConfig));

export default router;
