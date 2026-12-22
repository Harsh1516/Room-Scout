import express from 'express';
import {
  getManagerInviteInfo,
  acceptManagerInvite,
} from '../controllers/managerController.js';
import {
  authLimiter,
  authCampusCeilingLimiter,
} from '../middleware/rateLimitMiddleware.js';

const router = express.Router();

router.get('/invite-info', authCampusCeilingLimiter, getManagerInviteInfo);
router.post('/accept-invite', authCampusCeilingLimiter, authLimiter, acceptManagerInvite);

export default router;
