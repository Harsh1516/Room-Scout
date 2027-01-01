import mongoose from 'mongoose';
import { resolveSharedPin } from '../utils/mapLinkResolver.js';
import { v2 as cloudinary } from 'cloudinary';
import { Stay, computeLowestStartingPrice } from '../models/Stay.js';
import { Host } from '../models/Host.js';
import { Booking } from '../models/Booking.js';
import { University } from '../models/University.js';
import { PropertyManagerAssignment } from '../models/PropertyManagerAssignment.js';
import { isAdminUser, idsMatch, assertSelfHostOrAdmin } from '../middleware/authMiddleware.js';
import { uploadSecureImage, uploadRoomRatesMedia } from '../utils/imageSecurity.js';
import { sendPropertySubmissionToAdminEmail, sendManagerInviteEmail, getPublicClientBaseUrl } from '../services/emailService.js';
import {
  getBlockedNightlyBillingHostIds,
  hasUnpaidPastNightlyBill,
  isNightlyBillingPropertyType,
} from '../services/nightlyBillingService.js';
import { emitToAdmin, emitToGlobal, emitToStay } from '../services/socketService.js';
import { computeDynamicStayRating, withDynamicStayRating } from '../utils/ratingUtils.js';
import {
  getOrFetchCachedStay,
  invalidateStayCache,
} from '../utils/stayCache.js';
import {
  applyPublicManagerContact,
  getActiveManagerForStay,
  resolvePropertyAccess,
  getManagedStayIdsForCaller,
  recordAuditLog,
  generateInviteToken,
} from '../utils/propertyManagerService.js';

