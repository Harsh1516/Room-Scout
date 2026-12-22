import express from 'express';
import {
  getManagerInviteInfo,
  acceptManagerInvite,
  getMyManagerRequests,
  acceptManagerRequestById,
  declineManagerRequestById,
  openManagerDashboardById,
} from '../controllers/managerController.js';
import { protect } from '../middleware/authMiddleware.js';
import {
  authLimiter,
  authCampusCeilingLimiter,
} from '../middleware/rateLimitMiddleware.js';

const router = express.Router();

router.get('/invite-info', authCampusCeilingLimiter, getManagerInviteInfo);
router.post('/accept-invite', authCampusCeilingLimiter, authLimiter, acceptManagerInvite);

router.get('/my-requests', protect, getMyManagerRequests);
router.post('/requests/:assignmentId/accept', protect, acceptManagerRequestById);
router.post('/requests/:assignmentId/decline', protect, declineManagerRequestById);
router.post('/requests/:assignmentId/open-dashboard', protect, openManagerDashboardById);

export default router;
