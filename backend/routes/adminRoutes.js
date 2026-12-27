import express from 'express';
import {
  getUsers,
  deleteUser,
  bulkDeleteUsers,
  getHosts,
  getHostByEmail,
  createHost,
  approveHost,
  disapproveHost,
  bulkApproveHosts,
  rejectHost,
  getHostGuests,
  deleteHost,
  getStats,
  impersonateAccount,
  createUniversity,
  deleteUniversity,
} from '../controllers/adminController.js';
import { protect, requireAdmin, requireSelfHostOrAdmin } from '../middleware/authMiddleware.js';
import { adminLimiter } from '../middleware/rateLimitMiddleware.js';
import validate from '../middleware/validateMiddleware.js';
import { idParamSchema } from '../validators/commonValidator.js';
import { impersonateSchema } from '../validators/adminValidator.js';
import { getPlatformPaymentSettings, updatePlatformPaymentSettings } from '../controllers/platformPaymentController.js';
import {
  getAdminSubscriptionRequests,
  verifySubscriptionRequest,
  manualActivateSubscription,
  deleteSubscriptionRequest,
  deleteAllSubscriptionRequests,
  bulkVerifySubscriptions,
  bulkRejectSubscriptions,
  extractStatementUtrs,
  getAdminNightlyBills,
  verifyAdminNightlyBill,
} from '../controllers/subscriptionController.js';

const router = express.Router();

router.route('/payment-settings').get(adminLimiter, requireAdmin, getPlatformPaymentSettings).put(adminLimiter, requireAdmin, updatePlatformPaymentSettings);

// Platform Host Subscription Administration
router.route('/subscriptions')
  .get(adminLimiter, requireAdmin, getAdminSubscriptionRequests)
  .delete(adminLimiter, requireAdmin, deleteAllSubscriptionRequests);
router.route('/subscriptions/bulk-verify').post(adminLimiter, requireAdmin, bulkVerifySubscriptions);
router.route('/subscriptions/bulk-reject').post(adminLimiter, requireAdmin, bulkRejectSubscriptions);
router.route('/subscriptions/extract-statement').post(adminLimiter, requireAdmin, extractStatementUtrs);
router.route('/subscriptions/:id/verify').post(adminLimiter, requireAdmin, verifySubscriptionRequest);
router.route('/subscriptions/:id').delete(adminLimiter, requireAdmin, deleteSubscriptionRequest);
router.route('/hosts/:id/subscription/manual-activate').post(adminLimiter, requireAdmin, manualActivateSubscription);
router.route('/nightly-bills').get(adminLimiter, requireAdmin, getAdminNightlyBills);
router.route('/nightly-bills/:id/verify').post(adminLimiter, requireAdmin, verifyAdminNightlyBill);

// Master Admin Security-Gated Endpoints (Guarded against unauthorized brute-forcing)
router.route('/impersonate').post(adminLimiter, requireAdmin, validate(impersonateSchema), impersonateAccount);
router.route('/users').get(adminLimiter, requireAdmin, getUsers);
router.route('/users/bulk-delete').post(adminLimiter, requireAdmin, bulkDeleteUsers);
router.route('/users/:id').delete(adminLimiter, requireAdmin, validate({ params: idParamSchema }), deleteUser);
router.route('/stats').get(adminLimiter, requireAdmin, getStats);
router.route('/universities').post(adminLimiter, requireAdmin, createUniversity);
router.route('/universities/:id').delete(adminLimiter, requireAdmin, validate({ params: idParamSchema }), deleteUniversity);
router.route('/hosts/bulk-approve').put(adminLimiter, requireAdmin, bulkApproveHosts);
router.route('/hosts/:id/approve').put(adminLimiter, requireAdmin, validate({ params: idParamSchema }), approveHost);
router.route('/hosts/:id/disapprove').put(adminLimiter, requireAdmin, validate({ params: idParamSchema }), disapproveHost);
router.route('/hosts/:id/reject').put(adminLimiter, requireAdmin, validate({ params: idParamSchema }), rejectHost);
router.route('/hosts/:id').delete(adminLimiter, requireAdmin, validate({ params: idParamSchema }), deleteHost);
router.route('/hosts').get(adminLimiter, requireAdmin, getHosts).post(protect, createHost);

// Regular Host-Scoped Utility Endpoints (Exempt from adminLimiter to prevent accidental lockouts from host dashboard polling)
router.route('/hosts/by-email/:email').get(protect, requireSelfHostOrAdmin, getHostByEmail);
router.route('/hosts/my-guests/:email').get(protect, requireSelfHostOrAdmin, getHostGuests);

export default router;
