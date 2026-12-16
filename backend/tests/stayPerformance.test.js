import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';

import {
  getCachedStayResponse,
  setCachedStayResponse,
  invalidateStayCache,
} from '../utils/stayCache.js';
import {
  SUMMARY_STAY_PROJECTION,
  PUBLIC_LIST_EXCLUSION_PROJECTION,
  formatPublicStayForList,
} from '../controllers/stayController.js';
import { uploadRoomRatesMedia } from '../utils/imageSecurity.js';
import {
  HOST_SUMMARY_SELECT,
  HOST_STAY_SUMMARY_SELECT,
  buildHostSummaryResponse,
} from '../controllers/adminController.js';
import {
  MY_BOOKING_STAY_SELECT,
  sanitizeMyBookingRecord,
} from '../controllers/bookingController.js';

describe('Stay Listing Performance & Payload Optimization', () => {
  beforeEach(() => {
    invalidateStayCache();
  });

  describe('stayCache utility', () => {
    it('stores and retrieves cached responses until TTL expires', async () => {
      setCachedStayResponse('stays:test', [{ _id: '1', title: 'Stay A' }], 100);
      assert.deepEqual(getCachedStayResponse('stays:test'), [{ _id: '1', title: 'Stay A' }]);

      await new Promise((resolve) => setTimeout(resolve, 120));
      assert.equal(getCachedStayResponse('stays:test'), null);
    });

    it('clears cached responses immediately on invalidation', () => {
      setCachedStayResponse('stays:summary', { stays: [{ _id: '1' }] }, 15000);
      setCachedStayResponse('public-stats', { totalStays: 2 }, 15000);

      invalidateStayCache();

      assert.equal(getCachedStayResponse('stays:summary'), null);
      assert.equal(getCachedStayResponse('public-stats'), null);
    });
  });

  describe('Summary & list projections', () => {
    it('excludes heavy category media, UPI settings, and review bodies from public catalog queries', () => {
      assert.ok(PUBLIC_LIST_EXCLUSION_PROJECTION.includes('-roomRates.photos'));
      assert.ok(PUBLIC_LIST_EXCLUSION_PROJECTION.includes('-roomRates.images'));
      assert.ok(PUBLIC_LIST_EXCLUSION_PROJECTION.includes('-upiSettings'));
      assert.ok(PUBLIC_LIST_EXCLUSION_PROJECTION.includes('-reviews.comment'));
      assert.ok(PUBLIC_LIST_EXCLUSION_PROJECTION.includes('-reviews.userAvatar'));

      assert.deepEqual(SUMMARY_STAY_PROJECTION.images, { $slice: 1 });
      assert.equal(SUMMARY_STAY_PROJECTION['roomRates.photos'], undefined);
      assert.equal(SUMMARY_STAY_PROJECTION.rooms, undefined);
    });

    it('formats summary stay with single cover image, stripped reviews array, and computed rating', () => {
      const formatted = formatPublicStayForList(
        {
          _id: 'stay_1',
          title: 'Bachelors House',
          image: '',
          images: ['https://res.cloudinary.com/demo/image/upload/v1/cover.webp'],
          reviews: [{ rating: 4 }, { rating: 5 }],
          price: 4500,
          rateUnit: '/month',
        },
        { summary: true }
      );

      assert.equal(formatted.image, 'https://res.cloudinary.com/demo/image/upload/v1/cover.webp');
      assert.equal(formatted.images, undefined);
      assert.equal(formatted.reviews, undefined);
      assert.equal(formatted.rating, 4.5);
      assert.equal(formatted.reviewsCount, 2);
    });
  });

  describe('uploadRoomRatesMedia normalization', () => {
    it('normalizes HTTPS category photo URLs without duplicating them into images[]', async () => {
      const result = await uploadRoomRatesMedia([
        {
          id: 'rate_1',
          type: 'Single Bed',
          price: 5000,
          rateUnit: '/month',
          capacity: 1,
          photos: [
            { label: 'Room', url: 'https://res.cloudinary.com/demo/image/upload/room.webp' },
            { label: 'Bathroom', url: 'https://res.cloudinary.com/demo/image/upload/bath.webp' },
          ],
          images: [
            'https://res.cloudinary.com/demo/image/upload/room.webp',
            'https://res.cloudinary.com/demo/image/upload/bath.webp',
          ],
        },
      ]);

      assert.equal(result.length, 1);
      assert.equal(result[0].photos.length, 2);
      assert.deepEqual(result[0].images, []);
      assert.equal(result[0].photos[0].url, 'https://res.cloudinary.com/demo/image/upload/room.webp');
    });
  });

  describe('Host summary & user booking/wishlist projections', () => {
    it('builds lightweight host summary without duplicating stay roomRates or reviews', () => {
      assert.ok(!HOST_SUMMARY_SELECT.includes('password'));
      assert.ok(!HOST_STAY_SUMMARY_SELECT.includes('roomRates'));
      assert.ok(!HOST_STAY_SUMMARY_SELECT.includes('reviews'));

      const payload = buildHostSummaryResponse(
        { _id: 'host_1', name: 'Host', email: 'h@example.com', status: 'Approved', role: 'host' },
        { _id: 'stay_1', title: 'Stay One', type: 'PG', isPublished: true, isApproved: true }
      );

      assert.equal(payload.hasProperty, true);
      assert.equal(payload.host._id, 'host_1');
      assert.equal(payload.host.roomRates, undefined);
      assert.equal(payload.host.property, undefined);
      assert.equal(payload.stay._id, 'stay_1');
      assert.equal(buildHostSummaryResponse(null, null).hasProperty, false);
    });

    it('excludes category photos from my-bookings stay selection and trims populated gallery to cover image', () => {
      assert.ok(!MY_BOOKING_STAY_SELECT.includes('roomRates.photos'));
      assert.ok(!MY_BOOKING_STAY_SELECT.includes('roomRates.images'));

      const compact = sanitizeMyBookingRecord({
        _id: 'book_1',
        stayId: {
          title: 'Sunrise Stay',
          image: '',
          images: ['https://cdn.example/cover.webp', 'https://cdn.example/extra.webp'],
        },
      });

      assert.equal(compact.stayId.image, 'https://cdn.example/cover.webp');
      assert.deepEqual(compact.stayId.images, ['https://cdn.example/cover.webp']);
    });
  });
});