function escapeRegex(value) {
  return String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Computes and attaches each host's average online booking approval response time (in ms)
 * from real Booking timestamps (approvedAt - createdAt) in a single aggregation query.
 */
async function attachHostAvgResponseTimes(staysList) {
  const list = Array.isArray(staysList) ? staysList : [];
  if (list.length === 0) return list;

  const hostIds = [];
  const seen = new Set();
  for (const s of list) {
    const rawId = s?.hostId?._id || s?.hostId;
    if (!rawId) continue;
    const strId = String(rawId);
    if (!seen.has(strId) && mongoose.Types.ObjectId.isValid(strId)) {
      seen.add(strId);
      hostIds.push(new mongoose.Types.ObjectId(strId));
    }
  }

  if (hostIds.length === 0) return list;

  try {
    const stats = await Booking.aggregate([
      {
        $match: {
          hostId: { $in: hostIds },
          bookingSource: 'ONLINE',
          approvedAt: { $ne: null },
        },
      },
      {
        $project: {
          hostId: 1,
          diffMs: { $subtract: ['$approvedAt', '$createdAt'] },
        },
      },
      {
        $match: {
          diffMs: { $gte: 0, $lte: 7 * 24 * 60 * 60 * 1000 },
        },
      },
      {
        $group: {
          _id: '$hostId',
          avgResponseMs: { $avg: '$diffMs' },
          count: { $sum: 1 },
        },
      },
    ]);

    const statsMap = new Map(stats.map((row) => [String(row._id), row]));
    for (const s of list) {
      const strId = String(s?.hostId?._id || s?.hostId || '');
      const row = statsMap.get(strId);
      s.hostAvgResponseMs = row ? Math.round(row.avgResponseMs) : null;
      s.hostResponseCount = row ? row.count : 0;
    }
  } catch (err) {
    console.warn('Could not aggregate host response times:', err.message);
  }

  return list;
}

export const SUMMARY_STAY_PROJECTION = {
  _id: 1,
  title: 1,
  type: 1,
  genderType: 1,
  location: 1,
  city: 1,
  address: 1,
  price: 1,
  rateUnit: 1,
  rating: 1,
  reviewsCount: 1,
  'reviews.rating': 1,
  image: 1,
  images: { $slice: 1 },
  'roomRates.type': 1,
  'roomRates.price': 1,
  'roomRates.rateUnit': 1,
  createdAt: 1,
};

export const PUBLIC_LIST_EXCLUSION_PROJECTION =
  '-roomRates.photos -roomRates.images -upiSettings -revenueResetSettings -description -rules -reviews.comment -reviews.userAvatar';

export function formatPublicStayForList(stay, { summary = false } = {}) {
  const { reviews: _omitReviews, ...normalized } = withDynamicStayRating(stay);
  if (summary) {
    const coverImage = normalized.image || (Array.isArray(normalized.images) ? normalized.images[0] : '') || '';
    const { images: _omitImages, ...summaryFields } = normalized;
    return {
      ...summaryFields,
      image: coverImage,
    };
  }
  return normalized;
}

async function attachPublicManagerContactsToStays(stays = []) {
  if (!Array.isArray(stays) || stays.length === 0) return stays;
  const stayIds = stays.map((s) => s?._id).filter(Boolean);
  if (stayIds.length === 0) return stays;

  const activeManagers = await PropertyManagerAssignment.find({
    stayId: { $in: stayIds },
    status: 'ACTIVE',
  })
    .select('stayId status managerName managerPhone managerEmail')
    .lean();

  const managerByStayId = new Map(
    activeManagers.map((m) => [String(m.stayId), m])
  );

  for (let i = 0; i < stays.length; i += 1) {
    const activeMgr = managerByStayId.get(String(stays[i]._id)) || null;
    stays[i] = applyPublicManagerContact(stays[i], activeMgr);
  }
  return stays;
}

// @desc    Get all published property stays with filters, sorting, and pagination
// @route   GET /api/stays
// @access  Public
async function filterStaysByNightlyDateRange(stays, checkInStr, checkOutStr) {
  if (!Array.isArray(stays) || stays.length === 0) return stays;
  const parseUtcMidnight = (val) => {
    const s = String(val || '').trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return new Date(`${s}T00:00:00.000Z`);
    const d = new Date(s);
    return isNaN(d.getTime())
      ? null
      : new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  };
  const inDate = parseUtcMidnight(checkInStr);
  const outDate = parseUtcMidnight(checkOutStr);
  if (!inDate || !outDate || inDate >= outDate) return stays;

  const stayIds = stays.map((s) => s?._id).filter(Boolean);
  if (stayIds.length === 0) return [];

  const overlapping = await Booking.find({
    stayId: { $in: stayIds },
    status: { $in: ['CONFIRMED', 'CHECKED_IN', 'AWAITING_PAYMENT'] },
    checkIn: { $lt: outDate },
    checkOut: { $gt: inDate },
  })
    .select('stayId roomNumber personCount checkIn checkOut')
    .lean();

  const bookingsByStayRoom = new Map();
  for (const b of overlapping) {
    const key = `${String(b.stayId)}:${String(b.roomNumber || '').trim()}`;
    if (!bookingsByStayRoom.has(key)) bookingsByStayRoom.set(key, []);
    bookingsByStayRoom.get(key).push(b);
  }

  const nightStarts = [];
  const DAY_MS = 24 * 60 * 60 * 1000;
  for (let t = inDate.getTime(); t < outDate.getTime() && nightStarts.length < 90; t += DAY_MS) {
    nightStarts.push(t);
  }

  return stays.filter((stay) => {
    const rooms = Array.isArray(stay?.rooms) ? stay.rooms : [];
    const rates = Array.isArray(stay?.roomRates) ? stay.roomRates : [];
    const stayTypeLower = String(stay?.type || stay?.propertyType || '').trim().toLowerCase();

    return rooms.some((rm) => {
      const rateEntry = rates.find(
        (r) => String(r?.type || '').trim().toLowerCase() === String(rm?.type || '').trim().toLowerCase()
      );
      const unit = String(rm?.rateUnit || rateEntry?.rateUnit || '').trim().toLowerCase();
      const isNightlyRoom = unit
        ? !unit.includes('month')
        : stayTypeLower === 'hotel' || stayTypeLower === 'homestay' || stayTypeLower === 'home stay';
      if (!isNightlyRoom) return false;

      const capacity = Math.max(1, Number(rm?.capacity) || 1);
      const roomBookings = bookingsByStayRoom.get(`${String(stay._id)}:${String(rm?.roomNumber || '').trim()}`) || [];
      if (roomBookings.length === 0) return true;

      return nightStarts.every((nightStart) => {
        const nightEnd = nightStart + DAY_MS;
        let occupied = 0;
        for (const b of roomBookings) {
          const bIn = new Date(b.checkIn).getTime();
          const bOut = new Date(b.checkOut).getTime();
          if (bIn < nightEnd && bOut > nightStart) {
            occupied += Math.max(1, Number(b.personCount) || 1);
            if (occupied >= capacity) return false;
          }
        }
        return occupied < capacity;
      });
    });
  });
}

export const getAllStays = async (req, res, next) => {
  try {
    const {
      location,
      city,
      type,
      gender,
      minPrice,
      maxPrice,
      minRating,
      amenities,
      query,
      sort,
      page,
      limit,
      paginate,
      summary,
      checkIn,
      checkOut,
    } = req.query;

    const isSummary = summary === 'true';
    const mongoFilter = { isPublished: true, isApproved: true };

    // Public Visibility Guard: A stay is publicly visible once published and approved by admin
    const isCallerAdmin = isAdminUser(req) || req.isAdminKey;
    const isAdminBypass = Boolean(isCallerAdmin && req.query.includeAll === 'true');
    if (!isAdminBypass) {
      const blockedHostIds = await getBlockedNightlyBillingHostIds();
      if (blockedHostIds.length > 0) {
        mongoFilter.$and = [
          ...(mongoFilter.$and || []),
          { $nor: [{ hostId: { $in: blockedHostIds }, type: { $in: ['Hotel', 'HomeStay', 'hotel', 'homestay'] } }] },
        ];
      }
    }

    const cacheKey = !isAdminBypass
      ? `stays:${JSON.stringify({
          location: location || '',
          city: city || '',
          type: type || '',
          gender: gender || '',
          minPrice: minPrice || '',
          maxPrice: maxPrice || '',
          minRating: minRating || '',
          amenities: amenities || '',
          query: query || '',
          sort: sort || '',
          page: page || '',
          limit: limit || '',
          paginate: paginate || '',
          summary: isSummary ? '1' : '0',
          checkIn: checkIn || '',
          checkOut: checkOut || '',
        })}`
      : null;

    if (cacheKey) {
      const cachedResult = await getOrFetchCachedStay(
        cacheKey,
        async () => {
          return await computeAllStaysPayload();
        },
        { allowStaleWhileRevalidate: true }
      );
      return res.json(cachedResult);
    }

    return res.json(await computeAllStaysPayload());

    async function computeAllStaysPayload() {

    if (city && typeof city === 'string') {
      mongoFilter.city = { $regex: new RegExp(escapeRegex(city.trim()), 'i') };
    }
    if (type && typeof type === 'string' && type !== 'All' && type !== 'All Types') {
      const t = type.toLowerCase().trim();
      if (t === 'flat') {
        mongoFilter.type = { $in: ['PG', 'Flat', 'Apartment'] };
      } else if (t === 'homestay' || t === 'home stay' || t === 'home_stay') {
        mongoFilter.type = { $regex: /^home\s*_?\s*stay$/i };
      } else {
        mongoFilter.type = { $regex: new RegExp(`^${escapeRegex(t)}$`, 'i') };
      }
    }
    if (gender && typeof gender === 'string' && gender !== 'All') {
      const g = gender.trim().toLowerCase();
      if (g === 'male' || g === 'boys') {
        mongoFilter.genderType = { $in: ['Male', 'Boys', 'Both', 'Unisex'] };
      } else if (g === 'female' || g === 'girls') {
        mongoFilter.genderType = { $in: ['Female', 'Girls', 'Both', 'Unisex'] };
      } else {
        mongoFilter.genderType = { $in: [gender, 'Both', 'Unisex'] };
      }
    }
    if (minPrice || maxPrice) {
      mongoFilter.price = {};
      if (minPrice && !isNaN(minPrice)) mongoFilter.price.$gte = Number(minPrice);
      if (maxPrice && !isNaN(maxPrice)) mongoFilter.price.$lte = Number(maxPrice);
    }
    const isPaginated = paginate === 'true' || Boolean(page) || Boolean(limit);
    const parsedMinRating = minRating && !isNaN(minRating) ? Number(minRating) : 0;
    if (isPaginated && parsedMinRating > 0) {
      mongoFilter.rating = { $gte: parsedMinRating };
      mongoFilter.reviewsCount = { $gt: 0 };
      mongoFilter['reviews.0'] = { $exists: true };
    }
    if (query && typeof query === 'string') {
      const qRegex = { $regex: new RegExp(escapeRegex(query.trim()), 'i') };
      mongoFilter.$or = [
        { title: qRegex },
        { location: qRegex },
        { city: qRegex },
        { address: qRegex },
        { description: qRegex },
        { tags: qRegex },
      ];
    }
    if (amenities) {
      const amenityArr = Array.isArray(amenities)
        ? amenities
        : amenities.split(',').map((a) => a.trim()).filter(Boolean);
      if (amenityArr.length > 0) {
        mongoFilter.facilities = { $all: amenityArr.map((a) => new RegExp(escapeRegex(a), 'i')) };
      }
    }

    let sortOption = { createdAt: -1 };
    if (sort === 'price-asc') sortOption = { price: 1 };
    else if (sort === 'price-desc') sortOption = { price: -1 };
    else if (sort === 'rating-desc') sortOption = { rating: -1, reviewsCount: -1 };
    else if (sort === 'title-asc') sortOption = { title: 1 };

    let staysQuery = Stay.find(mongoFilter);
    if (isSummary) {
      staysQuery = staysQuery.select(SUMMARY_STAY_PROJECTION);
    } else {
      staysQuery = staysQuery
        .select(PUBLIC_LIST_EXCLUSION_PROJECTION)
        .populate('hostId', 'name status createdAt');
    }
    staysQuery = staysQuery.sort(sortOption).lean();

    if (isPaginated) {
      const pageNum = Math.max(1, parseInt(page, 10) || 1);
      const limitNum = Math.max(1, Math.min(100, parseInt(limit, 10) || 12));
      const [total, rawPaginated] = await Promise.all([
        Stay.countDocuments(mongoFilter),
        staysQuery.skip((pageNum - 1) * limitNum).limit(limitNum),
      ]);
      const totalPages = Math.ceil(total / limitNum) || 1;

      const paginatedStays = rawPaginated.map((s) => formatPublicStayForList(s, { summary: isSummary }));
      if (!isSummary) {
        await attachHostAvgResponseTimes(paginatedStays);
      }
      await attachPublicManagerContactsToStays(paginatedStays);

      return {
        stays: paginatedStays,
        pagination: {
          total,
          page: pageNum,
          limit: limitNum,
          totalPages,
          hasMore: pageNum < totalPages,
        },
      };
    }

    const rawStays = await staysQuery;
    let stays = rawStays.map((s) => formatPublicStayForList(s, { summary: isSummary }));
    if (checkIn && checkOut) {
      stays = await filterStaysByNightlyDateRange(stays, checkIn, checkOut);
    }
    if (parsedMinRating > 0) {
      stays = stays.filter((s) => s.reviewsCount > 0 && s.rating >= parsedMinRating);
    }
    if (sort === 'rating-desc') {
      stays.sort((a, b) => (b.rating - a.rating) || (b.reviewsCount - a.reviewsCount));
    }
    if (!isSummary) {
      await attachHostAvgResponseTimes(stays);
    }
    await attachPublicManagerContactsToStays(stays);
    return stays;
    }
  } catch (error) {
    return next(error);
  }
};

// @desc    Get single stay by ID
// @route   GET /api/stays/:id
// @access  Public
export const getStayById = async (req, res, next) => {
  try {
    const { id } = req.params;

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ message: 'Invalid stay ID format.' });
    }

    const stay = await Stay.findById(id)
      .populate('hostId', 'name email phone avatar status createdAt')
      .lean();

    if (!stay) {
      return res.status(404).json({ message: 'Stay property not found in database.' });
    }

    const [activeManager] = await Promise.all([
      getActiveManagerForStay(stay._id),
      attachHostAvgResponseTimes([stay]),
    ]);

    const isCallerAdmin = isAdminUser(req) || req.isAdminKey;
    const callerEmail = (req.user?.email || req.hostAccount?.email || '').toLowerCase().trim();
    const stayHostEmail = (stay.hostId?.email || '').toLowerCase().trim();
    const isOwner = Boolean(callerEmail && stayHostEmail && callerEmail === stayHostEmail);

    let isLive = Boolean(
      stay.isPublished &&
      (stay.isApproved || stay.hostId?.status === 'Approved')
    );
    if (isLive && isNightlyBillingPropertyType(stay.type)) {
      const blocked = await hasUnpaidPastNightlyBill(stay.hostId?._id || stay.hostId);
      if (blocked) isLive = false;
    }

    if (!isLive && !isCallerAdmin && !isOwner) {
      return res.status(404).json({
        message: 'This property listing is not currently live on the platform.',
        isLive: false,
      });
    }

    const normalizedStay = withDynamicStayRating(stay);
    const maskedStay = applyPublicManagerContact(
      {
        ...normalizedStay,
        id: stay._id.toString(),
        _id: stay._id.toString(),
        isLive,
      },
      activeManager
    );
    return res.json(maskedStay);
  } catch (error) {
    return next(error);
  }
};

