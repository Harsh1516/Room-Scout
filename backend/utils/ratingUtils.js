/**
 * Extracts verified numeric ratings in [1, 5] from a stay reviews array.
 * Malformed or missing ratings are ignored rather than defaulted to 5.
 * @param {Array} reviews
 * @returns {number[]}
 */
export function getValidReviewRatings(reviews) {
  if (!Array.isArray(reviews)) return [];
  const valid = [];
  for (const rev of reviews) {
    if (!rev || typeof rev !== 'object') continue;
    const num = Number(rev.rating);
    if (Number.isFinite(num) && num >= 1 && num <= 5) {
      valid.push(num);
    }
  }
  return valid;
}

/**
 * Dynamically computes stay rating stats strictly from its verified reviews.
 * Returns { rating: 0, reviewsCount: 0, hasReviews: false } when no valid reviews exist.
 * @param {Object|Array} stayOrReviews
 * @returns {{ rating: number, reviewsCount: number, hasReviews: boolean }}
 */
export function computeDynamicStayRating(stayOrReviews) {
  const reviews = Array.isArray(stayOrReviews) ? stayOrReviews : stayOrReviews?.reviews;
  const validRatings = getValidReviewRatings(reviews);
  const reviewsCount = validRatings.length;

  if (reviewsCount === 0) {
    return {
      rating: 0,
      reviewsCount: 0,
      hasReviews: false,
    };
  }

  const sum = validRatings.reduce((acc, val) => acc + val, 0);
  return {
    rating: Number((sum / reviewsCount).toFixed(1)),
    reviewsCount,
    hasReviews: true,
  };
}

/**
 * Returns a copy of a stay document with dynamically derived rating & reviewsCount
 * so stale or hardcoded database rating fields never reach API clients.
 * @param {Object} stay
 * @returns {Object}
 */
export function withDynamicStayRating(stay) {
  if (!stay || typeof stay !== 'object') return stay;
  const { rating, reviewsCount } = computeDynamicStayRating(stay.reviews);
  return {
    ...stay,
    rating,
    reviewsCount,
  };
}
