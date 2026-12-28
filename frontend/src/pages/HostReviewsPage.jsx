import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { staysAPI } from '../services/api';
import { normalizeReviewStarRating } from '../utils/ratingUtils';
import { HostDashboardNavbar } from '../components/host/HostDashboardNavbar';

/**
 * Dedicated Host Reviews page showing all user-submitted reviews for a property
 * in a clean list format (user name, star rating, and review text), using the
 * same HostDashboardNavbar as HostDashboardPage.
 */
export function HostReviewsPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const stateData = location.state || {};
  const stayId = stateData.stayId || '';
  const [hostProperty, setHostProperty] = useState(stateData.hostProperty || null);
  const subscriptionInfo = stateData.subscriptionInfo || null;
  const [propertyName, setPropertyName] = useState(stateData.propertyName || 'Property');
  const [reviews, setReviews] = useState(() =>
    Array.isArray(stateData.reviews) ? stateData.reviews : []
  );
  const [loading, setLoading] = useState(() => !Array.isArray(stateData.reviews));

  useEffect(() => {
    if (!stayId) {
      setLoading(false);
      return;
    }
    let mounted = true;
    staysAPI
      .getStayById(stayId)
      .then((res) => {
        if (!mounted || !res) return;
        const stay = res.stay || res;
        setHostProperty((prev) => ({ ...(prev || {}), ...stay }));
        if (stay.propertyName || stay.title) {
          setPropertyName(stay.propertyName || stay.title);
        }
        if (Array.isArray(stay.reviews)) {
          setReviews(stay.reviews);
        }
      })
      .catch(() => {})
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [stayId]);

  const handleBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
    } else {
      navigate('/host/dashboard');
    }
  };

  const isApproved = Boolean(
    hostProperty &&
      hostProperty.isApproved !== false &&
      hostProperty.status !== 'Pending Approval'
  );

  return (
    <div className="min-h-screen w-full bg-[#ebedf0] host-page-scope font-body-md antialiased text-slate-800 relative flex flex-col">
      <HostDashboardNavbar
        activeTab="property"
        setActiveTab={(tab) => navigate(`/host/dashboard?tab=${tab}`)}
        isApproved={isApproved}
        onBack={handleBack}
        hostProperty={hostProperty}
        subscriptionInfo={subscriptionInfo}
        subscription={subscriptionInfo?.subscription || hostProperty?.subscription}
        hideBottomConsole
      />

      <div className="w-full max-w-2xl mx-auto pt-[86px] sm:pt-[100px] pb-12 sm:pb-16 px-4 flex-1">
        {/* Main Card */}
        <div className="rounded-[28px] bg-white border border-slate-200/90 shadow-sm overflow-hidden">
          {/* Heading */}
          <div className="px-5 sm:px-7 py-5 border-b border-slate-100 text-center relative">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight text-slate-900">
              Reviews
            </h1>
            <p className="text-sm font-medium text-slate-500 mt-1 truncate">
              {propertyName}
            </p>
            <span className="inline-block mt-2.5 px-3 py-1 rounded-full bg-slate-100 border border-slate-200/80 text-xs font-bold text-slate-700">
              {reviews.length} {reviews.length === 1 ? 'Review' : 'Reviews'}
            </span>
          </div>

          {/* Reviews List */}
          {loading ? (
            <div className="p-8 text-center text-sm font-medium text-slate-500">
              Loading reviews...
            </div>
          ) : reviews.length === 0 ? (
            <div className="p-10 text-center space-y-1.5">
              <p className="text-base font-bold text-slate-800">No reviews yet</p>
              <p className="text-sm text-slate-500">
                User reviews submitted for this property will appear here.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {reviews.map((rev, idx) => {
                const reviewerName =
                  rev.userName || rev.author || rev.fullName || rev.name || 'Guest User';
                const stars = normalizeReviewStarRating(rev.rating);
                const commentText = (rev.comment || rev.review || rev.text || '').trim();
                const rawDate = rev.createdAt || rev.date;
                const formattedDate = rawDate
                  ? (() => {
                      const d = new Date(rawDate);
                      return isNaN(d.getTime())
                        ? null
                        : d.toLocaleDateString('en-IN', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          });
                    })()
                  : null;

                return (
                  <li
                    key={rev._id || rev.id || idx}
                    className="px-5 sm:px-7 py-4 sm:py-5 space-y-2 hover:bg-slate-50/60 transition-colors"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[15px] sm:text-base font-bold text-slate-900 truncate">
                          {reviewerName}
                        </p>
                        {formattedDate && (
                          <p className="text-xs font-medium text-slate-400 mt-0.5">
                            {formattedDate}
                          </p>
                        )}
                      </div>

                      <div
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-amber-50 border border-amber-200/80 shrink-0"
                        aria-label={`${stars} out of 5 stars`}
                      >
                        <div className="flex items-center gap-0.5 text-amber-500 text-xs leading-none">
                          {[1, 2, 3, 4, 5].map((n) => (
                            <span
                              key={n}
                              className={n <= stars ? 'text-amber-500' : 'text-slate-300'}
                            >
                              ★
                            </span>
                          ))}
                        </div>
                        <span className="text-xs font-extrabold text-slate-800 ml-0.5 tabular-nums">
                          {stars > 0 ? stars.toFixed(1) : '—'}
                        </span>
                      </div>
                    </div>

                    {commentText ? (
                      <p className="text-sm sm:text-[15px] text-slate-700 leading-relaxed">
                        {commentText}
                      </p>
                    ) : (
                      <p className="text-xs italic text-slate-400">
                        No written review comment provided.
                      </p>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

export default HostReviewsPage;