// @desc    Check dynamic room availability for requested dates without storing booking IDs
// @route   GET /api/stays/:id/availability
// @access  Public
export const getStayAvailability = async (req, res, next) => {
  try {
    const { id } = req.params;
    const { checkIn, checkOut } = req.query;

    if (!checkIn || !checkOut) {
      return res.status(400).json({ success: false, message: 'checkIn and checkOut dates are required.' });
    }

    const inDate = new Date(checkIn);
    const outDate = new Date(checkOut);

    if (isNaN(inDate.getTime()) || isNaN(outDate.getTime()) || inDate >= outDate) {
      return res.status(400).json({ success: false, message: 'Invalid date range provided.' });
    }

    if (!mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: 'Invalid stay ID format.' });
    }

    const stay = await Stay.findById(id).lean();
    if (!stay) {
      return res.status(404).json({ success: false, message: 'Stay not found.' });
    }

    const overlapping = await Booking.find({
      stayId: stay._id,
      status: { $in: ['CONFIRMED', 'CHECKED_IN', 'AWAITING_PAYMENT'] },
      checkIn: { $lt: outDate },
      checkOut: { $gt: inDate },
    })
      .select('roomNumber')
      .lean();

    const occupiedRoomNumbers = new Set(
      overlapping.map((b) => String(b.roomNumber).trim())
    );

    const roomStatusList = (stay.rooms || []).map((rm) => {
      const cleanNum = String(rm.roomNumber).trim();
      const isBooked = occupiedRoomNumbers.has(cleanNum);
      return {
        ...rm,
        isAvailable: !isBooked,
        status: isBooked ? 'Occupied' : 'Available',
      };
    });

    return res.json({
      success: true,
      stayId: stay._id,
      checkIn: inDate.toISOString(),
      checkOut: outDate.toISOString(),
      totalRooms: roomStatusList.length,
      availableRoomsCount: roomStatusList.filter((r) => r.isAvailable).length,
      rooms: roomStatusList,
    });
  } catch (error) {
    console.error('Get stay availability error:', error);
    return next(error);
  }
};

