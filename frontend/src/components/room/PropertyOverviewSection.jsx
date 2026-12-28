import { useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { Utensils } from 'lucide-react';
import { InstantDialog } from '../common/InstantDialog';
import { WishlistHeartButton } from '../common/WishlistHeartButton';
import { WingedRatingBadge } from '../common/WingedRatingBadge';
import { motion, AnimatePresence } from 'framer-motion';
import { PropertyRoomCategoriesCard } from './PropertyRoomCategoriesCard';
import { normalizeReviewStarRating } from '../../utils/ratingUtils';
import { resolveGenderPolicy } from '../../utils/genderUtils';
import { getSafeImgSrc } from '../../utils/imageUtils';

/**
 * Component-level Center/Mid Panel for Property Detail Page:
 * Renders the Property Header, Location, Facilities, Rules & Restrictions,
 * Overview & Description, Host Details, and Guest Reviews tabs.
 * Styled matching Pic 2 (Host Growth Suite) aesthetics:
 * - Unified container with backdrop-blur, subtle border, and deep shadows
 * - Typography: bold high-contrast headings, slate-600/300 subheadings, labels
 * - Circular badge checkmarks for facilities and trust items
 * - Embedded right pricing & room selection card
 */
export function PropertyOverviewSection({
 stay,
 activeCenterTab = 'property',
 reviews = [],
 currentRating = null,
 googleMapsUrl,
 user,
 onAddReview,
 onDeleteReview,
 deletingReviewId = null,
 newRating = 5,
 setNewRating,
 newReviewText = '',
 setNewReviewText,
 submittingReview = false,
 selectedRateIdx = 0,
 onSelectRateIdx,
 onNavigateToRooms,
 isSaved = false,
 onToggleSave,
}) {
 const propertyTitle = stay?.propertyName || stay?.title || 'Stay Property';

 // Resolve host data whether hostId is populated as an object or flattened into stay
 const hostData = useMemo(() => {
 if (typeof stay?.hostId === 'object' && stay?.hostId !== null) {
 return stay.hostId;
 }
 return stay?.host || stay || {};
 }, [stay]);

 const hostName = hostData.name || stay?.hostName || stay?.name || 'Host';
 const hostEmail = hostData.email || stay?.hostEmail || stay?.email;
 const hostPhone = hostData.phone || stay?.hostPhone || stay?.phone;
 const hostAvatar = hostData.avatar || stay?.avatar;
 const hostBio = hostData.bio || stay?.bio || stay?.description;
 const hostJoined = hostData.joinedDate || hostData.createdAt || stay?.hostJoined || stay?.joinedDate || stay?.createdAt;

  const formattedJoinedDate = useMemo(() => {
    if (!hostJoined) return null;
    const d = new Date(hostJoined);
    if (isNaN(d.getTime())) return null;
    return d.toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    });
  }, [hostJoined]);

  const formattedAvgResponse = useMemo(() => {
    const ms = stay?.hostAvgResponseMs;
    const count = Number(stay?.hostResponseCount || 0);
    if (typeof ms !== 'number' || !Number.isFinite(ms) || ms < 0 || count <= 0) {
      return 'New Host';
    }
    if (ms < 60_000) return '< 1 min';
    const mins = Math.round(ms / 60_000);
    if (mins < 60) return `~${mins} ${mins === 1 ? 'min' : 'mins'}`;
    const hrs = Math.round(ms / 3_600_000);
    if (hrs < 24) return `~${hrs} ${hrs === 1 ? 'hr' : 'hrs'}`;
    const days = Math.round(ms / 86_400_000);
    return `~${days} ${days === 1 ? 'day' : 'days'}`;
  }, [stay?.hostAvgResponseMs, stay?.hostResponseCount]);

 // Exact Host Facilities / Amenities
 const actualAmenities = (Array.isArray(stay?.facilities) && stay.facilities.length > 0)
 ? stay.facilities
 : (Array.isArray(stay?.amenities) && stay.amenities.length > 0
 ? stay.amenities
 : (Array.isArray(stay?.tags) && stay.tags.length > 0 ? stay.tags : []));

 // House Rules & Restrictions (strictly host manual rules)
 const houseRules = Array.isArray(stay?.rules) && stay.rules.length > 0
 ? stay.rules
 : Array.isArray(stay?.houseRules) && stay.houseRules.length > 0
 ? stay.houseRules
 : Array.isArray(stay?.restrictions) && stay.restrictions.length > 0
 ? stay.restrictions
 : [];

 // Check if logged in user has already submitted feedback
 const currentUserReview = useMemo(() => {
 if (!user || !Array.isArray(reviews)) return null;
 const uEmail = (user.email || '').toLowerCase().trim();
 const uId = String(user._id || '');
 const uName = (user.name || '').toLowerCase().trim();

 return reviews.find((rev) => {
 const revUserId = String(rev.userId?._id || rev.userId || rev.user?._id || rev.user || '');
 if (uId && revUserId && revUserId === uId) return true;
 if (rev.userEmail && rev.userEmail.toLowerCase().trim() === uEmail) return true;
 if (rev.author && uName && rev.author.toLowerCase().trim() === uName) return true;
 return false;
 });
 }, [user, reviews]);

 // Sort reviews so logged-in user's review is ALWAYS at the top
 const sortedReviews = useMemo(() => {
 if (!Array.isArray(reviews) || reviews.length === 0) return [];
 if (!user) return reviews;

 const uEmail = (user.email || '').toLowerCase().trim();
 const uId = String(user._id || '');
 const uName = (user.name || '').toLowerCase().trim();

 return [...reviews].sort((a, b) => {
 const aUserId = String(a.userId?._id || a.userId || a.user?._id || a.user || '');
 const bUserId = String(b.userId?._id || b.userId || b.user?._id || b.user || '');

 const aIsUser = Boolean(
 (uId && aUserId && aUserId === uId) ||
 (a.userEmail && uEmail && a.userEmail.toLowerCase().trim() === uEmail) ||
 (a.author && uName && a.author.toLowerCase().trim() === uName)
 );
 const bIsUser = Boolean(
 (uId && bUserId && bUserId === uId) ||
 (b.userEmail && uEmail && b.userEmail.toLowerCase().trim() === uEmail) ||
 (b.author && uName && b.author.toLowerCase().trim() === uName)
 );

 if (aIsUser && !bIsUser) return -1;
 if (!aIsUser && bIsUser) return 1;
 return 0;
 });
 }, [reviews, user]);

 return (
 <div className={`${activeCenterTab === 'property' ? 'lg:col-span-8' : 'w-full'} space-y-4 p-0 sm:p-1.5 select-text w-full`}>
 <AnimatePresence mode="wait">
 <motion.div
 key={activeCenterTab}
 initial={{ opacity: 0, y: 8 }}
 animate={{ opacity: 1, y: 0 }}
 exit={{ opacity: 0, y: -8 }}
 transition={{ duration: 0.22, ease: 'easeOut' }}
 >
 {activeCenterTab === 'property' && (
   <div
     aria-hidden="true"
     className="sm:hidden pointer-events-none relative w-full -mt-28 h-28 bg-gradient-to-t from-black/75 via-black/35 to-transparent z-0"
   />
 )}
 {/* Main Unified Container */}
 <div className={`w-full min-h-[calc(100vh-280px)] px-4 pt-6 sm:p-8 lg:p-10 relative overflow-hidden transition-colors duration-300 ${
 activeCenterTab === 'host' || activeCenterTab === 'reviews'
 ? 'pb-6 bg-white rounded-2xl sm:rounded-3xl border border-slate-200/90 shadow-xs sm:shadow-xl'
 : 'pb-28 sm:pb-8 lg:pb-10 bg-white rounded-t-[32px] sm:rounded-3xl -mt-9 sm:mt-0 z-10 border-0 sm:border sm:border-slate-200 shadow-[0_-10px_28px_rgba(0,0,0,0.16)] sm:shadow-2xl'
 }`}>
 {/* TAB 1: PROPERTY DETAILS VIEW */}
 {activeCenterTab === 'property' && (
 <>
 <div className="sm:hidden flex justify-center -mt-3 mb-3.5" aria-hidden="true">
   <span className="w-11 h-1.5 rounded-full bg-slate-300/90" />
 </div>
 {stay?.instagramVideoUrl && (
   <div className="sm:hidden flex justify-center mb-4">
     <a
       href={stay.instagramVideoUrl}
       target="_blank"
       rel="noreferrer"
       className="inline-flex items-center justify-center gap-2 min-h-[42px] py-2 px-5.5 rounded-full bg-[#1f1b16] hover:opacity-90 text-white text-sm font-bold tracking-tight transition-all cursor-pointer shadow-md active:scale-95 select-none"
     >
       <svg className="w-4 h-4 fill-current shrink-0" viewBox="0 0 24 24">
         <polygon points="5 3 19 12 5 21 5 3" />
       </svg>
       <span>Watch Video</span>
     </a>
   </div>
 )}
 <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start w-full">
 {/* Left Side: Explainer & Property Details (Pic 2 Left Side) */}
 <div className="lg:col-span-7 space-y-3.5 sm:space-y-4 text-left">
 {/* Top: Stay Title with Wishlist button on rightmost side */}
 <div className="flex items-center justify-between gap-3 sm:gap-4">
 <h1 className="text-4xl sm:text-5xl md:text-6xl font-black tracking-tight leading-[1.02] text-[#2A160D] drop-shadow-xs">
 {propertyTitle}
 </h1>

          {onToggleSave && (
            <WishlistHeartButton
              isSaved={isSaved}
              onToggle={onToggleSave}
              className="ml-auto w-[42px] h-[42px] sm:w-[46px] sm:h-[46px] rounded-full bg-white hover:bg-rose-50/70 border border-[#FF385C]/80 shadow-xs shrink-0"
              iconClassName="w-5 h-5 sm:w-5.5 sm:h-5.5"
              unsavedIconClassName="text-[#FF385C]"
            />
          )}
 </div>

 {/* Location / Address at bottom of name (Bigger text size) */}
 {(stay?.address || stay?.roadArea || stay?.location || stay?.city) && (
 <p className="text-[15px] sm:text-base md:text-lg font-medium text-slate-700 leading-relaxed capitalize">
 {stay.address || `${stay.roadArea || ''}, ${stay.city || stay.location || ''}, ${stay.state || ''} - ${stay.pincode || ''}` || stay.location || stay.city}
 </p>
 )}

 {/* Category and Gender as clean typography (no background, no border) */}
          {((stay?.type || stay?.category) || stay?.genderType) && (
            <div className="flex items-center gap-2.5 sm:gap-3 flex-wrap">
              {(stay?.type || stay?.category) && (
                <span className="text-[15px] sm:text-base font-bold text-slate-900 select-none">
                  {stay.type || stay.category}
                </span>
              )}
              {(stay?.type || stay?.category) && stay?.genderType && (
                <span className="text-slate-300 font-bold select-none">•</span>
              )}
              {stay?.genderType && (() => {
                const { category, label } = resolveGenderPolicy(stay.genderType);
                return (
                  <span className={`text-[15px] sm:text-base font-bold select-none ${
                    category === 'male'
                      ? 'text-blue-600'
                      : category === 'female'
                      ? 'text-rose-600'
                      : 'text-emerald-700'
                  }`}>
                    {label}
                  </span>
                );
              })()}
            </div>
          )}

          <PropertyChecks
            facilities={actualAmenities}
            rules={houseRules}
            foodIncluded={Boolean(stay?.foodIncluded)}
            foodPlans={Array.isArray(stay?.foodPlans) ? stay.foodPlans : []}
            foodMenuPhoto={stay?.foodMenuPhoto || ''}
            foodMenuPhotos={Array.isArray(stay?.foodMenuPhotos) ? stay.foodMenuPhotos : []}
            googleMapsUrl={googleMapsUrl}
          />

          {/* Avg Response, Winged Rating & Reviews */}
          <div className="grid grid-cols-[1fr_auto_1fr] items-end gap-1.5 sm:gap-2 pt-1 w-full">
            <div className="justify-self-start flex flex-col items-center justify-center py-1.5 text-center">
              <span className="text-[13px] sm:text-sm font-extrabold text-slate-900 leading-none truncate max-w-full">
                {formattedAvgResponse}
              </span>
              <span className="text-[11px] sm:text-xs font-semibold text-slate-500 leading-tight mt-0.5">
                Response
              </span>
            </div>

            <div className="justify-self-center flex items-end justify-center shrink-0">
              <WingedRatingBadge rating={currentRating} />
            </div>

            <div className="justify-self-end flex flex-col items-center justify-center py-1.5 text-center">
              <span className="text-[13px] sm:text-sm font-extrabold text-slate-900 leading-none">
                {Array.isArray(reviews) ? reviews.length : 0}
              </span>
              <span className="text-[11px] sm:text-xs font-semibold text-slate-500 leading-tight mt-0.5">
                Reviews
              </span>
            </div>
          </div>
        </div>

        {/* Right Side: Embedded Price Option Card (Pic 2 Right Side) */}
 <div className="lg:col-span-5 w-full">
 <PropertyRoomCategoriesCard
 stay={stay}
 selectedRateIdx={selectedRateIdx}
 onSelectRateIdx={onSelectRateIdx}
 onNavigateToRooms={onNavigateToRooms}
 />
 </div>
 </div>
 </>
 )}

 {/* TAB 2: HOST DETAILS VIEW (Directly visible without any requirement) */}
        {activeCenterTab === 'host' && (
          <div className="w-full">
            <div className="space-y-4 sm:space-y-5 max-w-xl mx-auto py-2">
              {/* Host Profile Header Card */}
              <div className="p-6 sm:p-7 rounded-3xl bg-slate-50/70 border border-slate-200/90 shadow-2xs">
                <div className="flex flex-col sm:flex-row items-center sm:items-start justify-between gap-5 text-center sm:text-left">
                  <div className="flex flex-col sm:flex-row items-center sm:items-start gap-4 sm:gap-5">
                    {/* Avatar */}
                    <div className="relative shrink-0">
                      <div className="w-20 h-20 sm:w-22 sm:h-22 rounded-full p-1 bg-white border border-slate-200 shadow-sm flex items-center justify-center overflow-hidden">
                        {hostAvatar && (typeof hostAvatar === 'string' && (hostAvatar.startsWith('http') || hostAvatar.startsWith('data:') || hostAvatar.startsWith('/'))) ? (
                          <img decoding="async" loading="lazy" src={hostAvatar} alt={hostName} className="w-full h-full object-cover rounded-full" />
                        ) : (
                          <div className="w-full h-full rounded-full bg-gradient-to-br from-slate-900 via-slate-800 to-slate-950 text-white font-black text-2xl sm:text-3xl flex items-center justify-center tracking-wider shadow-inner">
                            {hostAvatar || (hostName ? hostName.slice(0, 2).toUpperCase() : 'H')}
                          </div>
                        )}
                      </div>
                      {/* Active Status Dot */}
                      <span
                        className="absolute bottom-0.5 right-0.5 w-4.5 h-4.5 rounded-full bg-emerald-500 ring-3 ring-white shadow-xs"
                        title="Verified Active Host"
                      />
                    </div>

                    {/* Info & Badges */}
                    <div className="space-y-2">
                      <div>
                        <span className="text-[13px] sm:text-[14px] font-bold uppercase tracking-wider text-slate-400">
                          Host Profile
                        </span>
                        <h3 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight mt-0.5">
                          {hostName}
                        </h3>
                      </div>

                      <div className="flex items-center justify-center sm:justify-start gap-2 flex-wrap pt-0.5">
                        <span className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-[13px] sm:text-[14px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200/80 shadow-2xs">
                          <svg className="w-4 h-4 text-emerald-600 shrink-0" viewBox="0 0 24 24" fill="currentColor">
                            <path fillRule="evenodd" d="M8.603 3.799A4.49 4.49 0 0112 2.25c1.357 0 2.573.6 3.397 1.549a4.49 4.49 0 013.498 1.307 4.491 4.491 0 011.307 3.497A4.49 4.49 0 0121.75 12a4.49 4.49 0 01-1.549 3.397 4.491 4.491 0 01-1.307 3.497 4.491 4.491 0 01-3.497 1.307A4.49 4.49 0 0112 21.75a4.49 4.49 0 01-3.397-1.549 4.49 4.49 0 01-3.498-1.306 4.491 4.491 0 01-1.307-3.498A4.49 4.49 0 012.25 12c0-1.357.6-2.573 1.549-3.397a4.49 4.49 0 011.307-3.497 4.49 4.49 0 013.497-1.307zm7.007 6.387a.75.75 0 10-1.22-.872l-3.236 4.53L9.53 12.22a.75.75 0 00-1.06 1.06l2.25 2.25a.75.75 0 001.14-.094l3.75-5.25z" clipRule="evenodd" />
                          </svg>
                          Verified Host
                        </span>

                        {formattedJoinedDate && (
                          <span className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-[13px] sm:text-[14px] font-semibold text-slate-600 bg-white border border-slate-200/90 shadow-2xs">
                            <svg className="w-4 h-4 text-slate-400 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                              <rect x="3" y="4" width="18" height="18" rx="2" ry="2"/>
                              <line x1="16" y1="2" x2="16" y2="6"/>
                              <line x1="8" y1="2" x2="8" y2="6"/>
                              <line x1="3" y1="10" x2="21" y2="10"/>
                            </svg>
                            <span>Joined on {formattedJoinedDate}</span>
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Trust Highlights Grid */}
              <div className="grid grid-cols-2 gap-3.5">
                <div className="p-4 sm:p-5 rounded-2xl bg-white border border-slate-200/90 shadow-2xs flex flex-col items-center sm:items-start text-center sm:text-left gap-1.5">
                  <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-200/60 flex items-center justify-center shrink-0">
                    <svg className="w-5 h-5 text-emerald-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
                      <polyline points="9 12 11 14 15 10"/>
                    </svg>
                  </div>
                  <div className="mt-1">
                    <div className="text-[16px] sm:text-[17px] font-extrabold text-slate-900 leading-snug">100% Verified</div>
                    <div className="text-[13px] sm:text-[14px] font-medium text-slate-500 mt-0.5">Government ID & Identity</div>
                  </div>
                </div>

                <div className="p-4 sm:p-5 rounded-2xl bg-white border border-slate-200/90 shadow-2xs flex flex-col items-center sm:items-start text-center sm:text-left gap-1.5">
                  <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-xl bg-amber-50 text-amber-600 border border-amber-200/60 flex items-center justify-center shrink-0">
                    <svg className="w-5 h-5 text-amber-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>
                    </svg>
                  </div>
                  <div className="mt-1">
                    <div className="text-[16px] sm:text-[17px] font-extrabold text-slate-900 leading-snug">Fast Response</div>
                    <div className="text-[13px] sm:text-[14px] font-medium text-slate-500 mt-0.5">Replies within an hour</div>
                  </div>
                </div>
              </div>

              {/* Host Note / Bio */}
              {hostBio && (
                <div className="p-5 sm:p-6 rounded-2xl bg-slate-50/70 border border-slate-200/90 shadow-2xs space-y-2.5">
                  <div className="flex items-center gap-2 text-slate-500">
                    <svg className="w-4.5 h-4.5 text-slate-500 shrink-0" viewBox="0 0 24 24" fill="currentColor">
                      <path d="M14.017 21v-7.391c0-5.704 3.731-9.57 8.983-10.609l.995 2.151c-2.432.917-3.995 3.638-3.995 5.849h4v10h-9.983zm-14.017 0v-7.391c0-5.704 3.748-9.57 9-10.609l.996 2.151c-2.433.917-3.996 3.638-3.996 5.849h3.983v10h-9.983z" />
                    </svg>
                    <span className="text-[13px] sm:text-[14px] font-bold uppercase tracking-wider text-slate-500">Host Note</span>
                  </div>
                  <p className="text-[15px] sm:text-[16px] text-slate-800 leading-relaxed font-medium pl-3.5 border-l-2 border-slate-300">
                    "{hostBio}"
                  </p>
                </div>
              )}

              {/* Contact Details Card */}
              <div className="rounded-2xl bg-white border border-slate-200/90 shadow-2xs divide-y divide-slate-100 overflow-hidden">
                {/* Email Row */}
                <div className="p-4 sm:p-5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-11 h-11 rounded-xl bg-slate-100 text-slate-700 border border-slate-200/80 flex items-center justify-center shrink-0">
                      <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/>
                        <polyline points="22,6 12,13 2,6"/>
                      </svg>
                    </div>
                    <div className="min-w-0">
                      <span className="text-[12px] sm:text-[13px] font-bold uppercase tracking-wider text-slate-400 block">Host Email</span>
                      <span className="font-bold text-[15px] sm:text-[16px] text-slate-800 truncate block mt-0.5">
                        {hostEmail || 'Available on request'}
                      </span>
                    </div>
                  </div>
                  {hostEmail && (
                    <a
                      href={'mailto:' + hostEmail}
                      className="shrink-0 px-4 py-2 rounded-full text-[13px] sm:text-[14px] font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 border border-slate-200 transition-colors"
                    >
                      Email
                    </a>
                  )}
                </div>

                {/* Phone Row */}
                <div className="p-4 sm:p-5 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3.5 min-w-0">
                    <div className="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200/80 flex items-center justify-center shrink-0">
                      <svg className="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>
                      </svg>
                    </div>
                    <div className="min-w-0">
                      <span className="text-[12px] sm:text-[13px] font-bold uppercase tracking-wider text-slate-400 block">Host Phone</span>
                      <span className="font-bold text-[15px] sm:text-[16px] text-slate-800 truncate block mt-0.5">
                        {hostPhone || 'Available on request'}
                      </span>
                    </div>
                  </div>
                  {hostPhone && (
                    <a
                      href={'tel:' + hostPhone}
                      className="shrink-0 px-4 py-2 rounded-full text-[13px] sm:text-[14px] font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 transition-colors"
                    >
                      Call
                    </a>
                  )}
                </div>
              </div>

              {/* Primary Action: Full Width Call Host Button */}
              <div className="pt-2">
                {hostPhone ? (
                  <a
                    href={'tel:' + hostPhone}
                    className="w-full py-4 px-6 rounded-2xl bg-[#111827] hover:bg-[#1f2937] text-white font-extrabold text-[16px] sm:text-[18px] shadow-md hover:shadow-xl active:scale-[0.99] transition-all flex items-center justify-center gap-2.5 cursor-pointer border border-white/10"
                  >
                    <svg className="w-5 h-5 sm:w-5.5 sm:h-5.5 text-emerald-400" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/>
                    </svg>
                    <span>Call Host Directly</span>
                  </a>
                ) : (
                  <button
                    type="button"
                    disabled
                    className="w-full py-4 px-6 rounded-2xl bg-slate-100 text-slate-400 font-bold text-[16px] sm:text-[18px] cursor-not-allowed flex items-center justify-center gap-2 border border-slate-200"
                  >
                    <span>Call Host (Not Available)</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: REVIEWS VIEW (Standalone centered - Matches Pic 3) */}
        {activeCenterTab === 'reviews' && (
          <div className="w-full space-y-6 text-left max-w-3xl mx-auto py-2">
            {/* Header row with border bottom */}
            <div className="flex items-center justify-between pb-3.5 border-b border-slate-200/90">
              <h2 className="text-xl sm:text-2xl md:text-3xl font-black text-slate-900 tracking-tight">
                Guest Reviews ({reviews.length})
              </h2>
              {currentRating ? (
                <span className="text-[13px] sm:text-[14px] font-bold text-slate-800 px-3.5 py-1.5 rounded-full bg-slate-100 border border-slate-200 shadow-2xs">
                  ★ {currentRating} Overall
                </span>
              ) : (
                <span className="text-[13px] sm:text-[14px] font-semibold text-slate-500">
                  No ratings yet
                </span>
              )}
            </div>

            {/* Add Review Card */}
            <form
              onSubmit={onAddReview}
              className="space-y-4 p-5 sm:p-7 rounded-3xl bg-slate-50/80 border border-slate-200/90 shadow-2xs"
            >
              <div className="flex items-center justify-between">
                <span className="text-[16px] sm:text-[17px] font-bold text-slate-900">
                  Rate your experience
                </span>
                <div className="flex items-center gap-1 sm:gap-1.5">
                  {[1, 2, 3, 4, 5].map((star) => (
                    <button
                      key={star}
                      type="button"
                      onClick={() => setNewRating?.(star)}
                      className="p-1 transition-transform hover:scale-125 cursor-pointer text-amber-400 active:scale-95"
                      title={`Rate ${star} star${star > 1 ? 's' : ''}`}
                    >
                      <svg
                        className={`w-6 h-6 sm:w-7 sm:h-7 ${star <= newRating ? 'text-amber-400 fill-amber-400' : 'text-slate-300 fill-slate-300'} transition-colors`}
                        viewBox="0 0 20 20"
                      >
                        <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                      </svg>
                    </button>
                  ))}
                </div>
              </div>

              <textarea
                rows={4}
                value={newReviewText}
                onChange={(e) => setNewReviewText?.(e.target.value)}
                placeholder="Share details about your stay, facilities, and host hospitality..."
                className="w-full p-4 sm:p-5 rounded-2xl bg-white border border-slate-200/90 text-[15px] sm:text-[16px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-400/30 focus:border-slate-400 transition-all resize-none shadow-2xs"
              />

              <div className="flex justify-end pt-1">
                <button
                  type="submit"
                  disabled={submittingReview || !newReviewText.trim()}
                  className="px-7 py-3 rounded-2xl bg-[#111827] hover:bg-[#1f2937] text-white font-extrabold text-[15px] sm:text-[16px] shadow-md hover:shadow-xl disabled:opacity-50 transition-all cursor-pointer active:scale-95 border border-white/10"
                >
                  {submittingReview ? 'Submitting...' : 'Post Review'}
                </button>
              </div>
            </form>

            {/* Reviews List */}
            <div className="space-y-4 pt-2">
              {sortedReviews.length > 0 ? (
                <div className="space-y-4 max-h-[500px] overflow-y-auto pr-1 scrollbar-thin">
                  {sortedReviews.map((rev) => {
                    const revUserId = String(rev.userId?._id || rev.userId || rev.user?._id || rev.user || '');
                    const isMyRev = Boolean(
                      currentUserReview &&
                        ((rev._id && rev._id === currentUserReview._id) ||
                          (revUserId && user?._id && revUserId === String(user._id)) ||
                          (rev.userEmail && rev.userEmail === currentUserReview.userEmail))
                    );

                    return (
                      <div
                        key={rev._id}
                        className={`p-4.5 sm:p-5.5 rounded-2xl border transition-all ${
                          isMyRev
                            ? 'bg-emerald-50/60 border-emerald-500/30 shadow-xs'
                            : 'bg-slate-50/50 hover:bg-slate-50 border-slate-200/90 shadow-2xs'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2 mb-2.5">
                          <div className="flex items-center gap-2.5">
                            <span className="font-bold text-[15px] sm:text-[16px] text-slate-900">
                              {rev.author || rev.userName || 'Guest'}
                            </span>
                            {isMyRev && (
                              <span className="text-[11px] sm:text-[12px] font-bold px-2.5 py-0.5 rounded-full bg-[#0f766e] text-white shadow-2xs">
                                YOU
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2.5">
                            <div className="flex items-center text-amber-400 gap-0.5">
                              {[1, 2, 3, 4, 5].map((s) => (
                                <svg
                                  key={s}
                                  className={`w-4 h-4 sm:w-4.5 sm:h-4.5 ${s <= normalizeReviewStarRating(rev.rating) ? 'text-amber-400 fill-amber-400' : 'text-slate-200 fill-slate-200'}`}
                                  viewBox="0 0 20 20"
                                >
                                  <path d="M9.049 2.927c.3-.921 1.603-.921 1.902 0l1.07 3.292a1 1 0 00.95.69h3.462c.969 0 1.371 1.24.588 1.81l-2.8 2.034a1 1 0 00-.364 1.118l1.07 3.292c.3.921-.755 1.688-1.54 1.118l-2.8-2.034a1 1 0 00-1.175 0l-2.8 2.034c-.784.57-1.838-.197-1.539-1.118l1.07-3.292a1 1 0 00-.364-1.118L2.98 8.72c-.783-.57-.38-1.81.588-1.81h3.461a1 1 0 00.951-.69l1.07-3.292z" />
                                </svg>
                              ))}
                            </div>
                            <span className="text-[12px] sm:text-[13px] text-slate-400 font-medium">
                              {rev.date || (rev.createdAt ? new Date(rev.createdAt).toLocaleDateString() : 'Recently')}
                            </span>
                          </div>
                        </div>
                        <p className="text-[15px] sm:text-[16px] text-slate-700 font-normal leading-relaxed">
                          {rev.text || rev.comment}
                        </p>
                        {isMyRev && typeof onDeleteReview === 'function' && rev._id && (
                          <div className="flex justify-end pt-2.5">
                            <button
                              type="button"
                              disabled={deletingReviewId === rev._id}
                              onClick={() => onDeleteReview(rev._id)}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-600 text-xs font-bold transition-all active:scale-95 cursor-pointer disabled:opacity-50"
                            >
                              <svg className="w-3.5 h-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
                                <polyline points="3 6 5 6 21 6" />
                                <path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                                <path d="M10 11v6" />
                                <path d="M14 11v6" />
                                <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
                              </svg>
                              <span>{deletingReviewId === rev._id ? 'Deleting...' : 'Delete'}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p className="text-[15px] sm:text-[16px] text-slate-500 font-medium text-center py-10">
                  No guest reviews submitted yet.
                </p>
              )}
            </div>
          </div>
        )}
 </div>
 </motion.div>
 </AnimatePresence>
 </div>
 );
}

function PropertyChecks({
  facilities,
  rules,
  foodIncluded = false,
  foodPlans = [],
  foodMenuPhoto = '',
  foodMenuPhotos = [],
  googleMapsUrl,
}) {
  const [activeModalTab, setActiveModalTab] = useState(null);
  const [showFoodLightbox, setShowFoodLightbox] = useState(false);
  const [activeFoodPicIdx, setActiveFoodPicIdx] = useState(0);
  const close = () => setActiveModalTab(null);
  const isRules = activeModalTab === 'rules';
  const isFood = activeModalTab === 'food';
  const title = isFood ? (foodPlans.length > 0 ? 'Food Pricing & Menu' : 'Food Menu') : (isRules ? 'Rules' : 'Facilities');
  const items = isRules ? rules : facilities;
  const resolvedMenuPhotos =
    Array.isArray(foodMenuPhotos) && foodMenuPhotos.length > 0
      ? foodMenuPhotos.filter(Boolean)
      : (foodMenuPhoto ? [foodMenuPhoto] : []);
  const hasFoodDetails = Boolean(foodIncluded) && (foodPlans.length > 0 || resolvedMenuPhotos.length > 0);

  return (
    <>
      <div className="flex items-center gap-1.5 sm:gap-3 pt-2.5 flex-nowrap">
        {hasFoodDetails && (
          <button
            type="button"
            aria-haspopup="dialog"
            onClick={() => {
              if (foodPlans.length === 0 && resolvedMenuPhotos.length > 0) {
                setActiveFoodPicIdx(0);
                setShowFoodLightbox(true);
              } else {
                setActiveModalTab('food');
              }
            }}
            className="group relative inline-flex items-center gap-1 sm:gap-2 h-[34px] sm:h-[40px] px-2.5 sm:px-4 rounded-full bg-white hover:bg-emerald-50/60 text-slate-900 border border-emerald-600/80 hover:border-emerald-600 font-bold text-[11.5px] sm:text-[14px] whitespace-nowrap touch-manipulation transition-colors cursor-pointer shadow-xs hover:shadow-sm active:scale-95 select-none shrink-0"
          >
            <span aria-hidden="true" className="absolute inset-0 rounded-full overflow-hidden pointer-events-none">
              <span className="button-flash-sweep pointer-events-none" />
            </span>
            <Utensils className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-600 shrink-0 relative z-10" />
            <span className="relative z-10">Food</span>
            {foodPlans.length > 0 && (
              <span className="absolute -top-2 -right-1.5 z-20 min-w-[18px] sm:min-w-[20px] h-[18px] sm:h-[20px] px-1 sm:px-1.5 rounded-full bg-emerald-600 text-white text-[10px] sm:text-[11px] font-extrabold leading-none border-2 border-white shadow-xs inline-flex items-center justify-center">
                {foodPlans.length}
              </span>
            )}
          </button>
        )}

        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => setActiveModalTab('facilities')}
          className="group relative inline-flex items-center gap-1 sm:gap-2 h-[34px] sm:h-[40px] px-2.5 sm:px-4 rounded-full bg-white hover:bg-emerald-50/60 text-slate-900 border border-emerald-600/80 hover:border-emerald-600 font-bold text-[11.5px] sm:text-[14px] whitespace-nowrap touch-manipulation transition-colors cursor-pointer shadow-xs hover:shadow-sm active:scale-95 select-none shrink-0"
        >
          {/* Premium flash type sweep line passing from left to right */}
          <span aria-hidden="true" className="absolute inset-0 rounded-full overflow-hidden pointer-events-none">
            <span className="button-flash-sweep pointer-events-none" />
          </span>

          <svg className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-emerald-600 transition-colors duration-200 shrink-0 relative z-10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="9" />
            <path d="m9 12 2 2 4-4" />
          </svg>
          <span className="relative z-10">Facilities</span>
          <span className="absolute -top-2 -right-1.5 z-20 min-w-[18px] sm:min-w-[20px] h-[18px] sm:h-[20px] px-1 sm:px-1.5 rounded-full bg-emerald-600 text-white text-[10px] sm:text-[11px] font-extrabold leading-none border-2 border-white shadow-xs inline-flex items-center justify-center">
            {facilities.length}
          </span>
        </button>

        <button
          type="button"
          aria-haspopup="dialog"
          onClick={() => setActiveModalTab('rules')}
          className="group relative inline-flex items-center gap-1 sm:gap-2 h-[34px] sm:h-[40px] px-2.5 sm:px-4 rounded-full bg-white hover:bg-indigo-50/60 text-slate-900 border border-indigo-600/80 hover:border-indigo-600 font-bold text-[11.5px] sm:text-[14px] whitespace-nowrap touch-manipulation transition-colors cursor-pointer shadow-xs hover:shadow-sm active:scale-95 select-none shrink-0"
        >
          {/* Premium flash type sweep line passing from left to right */}
          <span aria-hidden="true" className="absolute inset-0 rounded-full overflow-hidden pointer-events-none">
            <span className="button-flash-sweep pointer-events-none" />
          </span>

          <svg className="w-3.5 h-3.5 sm:w-4 sm:h-4 text-indigo-600 transition-colors duration-200 shrink-0 relative z-10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
            <polyline points="14 2 14 8 20 8" />
            <line x1="16" y1="13" x2="8" y2="13" />
            <line x1="16" y1="17" x2="8" y2="17" />
          </svg>
          <span className="relative z-10">Rules</span>
          <span className="absolute -top-2 -right-1.5 z-20 min-w-[18px] sm:min-w-[20px] h-[18px] sm:h-[20px] px-1 sm:px-1.5 rounded-full bg-indigo-600 text-white text-[10px] sm:text-[11px] font-extrabold leading-none border-2 border-white shadow-xs inline-flex items-center justify-center">
            {rules.length}
          </span>
        </button>

        {googleMapsUrl && (
          <a
            href={googleMapsUrl}
            target="_blank"
            rel="noreferrer"
            className="apple-liquid-nav liquid-gray-border ml-auto inline-flex items-center gap-1 sm:gap-1.5 h-[34px] sm:h-[40px] px-2.5 sm:px-4 rounded-full text-slate-800 hover:text-slate-950 shadow-xs cursor-pointer shrink-0 select-none active:scale-95 transition-all duration-200 whitespace-nowrap"
            title="Open location on Google Maps"
          >
            <svg className="w-3.5 h-3.5 sm:w-4.5 sm:h-4.5 shrink-0" viewBox="0 0 24 24" fill="none">
              <path d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z" fill="url(#gmaps-pin-grad)" />
              <circle cx="12" cy="9" r="2.8" fill="#FFFFFF" />
              <circle cx="12" cy="9" r="1.6" fill="#1A73E8" />
              <defs>
                <linearGradient id="gmaps-pin-grad" x1="5" y1="2" x2="19" y2="22" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#EA4335" />
                  <stop offset="35%" stopColor="#FBBC04" />
                  <stop offset="68%" stopColor="#34A853" />
                  <stop offset="100%" stopColor="#4285F4" />
                </linearGradient>
              </defs>
            </svg>
            <span className="text-[11.5px] sm:text-[14px] font-bold tracking-tight text-slate-800">
              Location
            </span>
          </a>
        )}
      </div>
      {activeModalTab && (
        <InstantDialog
          label={title}
          onDismiss={close}
          className="w-[calc(100vw-20px)] sm:w-[calc(100vw-2.5rem)] sm:max-w-xl md:max-w-2xl"
          backdrop="backdrop:bg-[#121418]/60 backdrop:backdrop-blur-xs"
        >
          <div className="flex flex-col bg-white border border-slate-200/90 shadow-[0_20px_50px_rgba(0,0,0,0.25)] max-h-[calc(100dvh-28px)] sm:max-h-[85vh] select-none rounded-[28px] sm:rounded-[32px] overflow-hidden">
            <div className="relative flex items-center justify-center px-12 sm:px-14 py-3.5 sm:py-4 border-b border-slate-100 shrink-0 bg-white">
              <h2 className="text-[20px] sm:text-[22px] font-bold text-[#1f1b16] tracking-tight leading-none text-center">
                {title}
              </h2>
              <button
                type="button"
                onClick={close}
                aria-label="Close"
                className="absolute right-3.5 sm:right-4 top-1/2 -translate-y-1/2 w-8 h-8 sm:w-9 sm:h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 hover:text-slate-900 flex items-center justify-center transition-all active:scale-95 cursor-pointer"
              >
                <svg className="w-4 h-4 sm:w-[18px] sm:h-[18px]" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="18" y1="6" x2="6" y2="18" />
                  <line x1="6" y1="6" x2="18" y2="18" />
                </svg>
              </button>
            </div>

            <div className="overflow-y-auto overscroll-contain p-3.5 space-y-2.5 flex-1 bg-white">
              {isFood ? (
                <div className="space-y-3.5">
                  {resolvedMenuPhotos.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        {resolvedMenuPhotos.length > 1 ? `Menu Photos (${resolvedMenuPhotos.length})` : 'Menu Photo'}
                      </p>
                      <div className={resolvedMenuPhotos.length > 1 ? 'grid grid-cols-1 sm:grid-cols-2 gap-2.5' : ''}>
                        {resolvedMenuPhotos.map((photoUrl, idx) => (
                          <button
                            key={idx}
                            type="button"
                            onClick={() => {
                              setActiveFoodPicIdx(idx);
                              setShowFoodLightbox(true);
                            }}
                            className="block w-full rounded-2xl overflow-hidden border border-slate-200 bg-slate-50 cursor-pointer"
                          >
                            <img
                              src={photoUrl}
                              alt={`Food Menu ${idx + 1}`}
                              className={`w-full ${
                                resolvedMenuPhotos.length > 1 || foodPlans.length > 0
                                  ? 'max-h-64'
                                  : 'max-h-[65vh]'
                              } object-contain bg-slate-50`}
                            />
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {foodPlans.length > 0 && (
                    <div className="space-y-2">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500">
                        Meal Pricing Plans
                      </p>
                      {foodPlans.map((fp, idx) => (
                        <div
                          key={idx}
                          className="flex items-center justify-between gap-3 p-3 sm:p-3.5 bg-white border border-slate-200 rounded-xl shadow-2xs"
                        >
                          <div className="flex items-center gap-2.5">
                            <span className="font-semibold text-xs sm:text-sm text-slate-400">
                              {idx + 1}.
                            </span>
                            <span className="text-[13px] sm:text-[14px] font-bold text-[#1f1b16]">
                              {fp.times}
                            </span>
                          </div>
                          <span className="text-[14px] sm:text-[15px] font-extrabold text-emerald-700">
                            ₹{Number(fp.price || 0).toLocaleString('en-IN')}
                            <span className="text-xs font-semibold text-slate-500">/month</span>
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ) : items.length ? items.map((item, idx) => (
                <div
                  key={idx}
                  className="flex items-center gap-3 p-3 sm:p-3.5 bg-white border border-slate-200 rounded-xl hover:border-slate-300 transition-colors shadow-2xs"
                >
                  <span className="font-semibold text-xs sm:text-sm text-slate-400 shrink-0 min-w-5">
                    {idx + 1}.
                  </span>
                  <span className="text-[13px] sm:text-[14px] font-semibold text-[#1f1b16] leading-snug tracking-tight">
                    {item}
                  </span>
                </div>
              )) : (
                <div className="py-8 text-center text-slate-400 text-xs sm:text-sm font-medium">
                  {isRules
                    ? 'No specific rules specified by host. General stay guidelines apply.'
                    : 'No specific facilities listed by host.'}
                </div>
              )}
            </div>
          </div>
        </InstantDialog>
      )}

      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {showFoodLightbox && resolvedMenuPhotos.length > 0 && (
              <motion.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.18 }}
                className="fixed inset-0 z-[99999] bg-[#121418] flex flex-col justify-between p-3 sm:p-6 select-none overflow-hidden cursor-pointer"
                onClick={() => setShowFoodLightbox(false)}
              >
                {/* Top Bar */}
                <div className="w-full max-w-7xl mx-auto flex items-center justify-between px-2 pt-1 z-30">
                  <div className="flex items-center gap-2">
                    <span className="px-4 py-1.5 rounded-full bg-white/10 backdrop-blur-md border border-white/15 text-white font-bold text-xs sm:text-sm tracking-wide shadow-md">
                      Food Menu
                    </span>
                    <span className="px-3.5 py-1.5 rounded-full bg-white/10 backdrop-blur-md border border-white/15 text-white/90 font-semibold text-xs sm:text-sm tracking-wide shadow-md">
                      {activeFoodPicIdx + 1} / {resolvedMenuPhotos.length}
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowFoodLightbox(false);
                    }}
                    className="w-12 h-12 min-w-[48px] min-h-[48px] rounded-full bg-white/15 hover:bg-white/25 active:scale-95 text-white flex items-center justify-center border border-white/20 transition-all cursor-pointer shadow-md select-none"
                    aria-label="Close food menu viewer"
                  >
                    <svg className="w-6 h-6 text-white stroke-[2.2]" viewBox="0 0 24 24" fill="none" stroke="currentColor">
                      <line x1="18" y1="6" x2="6" y2="18" strokeLinecap="round" strokeLinejoin="round" />
                      <line x1="6" y1="6" x2="18" y2="18" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </button>
                </div>

                {/* Main Stage Image */}
                <div className="flex-1 flex items-center justify-center p-2 sm:p-4 min-h-0 z-20">
                  <AnimatePresence mode="wait">
                    <motion.img
                      key={`${activeFoodPicIdx}-${resolvedMenuPhotos[activeFoodPicIdx]}`}
                      src={getSafeImgSrc(resolvedMenuPhotos[activeFoodPicIdx])}
                      alt={`Food Menu ${activeFoodPicIdx + 1}`}
                      initial={{ opacity: 0, scale: 0.96 }}
                      animate={{ opacity: 1, scale: 1 }}
                      exit={{ opacity: 0, scale: 0.96 }}
                      transition={{ duration: 0.15, ease: 'easeOut' }}
                      onClick={(e) => e.stopPropagation()}
                      className="max-h-[62vh] sm:max-h-[68vh] max-w-[92vw] object-contain rounded-2xl sm:rounded-3xl shadow-2xl border border-white/15 cursor-default bg-black/40"
                    />
                  </AnimatePresence>
                </div>

                {/* Bottom Thumbnail Strip */}
                {resolvedMenuPhotos.length > 1 && (
                  <div
                    className="w-full max-w-5xl mx-auto overflow-x-auto no-scrollbar py-3 sm:py-4 px-3 select-none z-30 flex justify-center"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <div className="flex items-center justify-center gap-2.5 sm:gap-3.5 min-w-max mx-auto snap-x">
                      {resolvedMenuPhotos.map((picUrl, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveFoodPicIdx(idx);
                          }}
                          className={`relative w-20 h-20 sm:w-24 sm:h-24 md:w-28 md:h-28 rounded-2xl overflow-hidden shrink-0 border-2 transition-all duration-200 cursor-pointer snap-start ${
                            idx === activeFoodPicIdx
                              ? 'border-2 border-white scale-105 shadow-2xl ring-2 ring-white/60'
                              : 'border border-white/20 opacity-60 hover:opacity-100 hover:border-white/50 hover:scale-100 shadow-md'
                          }`}
                        >
                          <img
                            decoding="async"
                            loading="lazy"
                            src={getSafeImgSrc(picUrl)}
                            alt={`Food Menu Thumbnail ${idx + 1}`}
                            className="w-full h-full object-cover rounded-2xl"
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </motion.div>
            )}
          </AnimatePresence>,
          document.body
        )}
    </>
  );
}

export default PropertyOverviewSection;
