/**
 * Shared dynamic rating utilities so no page or component relies on hardcoded default ratings.
 */

/**
 * Extracts verified numeric ratings in [1, 5] from a reviews array.
 * Missing or invalid values are skipped instead of coerced to 5.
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
 * Normalizes a single review's star rating for display (returns 0 if invalid).
 * @param {number|string} rawRating
 * @returns {number}
 */
export function normalizeReviewStarRating(rawRating) {
  const num = Number(rawRating);
  if (!Number.isFinite(num) || num < 1 || num > 5) return 0;
  return Math.round(num);
}

/**
 * Dynamically computes stay rating metadata from its reviews (or compact summary fields when reviews are omitted).
 * Always marks a stay as new (`isNew: true`, `formatted: null`, `rating: 0`) if it has zero verified reviews.
 * @param {Object|Array} stayOrReviews
 * @param {Array|null} [reviewsOverride]
 * @returns {{ rating: number, formatted: string|null, numeric: number, reviewsCount: number, hasReviews: boolean, isNew: boolean }}
 */
export function computeStayRating(stayOrReviews, reviewsOverride = null) {
  const reviews = Array.isArray(reviewsOverride)
    ? reviewsOverride
    : Array.isArray(stayOrReviews)
    ? stayOrReviews
    : stayOrReviews?.reviews;

  if (Array.isArray(reviews)) {
    const validRatings = getValidReviewRatings(reviews);
    const reviewsCount = validRatings.length;
    if (reviewsCount === 0) {
      return {
        rating: 0,
        formatted: null,
        numeric: 0,
        reviewsCount: 0,
        hasReviews: false,
        isNew: true,
      };
    }

    const numeric = validRatings.reduce((acc, val) => acc + val, 0) / reviewsCount;
    return {
      rating: Number(numeric.toFixed(1)),
      formatted: numeric.toFixed(1),
      numeric,
      reviewsCount,
      hasReviews: true,
      isNew: false,
    };
  }

  // Summary fallback when `reviews` array was omitted (only valid when reviewsCount > 0)
  const reviewsCount = Number(stayOrReviews?.reviewsCount) || 0;
  const rawRating = Number(stayOrReviews?.rating);
  if (reviewsCount > 0 && Number.isFinite(rawRating) && rawRating >= 1 && rawRating <= 5) {
    return {
      rating: Number(rawRating.toFixed(1)),
      formatted: rawRating.toFixed(1),
      numeric: rawRating,
      reviewsCount,
      hasReviews: true,
      isNew: false,
    };
  }

  return {
    rating: 0,
    formatted: null,
    numeric: 0,
    reviewsCount: 0,
    hasReviews: false,
    isNew: true,
  };
}