// @desc    Create a stay listing linked via hostId
// @route   POST /api/stays
// @access  Private (Host)
export const createStay = async (req, res, next) => {
  try {
    const isCallerAdmin = isAdminUser(req) || req.isAdminKey;
    let hostId = req.user?._id;
    if (isCallerAdmin && req.body.hostId && mongoose.Types.ObjectId.isValid(req.body.hostId)) {
      hostId = req.body.hostId;
    }

    if (!hostId || !mongoose.Types.ObjectId.isValid(hostId)) {
      return res.status(400).json({ success: false, message: 'Valid hostId is required.' });
    }

    const {
      title,
      type,
      location,
      price,
      description,
      tags,
      facilities,
      rules,
      image,
      images,
      instagramVideoUrl,
      latitude,
      longitude,
      city,
      state,
      pincode,
      roadArea,
      address,
      roomRates,
      rooms,
      foodIncluded,
      foodPlans,
      foodMenuPhoto,
      foodMenuPhotos,
    } = req.body;

    if (!title || !location || price === undefined) {
      return res.status(400).json({ message: 'Title, location, and price are required.' });
    }

    const parsedPrice = parseInt(String(price).replace(/[^0-9]/g, ''), 10) || 0;
    let processedImages = [];
    if (Array.isArray(images) && images.length > 0) {
      processedImages = (
        await Promise.all(
          images.filter(Boolean).map((img) => uploadSecureImage(img, 'stayin/stays'))
        )
      ).filter(Boolean);
    } else if (image && typeof image === 'string' && image.trim()) {
      const cleanImg = await uploadSecureImage(image.trim(), 'stayin/stays');
      if (cleanImg) processedImages = [cleanImg];
    }

    const cleanPrimaryImage = processedImages[0] || '';

    const latNum = latitude ? parseFloat(latitude) : undefined;
    const lngNum = longitude ? parseFloat(longitude) : undefined;

    const startingPricing = computeLowestStartingPrice(
      Array.isArray(roomRates) ? roomRates : [],
      Array.isArray(rooms) ? rooms : [],
      parsedPrice,
      req.body.rateUnit || '/month'
    );

    const isFoodEligibleType = ['pg', 'independent room', 'hotel', 'homestay'].includes(
      String(type || 'PG').trim().toLowerCase()
    );
    const rawMenuPhotos = Array.isArray(foodMenuPhotos) && foodMenuPhotos.length > 0
      ? foodMenuPhotos.filter(Boolean).slice(0, 4)
      : (foodMenuPhoto ? [foodMenuPhoto] : []);
    const uploadedMenuPhotos = isFoodEligibleType && Boolean(foodIncluded) && rawMenuPhotos.length > 0
      ? (await Promise.all(rawMenuPhotos.map((img) => uploadSecureImage(img, 'stayin/food-menus')))).filter(Boolean)
      : [];

    const stayPayload = {
      hostId,
      title: title.trim(),
      type: type || 'PG',
      foodIncluded: isFoodEligibleType ? Boolean(foodIncluded) : false,
      foodPlans:
        ['pg', 'independent room'].includes(String(type || 'PG').trim().toLowerCase()) && Boolean(foodIncluded) && Array.isArray(foodPlans)
          ? foodPlans
              .map((fp) => ({
                times: String(fp?.times || '').trim(),
                price: Number(String(fp?.price || 0).replace(/[^0-9]/g, '')) || 0,
              }))
              .filter((fp) => fp.times && fp.price > 0)
          : [],
      foodMenuPhoto: uploadedMenuPhotos[0] || '',
      foodMenuPhotos: uploadedMenuPhotos,
      location: location.trim(),
      address: address || '',
      roadArea: roadArea || '',
      city: city ? city.trim() : '',
      city_normalized: city ? city.trim().toLowerCase() : '',
      state: state ? state.trim() : '',
      pincode: pincode ? pincode.trim() : '',
      latitude: latNum,
      longitude: lngNum,
      price: startingPricing.price,
      rateUnit: startingPricing.rateUnit,
      rating: 0,
      reviewsCount: 0,
      facilities: Array.isArray(facilities) ? facilities : (Array.isArray(tags) ? tags : []),
      tags: Array.isArray(tags) ? tags : [],
      rules: Array.isArray(rules) ? rules : [],
      image: cleanPrimaryImage || processedImages[0] || '',
      images: processedImages,
      instagramVideoUrl: instagramVideoUrl || '',
      description: description || '',
      roomRates: await uploadRoomRatesMedia(roomRates, 'stayin/rooms'),
      rooms: Array.isArray(rooms) ? rooms : [],
      totalRooms: Array.isArray(rooms) ? rooms.length : 1,
      availableRooms: Array.isArray(rooms) ? rooms.filter((r) => r.status === 'Available').length : 1,
    };

    if (latNum != null && lngNum != null) {
      stayPayload.locationGeo = {
        type: 'Point',
        coordinates: [lngNum, latNum],
      };
    }

    // Newly created stays must be approved by admin to go live
    stayPayload.isApproved = false;
    stayPayload.isPublished = false;

    const newStay = await Stay.create(stayPayload);

    // Optional Property Manager invitation during Step 1 registration
    const wantsManager = Boolean(req.body.hasManager);
    const mgrName = String(req.body.managerName || '').trim();
    const mgrPhone = String(req.body.managerPhone || '').replace(/\D/g, '').slice(-10);
    const mgrEmail = String(req.body.managerEmail || '').trim().toLowerCase();

    if (wantsManager && mgrName && mgrPhone.length === 10 && mgrEmail) {
      const { rawToken, tokenHash } = generateInviteToken();
      const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
      const assignment = await PropertyManagerAssignment.create({
        stayId: newStay._id,
        ownerHostId: hostId,
        managerName: mgrName,
        managerPhone: mgrPhone,
        managerEmail: mgrEmail,
        status: 'PENDING',
        inviteTokenHash: tokenHash,
        inviteExpiresAt: expiresAt,
        invitedAt: new Date(),
      });
      newStay.hasManager = true;
      newStay.managerAssignmentId = assignment._id;
      await newStay.save();

      await recordAuditLog({
        actorId: req.user?._id || hostId,
        actorRole: isCallerAdmin ? 'ADMIN' : 'HOST_OWNER',
        stayId: newStay._id,
        action: 'MANAGER_ASSIGNED',
        details: { managerEmail: mgrEmail, managerName: mgrName, status: 'PENDING', via: 'PROPERTY_REGISTRATION' },
      });

      const inviteUrl = `${getPublicClientBaseUrl(req)}/?managerRequests=1`;
      sendManagerInviteEmail({
        managerName: mgrName,
        managerEmail: mgrEmail,
        propertyName: newStay.title,
        hostName: hostDoc?.name || req.user?.name || 'Property Owner',
        inviteUrl,
        expiresAt,
      }).catch((err) => {
        console.warn('[Manager Invite Email Error]:', err.message);
      });
    }

    invalidateStayCache();

    // Real-time WebSocket update to Admin & Global so admin sees new property immediately
    emitToAdmin('admin:host_updated', {
      stayId: newStay._id,
      hostId,
      action: 'PROPERTY_SUBMITTED',
    });
    emitToGlobal('stay:updated', { stayId: newStay._id, hostId });

    // Notify admin via email that a new property awaits approval
    sendPropertySubmissionToAdminEmail({
      hostName: hostDoc?.name || req.user?.name || 'Host',
      hostEmail: hostDoc?.email || req.user?.email || '',
      hostPhone: hostDoc?.phone || req.user?.phone || '',
      propertyName: newStay.propertyName || newStay.title,
      propertyType: newStay.type || newStay.propertyType,
      location: newStay.location || newStay.city,
      roomCount: Array.isArray(newStay.roomGrid) ? newStay.roomGrid.length : 0,
      adminUrl: `${getPublicClientBaseUrl(req)}/enter`,
    }).catch((emailErr) => {
      console.warn('[Email Warning] Admin property submission email failed:', emailErr.message);
    });

    return res.status(201).json(newStay);
  } catch (error) {
    console.error('Error creating stay:', error);
    return next(error);
  }
};

