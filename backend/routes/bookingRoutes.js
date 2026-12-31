import express from 'express';
import {
  createBooking,
  getBookingQuote,
  createOfflineBooking,
  uploadAadharPhoto,
  getBookingAadharPhoto,
  getHostBookings,
  getMyBookings,
  getBookingById,
  checkStayAvailability,
  getBookingsByStayId,
  updateBookingStatus,
  removeOccupantBooking,
  checkoutOccupant,
  checkoutBooking,
  cascadeDeleteRoomBookings,
  deleteBooking,
  markBookingTimedOut,
  getBookingExtendInfo,
  submitBookingExtension,
} from '../controllers/bookingController.js';
import { protect, optionalProtect, requireHost, requireSelfHostOrAdmin } from '../middleware/authMiddleware.js';
import { bookingLimiter } from '../middleware/rateLimitMiddleware.js';
import validate from '../middleware/validateMiddleware.js';
import { idParamSchema, stayIdParamSchema } from '../validators/commonValidator.js';
import {
  createBookingSchema,
  createOfflineBookingSchema,
  uploadAadharPhotoSchema,
  updateBookingStatusSchema,
  bookingIdParamSchema,
  submitExtendValiditySchema,
} from '../validators/bookingValidator.js';

const router = express.Router();

router.post('/quote', optionalProtect, getBookingQuote);
router.post('/', bookingLimiter, optionalProtect, validate(createBookingSchema), createBooking);
router.post('/offline', bookingLimiter, protect, requireHost, validate(createOfflineBookingSchema), createOfflineBooking);
router.post('/aadhar-photo', bookingLimiter, protect, validate(uploadAadharPhotoSchema), uploadAadharPhoto);

router.get('/check-availability', checkStayAvailability);
router.get('/stay/:stayId', optionalProtect, validate({ params: stayIdParamSchema }), getBookingsByStayId);

router.get('/host-bookings', protect, requireHost, getHostBookings);
router.get('/host/:email', protect, requireHost, requireSelfHostOrAdmin, getHostBookings);
router.get('/my-bookings', protect, getMyBookings);
router.get('/:id/aadhar-photo', protect, validate({ params: bookingIdParamSchema }), getBookingAadharPhoto);
router.get('/:id', protect, validate({ params: bookingIdParamSchema }), getBookingById);

router.patch('/:id/status', protect, validate({ params: bookingIdParamSchema, body: updateBookingStatusSchema }), updateBookingStatus);
router.get('/:id/extend-info', protect, validate({ params: bookingIdParamSchema }), getBookingExtendInfo);
router.post('/:id/extend-submit', protect, validate({ params: bookingIdParamSchema, body: submitExtendValiditySchema }), submitBookingExtension);
router.post('/:id/timeout', protect, validate({ params: bookingIdParamSchema }), markBookingTimedOut);
router.post('/:id/checkout', protect, validate({ params: bookingIdParamSchema }), checkoutBooking);
router.patch('/:id/checkout', protect, validate({ params: bookingIdParamSchema }), checkoutBooking);
router.delete('/:id', protect, validate({ params: bookingIdParamSchema }), deleteBooking);
router.post('/occupant/remove', protect, requireHost, removeOccupantBooking);
router.post('/occupant/checkout', protect, requireHost, checkoutOccupant);
router.post('/room/cascade-delete', protect, requireHost, cascadeDeleteRoomBookings);

export default router;
