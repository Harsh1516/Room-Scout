import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  getValidReviewRatings,
  computeDynamicStayRating,
  withDynamicStayRating,
} from '../utils/ratingUtils.js';
import {
  computeStayRating,
  normalizeReviewStarRating,
} from '../../frontend/src/utils/ratingUtils.js';

describe('Dynamic Stay Rating Calculations', () => {
  describe('Backend ratingUtils', () => {
    it('returns 0 rating and hasReviews=false when stay has no reviews', () => {
      assert.deepEqual(computeDynamicStayRating([]), {
        rating: 0,
        reviewsCount: 0,
        hasReviews: false,
      });
      assert.deepEqual(computeDynamicStayRating({ reviews: [] }), {
        rating: 0,
        reviewsCount: 0,
        hasReviews: false,
      });
      assert.deepEqual(computeDynamicStayRating(null), {
        rating: 0,
        reviewsCount: 0,
        hasReviews: false,
      });
    });

    it('overrides stale or hardcoded DB rating values when reviews array is empty', () => {
      const normalized = withDynamicStayRating({
        _id: 'stay_1',
        title: 'Bachelors House',
        rating: 5.0,
        reviewsCount: 12,
        reviews: [],
      });

      assert.equal(normalized.rating, 0);
      assert.equal(normalized.reviewsCount, 0);
    });

    it('computes average rating to 1 decimal place and ignores invalid review ratings', () => {
      const reviews = [
        { rating: 5, comment: 'Great' },
        { rating: 4, comment: 'Good' },
        { rating: '3', comment: 'Okay' },
        { rating: 0, comment: 'Corrupt zero' },
        { rating: 'invalid', comment: 'Corrupt NaN' },
        { rating: 7, comment: 'Out of bounds' },
      ];

      assert.deepEqual(getValidReviewRatings(reviews), [5, 4, 3]);
      assert.deepEqual(computeDynamicStayRating({ reviews }), {
        rating: 4,
        reviewsCount: 3,
        hasReviews: true,
      });

      const fractional = computeDynamicStayRating([
        { rating: 5 },
        { rating: 4 },
        { rating: 5 },
      ]);
      assert.deepEqual(fractional, {
        rating: 4.7,
        reviewsCount: 3,
        hasReviews: true,
      });
    });
  });

  describe('Frontend ratingUtils', () => {
    it('marks unreviewed stays as NEW even if a stale hardcoded rating was attached alongside empty reviews', () => {
      const stats = computeStayRating({
        title: 'Test Stay',
        rating: 5.0,
        reviewsCount: 0,
        reviews: [],
      });

      assert.equal(stats.isNew, true);
      assert.equal(stats.hasReviews, false);
      assert.equal(stats.formatted, null);
      assert.equal(stats.rating, 0);
    });

    it('computes average dynamically from verified reviews without coercing missing values to 5', () => {
      const stats = computeStayRating({
        reviews: [
          { rating: 2 },
          { rating: 4 },
          { rating: undefined },
        ],
      });

      assert.equal(stats.isNew, false);
      assert.equal(stats.hasReviews, true);
      assert.equal(stats.reviewsCount, 2);
      assert.equal(stats.formatted, '3.0');
      assert.equal(stats.rating, 3);
    });

    it('uses compact summary rating only when reviews array is omitted AND reviewsCount > 0', () => {
      const compactWithReviews = computeStayRating({ rating: 4.36, reviewsCount: 4 });
      assert.equal(compactWithReviews.isNew, false);
      assert.equal(compactWithReviews.formatted, '4.4');
      assert.equal(compactWithReviews.reviewsCount, 4);

      const compactWithoutCount = computeStayRating({ rating: 5.0, reviewsCount: 0 });
      assert.equal(compactWithoutCount.isNew, true);
      assert.equal(compactWithoutCount.formatted, null);
      assert.equal(compactWithoutCount.rating, 0);
    });

    it('normalizes individual star ratings safely without defaulting missing values to 5', () => {
      assert.equal(normalizeReviewStarRating(4), 4);
      assert.equal(normalizeReviewStarRating('3.6'), 4);
      assert.equal(normalizeReviewStarRating(undefined), 0);
      assert.equal(normalizeReviewStarRating(0), 0);
      assert.equal(normalizeReviewStarRating(6), 0);
    });
  });
});