// @desc    Add review to stay
// @route   POST /api/stays/:id/reviews
// @access  Private
export const addReviewToStay = async (req, res, next) => {
  try {
    const { id: stayId } = req.params;
    const { rating, comment } = req.body;
    const userId = req.user?._id;
    const userName = req.user?.name || req.body.userName || 'Guest User';

    if (!rating || !comment) {
      return res.status(400).json({ message: 'Rating and comment text are required.' });
    }

    const stay = await Stay.findById(stayId);
    if (!stay) {
      return res.status(404).json({ message: 'Stay not found.' });
    }

    const reviewObj = {
      userId,
      userName,
      userAvatar: req.user?.avatar || '',
      rating: Math.min(5, Math.max(1, Number(rating))),
      comment: comment.trim(),
    };

    stay.reviews.unshift(reviewObj);
    const dynamic = computeDynamicStayRating(stay.reviews);
    stay.reviewsCount = dynamic.reviewsCount;
    stay.rating = dynamic.rating;
    await stay.save();
    invalidateStayCache();

    return res.status(201).json({
      message: 'Review added successfully',
      rating: stay.rating,
      reviewsCount: stay.reviewsCount,
      reviews: stay.reviews,
    });
  } catch (error) {
    return next(error);
  }
};

// @desc    Update review
// @route   PUT /api/stays/:id/reviews/:reviewId
// @access  Private
export const updateReviewInStay = async (req, res, next) => {
  try {
    const { id: stayId, reviewId } = req.params;
    const { rating, comment } = req.body;

    const stay = await Stay.findById(stayId);
    if (!stay) return res.status(404).json({ success: false, message: 'Stay not found.' });

    const rev = stay.reviews.id(reviewId);
    if (!rev) return res.status(404).json({ success: false, message: 'Review not found.' });

    // IDOR Guard: Only author or admin can update review
    const isCallerAdmin = isAdminUser(req) || req.isAdminKey;
    const callerId = req.user?._id?.toString();
    const callerName = (req.user?.name || '').toLowerCase().trim();
    const revUserId = (rev.userId?._id || rev.userId || rev.user)?.toString();
    const isAuthor = revUserId
      ? (callerId && revUserId === callerId) || idsMatch(revUserId, callerId)
      : Boolean(rev.userName && callerName && rev.userName.toLowerCase().trim() === callerName);

    if (!isCallerAdmin && !isAuthor) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: You are not authorized to edit another user\'s review.',
      });
    }

    if (rating) rev.rating = Math.min(5, Math.max(1, Number(rating)));
    if (comment) rev.comment = comment.trim();

    const dynamic = computeDynamicStayRating(stay.reviews);
    stay.reviewsCount = dynamic.reviewsCount;
    stay.rating = dynamic.rating;
    await stay.save();
    invalidateStayCache();

    return res.json({
      success: true,
      message: 'Review updated successfully',
      rating: stay.rating,
      reviewsCount: stay.reviewsCount,
      reviews: stay.reviews,
    });
  } catch (error) {
    return next(error);
  }
};

