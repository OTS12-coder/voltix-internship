// backend/src/routes/auth.routes.js
import { Router } from '../core/router.js';
import { asyncHandler } from '../utils/errors.js';
import { authenticate, requireRole, skipPasswordChange } from '../middleware/auth.js';
import * as Auth from '../controllers/auth.controller.js';

const router = new Router();

router.post('/api/auth/login', asyncHandler(Auth.login));
router.post('/api/auth/register', authenticate, requireRole('admin'), asyncHandler(Auth.register));
router.post('/api/auth/register-intern', authenticate, requireRole('admin'), asyncHandler(Auth.registerIntern));
router.get('/api/auth/me', authenticate, skipPasswordChange, asyncHandler(Auth.me));
router.post('/api/auth/logout', authenticate, skipPasswordChange, asyncHandler(Auth.logout));
router.post('/api/auth/change-password', authenticate, asyncHandler(Auth.changePassword));
router.post('/api/auth/complete-first-login', authenticate, skipPasswordChange, asyncHandler(Auth.completeFirstLogin));

router.post('/api/auth/forgot-password', asyncHandler(Auth.forgotPassword));
router.post('/api/auth/verify-otp', asyncHandler(Auth.verifyOtpRequest));
router.post('/api/auth/reset-password', asyncHandler(Auth.resetPassword));
router.post('/api/auth/resend-otp', asyncHandler(Auth.resendOtp));

export default router;