// @desc    Delete review
// @route   DELETE /api/stays/:id/reviews/:reviewId
// @access  Private
export const deleteReviewFromStay = async (req, res, next) => {
  try {
    const { id: stayId, reviewId } = req.params;

    const stay = await Stay.findById(stayId);
    if (!stay) return res.status(404).json({ success: false, message: 'Stay not found.' });

    const rev = stay.reviews.id(reviewId);
    if (!rev) return res.status(404).json({ success: false, message: 'Review not found.' });

    // IDOR Guard: Only author or admin can delete review
    const isCallerAdmin = isAdminUser(req) || req.isAdminKey;
    const callerId = req.user?._id?.toString();
    const callerName = (req.user?.name || '').toLowerCase().trim();
    const revUserId = (rev.userId?._id || rev.userId || rev.user)?.toString();
    const isAuthor = revUserId
      ? (callerId && revUserId === callerId) || idsMatch(revUserId, callerId)
      : Boolean(rev.userName && callerName && rev.userName.toLowerCase().trim() === callerName);

    if (!isCallerAdmin && !isAuthor) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: You are not authorized to delete another user\'s review.',
      });
    }

    stay.reviews.pull(reviewId);
    const dynamic = computeDynamicStayRating(stay.reviews);
    stay.reviewsCount = dynamic.reviewsCount;
    stay.rating = dynamic.rating;
    await stay.save();
    invalidateStayCache();

    return res.json({
      success: true,
      message: 'Review deleted successfully',
      rating: stay.rating,
      reviewsCount: stay.reviewsCount,
      reviews: stay.reviews,
    });
  } catch (error) {
    return next(error);
  }
};

// @desc    Update room physical availability in stay
// @route   PUT /api/stays/:id/rooms
// @access  Private (Host)
export const updateStayRooms = async (req, res, next) => {
  try {
    const { id: stayId } = req.params;
    const { availableRooms, decrement } = req.body;

    const stay = await Stay.findById(stayId);
    if (!stay) return res.status(404).json({ success: false, message: 'Stay not found.' });

    // Per-property RBAC: allow Admin, HOST_OWNER, or ACTIVE PROPERTY_MANAGER
    const access = await resolvePropertyAccess(req, stay);
    if (!access || !access.canOperateRoomsAndBookings) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: You are not authorized to update room inventory for this property.',
      });
    }

    if (decrement) {
      stay.availableRooms = Math.max(0, stay.availableRooms - 1);
    } else if (availableRooms !== undefined) {
      stay.availableRooms = Math.max(0, Number(availableRooms));
    }

    await stay.save();
    await recordAuditLog({
      actorId: req.user?._id,
      actorRole: access.role,
      stayId: stay._id,
      action: 'ROOM_AVAILABILITY_UPDATED',
      details: { availableRooms: stay.availableRooms, decrement: Boolean(decrement) },
    });
    invalidateStayCache();
    emitToStay(stay._id, 'stay:availability_changed', { stayId: stay._id });
    emitToGlobal('stay:availability_changed', { stayId: stay._id });
    emitToGlobal('stay:updated', { stayId: stay._id });
    return res.json({
      success: true,
      message: 'Room counts updated successfully',
      availableRooms: stay.availableRooms,
    });
  } catch (error) {
    return next(error);
  }
};

// @desc    Resolve shared map pins
// @route   POST /api/stays/resolve-map
// @access  Public
function parseDMSString(str) {
  if (!str || typeof str !== 'string') return null;
  let decoded = str;
  try {
    decoded = decodeURIComponent(str).replace(/\+/g, ' ');
  } catch {}

  const dmsRegex = /(\d+(?:\.\d+)?)[°\s]+(?:(\d+(?:\.\d+)?)['′\s]+)?(?:(\d+(?:\.\d+)?)["″\s]+)?([NSEW])/gi;
  const matches = [...decoded.matchAll(dmsRegex)];
  if (matches.length === 2) {
    let lat = null;
    let lng = null;
    for (const m of matches) {
      const deg = parseFloat(m[1]) || 0;
      const min = parseFloat(m[2]) || 0;
      const sec = parseFloat(m[3]) || 0;
      if (min >= 60 || sec >= 60) return null;
      const dir = m[4].toUpperCase();
      const val = (deg + min / 60 + sec / 3600) * (dir === 'S' || dir === 'W' ? -1 : 1);
      if (dir === 'N' || dir === 'S') lat = val;
      if (dir === 'E' || dir === 'W') lng = val;
    }
    if (lat !== null && lng !== null) {
      return { latitude: Number(lat), longitude: Number(lng) };
    }
  }
  return null;
}

export const resolveMapLink = async (req, res) => {
  const input = req.body?.url;
  if (typeof input !== 'string' || !input.trim() || input.length > 8192) {
    return res.status(400).json({ success: false, message: 'Paste a map link or coordinates.' });
  }
  try {
    const dms = !input.includes('://') && parseDMSString(input);
    const point = dms || await resolveSharedPin(input);
    if (!point || Math.abs(point.latitude) > 90 || Math.abs(point.longitude) > 180) {
      return res.status(422).json({
        success: false,
        message: 'No exact pin found. Share a dropped pin or paste latitude and longitude.',
      });
    }
    return res.json({ success: true, ...point });
  } catch (error) {
    // AbortSignal.timeout() uses a DOMException with numeric code 23.
    // Read its name first, including when HTTPS wraps it in an AbortError.
    const deadlineExpired = error.name === 'TimeoutError' || error.cause?.name === 'TimeoutError';
    const reason = deadlineExpired ? 'TimeoutError' : (error.cause?.code || error.code || error.name);
    const dnsFailure = ['ENOTFOUND', 'EAI_AGAIN'].includes(reason);
    const timeout = ['TimeoutError', 'ETIMEDOUT', 'UND_ERR_CONNECT_TIMEOUT'].includes(reason);
    // Log the failure category without the share URL or property coordinates.
    console.warn('[Map import]', reason);
    const message = dnsFailure ? 'The backend could not resolve the map provider’s hostname. Check DNS or paste coordinates.' :
      timeout ? 'Map import timed out. Open the link in a browser and paste the full pin URL or coordinates.' :
      'The backend could not open the map provider link. Paste the expanded URL or coordinates.';
    return res.status(timeout ? 504 : 502).json({ success: false, code: 'MAP_IMPORT', message });
  }
};

export const getPropertiesByHost = async (req, res, next) => {
  try {
    const userId = req.user?._id;
    const userEmail = (req.user?.email || '').trim().toLowerCase();

    let host = null;
    if (userId && mongoose.Types.ObjectId.isValid(userId)) {
      host = await Host.findById(userId).lean();
    }
    if (!host && userEmail) {
      host = await Host.findOne({ email: userEmail }).lean();
    }

    const hostId = host?._id || (userId && mongoose.Types.ObjectId.isValid(userId) ? userId : null);

    const [ownedStays, managedStayIds] = await Promise.all([
      hostId ? Stay.find({ hostId }).sort({ createdAt: -1 }).lean() : Promise.resolve([]),
      getManagedStayIdsForCaller(req),
    ]);

    const ownedIdSet = new Set(ownedStays.map((s) => String(s._id)));
    const extraManagedIds = (managedStayIds || []).filter((id) => !ownedIdSet.has(String(id)));

    const managedStays =
      extraManagedIds.length > 0
        ? await Stay.find({ _id: { $in: extraManagedIds } })
            .populate('hostId', 'name email phone status')
            .sort({ createdAt: -1 })
            .lean()
        : [];

    const allOwnedIds = ownedStays.map((s) => s._id);
    const currentAssignments =
      allOwnedIds.length > 0
        ? await PropertyManagerAssignment.find({
            stayId: { $in: allOwnedIds },
            status: { $in: ['PENDING', 'ACTIVE'] },
          })
            .select('stayId status managerName managerPhone managerEmail invitedAt activatedAt')
            .lean()
        : [];
    const assignmentByStayId = new Map(
      currentAssignments.map((a) => [String(a.stayId), a])
    );

    const mappedOwned = ownedStays.map((s) => {
      const normalized = withDynamicStayRating(s);
      const mgr = assignmentByStayId.get(String(s._id)) || null;
      return {
        ...normalized,
        id: s._id.toString(),
        _id: s._id.toString(),
        propertyName: s.title,
        propertyType: s.type,
        hostName: host?.name || req.user?.name || '',
        hostEmail: host?.email || req.user?.email || '',
        email: host?.email || req.user?.email || '',
        phone: host?.phone || req.user?.phone || '',
        status: host?.status || (s.isApproved ? 'Approved' : 'Pending Approval'),
        isPublished: Boolean(s.isPublished),
        propertyRole: 'HOST_OWNER',
        isManager: false,
        managerAssignment: mgr
          ? {
              status: mgr.status,
              managerName: mgr.managerName,
              managerPhone: mgr.managerPhone,
              managerEmail: mgr.managerEmail,
              invitedAt: mgr.invitedAt,
              activatedAt: mgr.activatedAt,
            }
          : null,
      };
    });

    const mappedManaged = managedStays.map((s) => {
      const normalized = withDynamicStayRating(s);
      // Strip owner-only financial / UPI / revenue configuration for property managers
      const { upiSettings: _omitUpi, revenueResetSettings: _omitRev, ...safeStay } = normalized;
      return {
        ...safeStay,
        id: s._id.toString(),
        _id: s._id.toString(),
        propertyName: s.title,
        propertyType: s.type,
        hostName: s.hostId?.name || '',
        hostEmail: s.hostId?.email || '',
        email: s.hostId?.email || '',
        phone: s.hostId?.phone || '',
        status: s.isApproved ? 'Approved' : (s.hostId?.status || 'Pending Approval'),
        isPublished: Boolean(s.isPublished),
        propertyRole: 'PROPERTY_MANAGER',
        isManager: true,
      };
    });

    return res.json([...mappedOwned, ...mappedManaged]);
  } catch (error) {
    return next(error);
  }
};

// @desc    Get public platform statistics (actual stay count, online booked users count)
// @route   GET /api/stays/public-stats
// @access  Public
export const getPublicStats = async (req, res, next) => {
  try {
    const payload = await getOrFetchCachedStay(
      'public-stats',
      async () => {
        const liveQuery = {
          isPublished: true,
          isApproved: true,
        };
        // Verified Stays count includes all admin-approved stays whether live or hidden,
        // decreasing only when a stay is permanently deleted (or un-approved).
        const approvedStaysQuery = {
          isApproved: true,
        };

        const [totalStays, typeBuckets, onlineBookings] = await Promise.all([
          Stay.countDocuments(approvedStaysQuery),
          Stay.aggregate([
            { $match: liveQuery },
            { $group: { _id: { $toLower: { $ifNull: ['$type', ''] } }, count: { $sum: 1 } } },
          ]),
          Booking.find({
            bookingSource: { $in: ['ONLINE', 'ONLINE_USER'] },
          })
            .select('userId email phone')
            .lean(),
        ]);

        const typeCounts = {};
        typeBuckets.forEach((bucket) => {
          const key = String(bucket?._id || '').trim();
          if (key) {
            typeCounts[key] = Number(bucket.count || 0);
          }
        });

        // Calculate unique online users who booked through the website
        const uniqueUsersSet = new Set();
        onlineBookings.forEach((b) => {
          const identifier =
            (b.userId && b.userId.toString()) ||
            (b.email && b.email.toLowerCase().trim()) ||
            (b.phone && b.phone.trim()) ||
            b._id.toString();
          if (identifier) uniqueUsersSet.add(identifier);
        });

        return {
          success: true,
          totalStays,
          typeCounts,
          onlineUsersBooked: uniqueUsersSet.size,
          totalOnlineBookings: onlineBookings.length,
        };
      },
      { allowStaleWhileRevalidate: true }
    );
    return res.json(payload);
  } catch (error) {
    console.error('Error fetching public stats:', error);
    return next(error);
  }
};

// @desc    Reset or restore revenue counter for a stay / property
// @route   POST /api/stays/:id/reset-revenue
// @access  Private (Host)
export const resetStayRevenue = async (req, res, next) => {
  try {
    const { id: stayId } = req.params;
    const { baselineTotal = 0, baselineOnline = 0, baselineOffline = 0, restoreAllTime = false } = req.body;

    const stay = await Stay.findById(stayId);
    if (!stay) {
      return res.status(404).json({ success: false, message: 'Stay not found.' });
    }

    const access = await resolvePropertyAccess(req, stay);
    if (!access || !access.canViewOwnerAnalytics) {
      return res.status(403).json({ success: false, message: 'Access denied: Only the property owner can reset revenue analytics.' });
    }

    if (restoreAllTime) {
      stay.revenueResetSettings = {
        resetAt: null,
        baselineTotal: 0,
        baselineOnline: 0,
        baselineOffline: 0,
      };
    } else {
      stay.revenueResetSettings = {
        resetAt: new Date(),
        baselineTotal: Number(baselineTotal) || 0,
        baselineOnline: Number(baselineOnline) || 0,
        baselineOffline: Number(baselineOffline) || 0,
      };
    }

    await stay.save();

    return res.json({
      success: true,
      message: restoreAllTime ? 'All-time revenue counter restored.' : 'Revenue counter set to â‚¹0 successfully.',
      revenueResetSettings: stay.revenueResetSettings,
    });
  } catch (error) {
    console.error('Error resetting stay revenue:', error);
    return next(error);
  }
};

// @desc    Get nearby universities list (auto-seeds default if empty)
// @route   GET /api/stays/universities
// @access  Public
export const getPublicUniversities = async (req, res, next) => {
  try {
    const count = await University.countDocuments();
    if (count === 0) {
      await University.create({
        name: 'Graphic Era Hill University Bhimtal Campus',
        city: 'Bhimtal',
      });
    }
    const universities = await University.find({})
      .sort({ createdAt: 1 })
      .select('_id name city')
      .lean();
    return res.json({ success: true, universities });
  } catch (error) {
    return next(error);
  }
};
