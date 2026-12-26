import { emitToHost, emitToAdmin, emitToGlobal, revokeManagerSocketRooms } from '../services/socketService.js';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { v2 as cloudinary } from 'cloudinary';
import { User } from '../models/User.js';
import { Stay, computeLowestStartingPrice } from '../models/Stay.js';
import { Host } from '../models/Host.js';
import { Booking } from '../models/Booking.js';
import { Wishlist } from '../models/Wishlist.js';
import { Payment } from '../models/Payment.js';
import { University } from '../models/University.js';
import { PropertyManagerAssignment } from '../models/PropertyManagerAssignment.js';
import { generateInviteToken, recordAuditLog } from '../utils/propertyManagerService.js';
import { generateToken, isAdminUser, adminKeyIsValid } from '../middleware/authMiddleware.js';
import { uploadSecureImage, uploadRoomRatesMedia } from '../utils/imageSecurity.js';
import { invalidateStayCache } from '../utils/stayCache.js';
import {
  shouldApplyFreeLaunchOffer,
  buildFreeOfferHostFields,
  buildFreeOfferStayFields,
  hasActivePaidPlan,
  ROOM_COUNT_LOCKED_MESSAGE,
} from '../utils/freeOfferUtils.js';
import { isBookingRequestExpired } from './bookingController.js';
import {
  sendPropertyApprovedToHostEmail,
  sendPropertyRejectedToHostEmail,
  sendManagerInviteEmail,
  sendPropertyUpdatedToManagerEmail,
  getPublicClientBaseUrl,
} from '../services/emailService.js';
import { generateUniqueBookingPassKey } from '../utils/passKeyGenerator.js';
import { computeDynamicStayRating, withDynamicStayRating } from '../utils/ratingUtils.js';

// @desc    Get all users list (Online Accounts + Offline Booking Occupants)
// @route   GET /api/admin/users
// @access  Public / Admin
export const getUsers = async (req, res, next) => {
  try {
    const mongoUsers = await User.find({ role: { $ne: 'host' } })
      .select('-password')
      .sort({ createdAt: -1 })
      .lean();

    const onlineUsers = mongoUsers.map((u) => ({
      _id: u._id.toString(),
      id: u._id.toString(),
      name: u.name,
      email: u.email,
      phone: u.phone || '—',
      avatar: u.avatar || u.name?.slice(0, 2).toUpperCase() || 'US',
      role: u.role || 'user',
      createdAt: u.createdAt,
      status: 'Active',
      source: 'Online',
      isOffline: false,
    }));

    const offlineBookings = await Booking.find({ bookingSource: 'OFFLINE_HOST' })
      .sort({ createdAt: -1 })
      .lean();

    const offlineGuests = offlineBookings.map((b) => ({
      _id: b._id.toString(),
      id: b._id.toString(),
      bookingId: b.bookingReferenceId,
      name: b.fullName,
      email: b.email || '—',
      phone: b.phone || '—',
      aadharPhoto: b.aadharPhoto || '',
      guestAadharPhoto: b.aadharPhoto || '',
      personCount: b.personCount || 1,
      propertyName: b.stayTitle,
      category: b.roomType,
      roomNumber: b.roomNumber,
      checkIn: b.checkIn,
      checkOut: b.checkOut,
      duration: b.durationDisplay || '1 Month',
      paidAmount: `₹${Number(b.totalAmount || 0).toLocaleString('en-IN')}`,
      avatar: b.fullName.slice(0, 2).toUpperCase() || 'OG',
      role: 'user',
      status: b.status,
      source: 'Offline',
      isOffline: true,
      createdAt: b.createdAt,
    }));

    const allUsers = [...onlineUsers, ...offlineGuests];

    return res.json({
      success: true,
      count: allUsers.length,
      users: allUsers,
    });
  } catch (error) {
    console.error('Error fetching admin users:', error);
    return next(error);
  }
};

// @desc    Delete a user by ID
async function deleteSingleUserOrBookingRecord(id) {
  if (!id) return;
  const strId = String(id).trim();
  if (mongoose.Types.ObjectId.isValid(strId)) {
    // 1. If it's a registered user account in User collection:
    const deletedUser = await User.findByIdAndDelete(strId);
    if (deletedUser) {
      const userEmail = (deletedUser.email || '').toLowerCase().trim();
      await Booking.deleteMany({
        $or: [
          { userId: strId },
          ...(userEmail ? [{ email: userEmail }] : []),
        ],
      });
      await Payment.deleteMany({
        $or: [
          { userId: strId },
          ...(userEmail ? [{ email: userEmail }] : []),
        ],
      });
      await Wishlist.deleteMany({ userId: strId });
    }

    // 2. If it's a direct booking document (e.g. offline guest record in bookings collection):
    const deletedBooking = await Booking.findByIdAndDelete(strId);
    if (deletedBooking) {
      await Payment.deleteMany({ bookingId: deletedBooking._id });
    }
  } else {
    // 3. Fallback for non-ObjectId booking references (e.g. OFF-..., BK-..., slot_...)
    const deletedBookings = await Booking.find({
      $or: [{ bookingReferenceId: strId }, { slotBookingId: strId }],
    }).select('_id');
    const bookingIds = deletedBookings.map((b) => b._id);
    if (bookingIds.length > 0) {
      await Booking.deleteMany({ _id: { $in: bookingIds } });
      await Payment.deleteMany({ bookingId: { $in: bookingIds } });
    }
  }
}

// @route   DELETE /api/admin/users/:id
// @access  Public / Admin
export const deleteUser = async (req, res, next) => {
  try {
    const { id } = req.params;
    await deleteSingleUserOrBookingRecord(id);

    return res.json({
      success: true,
      message: 'Record deleted successfully from database.',
      deletedId: id,
    });
  } catch (error) {
    console.error('Error deleting user/booking record:', error);
    return next(error);
  }
};

// @route   POST /api/admin/users/bulk-delete
// @access  Admin
export const bulkDeleteUsers = async (req, res, next) => {
  try {
    const ids = Array.isArray(req.body?.ids) ? req.body.ids.filter(Boolean) : [];
    if (ids.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'At least one record ID is required for bulk deletion.',
      });
    }

    const uniqueIds = [...new Set(ids.map((id) => String(id).trim()).filter(Boolean))];
    await Promise.all(uniqueIds.map((id) => deleteSingleUserOrBookingRecord(id)));

    return res.json({
      success: true,
      message: `${uniqueIds.length} record(s) deleted successfully.`,
      deletedIds: uniqueIds,
    });
  } catch (error) {
    console.error('Error bulk deleting user/booking records:', error);
    return next(error);
  }
};

// @desc    Get all hosts with populated Stays
// @route   GET /api/admin/hosts
// @access  Public / Admin
export const getHosts = async (req, res, next) => {
  try {
    const isAdmin =
      adminKeyIsValid(req) ||
      (req.user && (req.user.role === 'admin' || req.user.isAdmin));

    const query = isAdmin ? {} : { status: 'Approved' };
    const hosts = await Host.find(query).sort({ createdAt: -1 }).lean();

    const hostIds = hosts.map((h) => h._id);
    const stays = await Stay.find({ hostId: { $in: hostIds } })
      .select('-images -description -rules -facilities -roomRates.photos -roomRates.images')
      .lean();

    const stayMap = new Map();
    stays.forEach((s) => stayMap.set(s.hostId.toString(), s));

    const hostsList = hosts.map((h) => {
      const hId = h._id.toString();
      const s = stayMap.get(hId) || {};
      const dynamicRatingStats = computeDynamicStayRating(s.reviews);

      return {
        id: hId,
        _id: hId,
        name: h.name,
        email: h.email,
        phone: h.phone,
        avatar: h.avatar,
        role: h.role,
        status: h.status,
        hasProperty: Boolean(s._id || s.title),
        propertyName: s.title || '',
        propertyType: s.type || '',
        genderType: s.genderType || '',
        foodIncluded: Boolean(s.foodIncluded),
        foodPlans: Array.isArray(s.foodPlans) ? s.foodPlans : [],
        foodMenuPhoto: s.foodMenuPhoto || '',
        location: s.location || '',
        address: s.address || '',
        city: s.city || '',
        state: s.state || '',
        roadArea: s.roadArea || '',
        pincode: s.pincode || '',
        latitude: s.latitude,
        longitude: s.longitude,
        description: s.description || '',
        instagramVideoUrl: s.instagramVideoUrl || '',
        availableRooms: s.availableRooms || 0,
        totalRooms: s.totalRooms || 0,
        price: s.price ? `₹${Number(s.price).toLocaleString('en-IN')}` : '₹4,000',
        rateUnit: s.rateUnit || '/month',
        rating: dynamicRatingStats.rating,
        reviewsCount: dynamicRatingStats.reviewsCount,
        image: s.image || '',
        images: [],
        rooms: (s.rooms || []).map((rm) => ({
          _id: rm._id,
          roomNumber: rm.roomNumber,
          type: rm.type,
          price: rm.price,
          rateUnit: rm.rateUnit,
          capacity: rm.capacity,
          status: rm.status,
        })),
        roomRates: (s.roomRates || []).map((rr) => ({
          _id: rr._id,
          type: rr.type,
          price: rr.price,
          rateUnit: rr.rateUnit,
          capacity: rr.capacity,
        })),
        facilities: s.facilities || [],
        rules: s.rules || [],
        subscription: h.subscription || { status: 'NONE' },
        createdAt: h.createdAt,
      };
    });

    return res.json({
      success: true,
      count: hostsList.length,
      hosts: hostsList,
    });
  } catch (error) {
    console.error('Error fetching admin hosts:', error);
    return next(error);
  }
};

export const HOST_SUMMARY_SELECT =
  '_id name email phone avatar role status isEmailVerified subscription accountId';
export const HOST_STAY_SUMMARY_SELECT = '_id title type status isPublished isApproved';

export function buildHostSummaryResponse(host, staySummary) {
  if (!host) {
    return { success: true, hasProperty: false, host: null, stay: null };
  }
  return {
    success: true,
    hasProperty: Boolean(staySummary),
    host: {
      ...host,
      _id: host._id.toString(),
      status: host.status,
    },
    stay: staySummary
      ? {
          ...staySummary,
          _id: staySummary._id.toString(),
        }
      : null,
  };
}

// @desc    Get host by email
// @route   GET /api/admin/hosts/by-email/:email
// @access  Public / Admin
export const getHostByEmail = async (req, res, next) => {
  try {
    const cleanEmail = req.params.email.trim().toLowerCase();

    // IDOR Guard: Caller must be admin or accessing their own host account
    const isAdmin =
      adminKeyIsValid(req) ||
      isAdminUser(req) ||
      req.isAdminKey;

    const callerEmail = (req.user?.email || req.hostAccount?.email || '').toLowerCase().trim();
    if (!isAdmin && cleanEmail !== callerEmail) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: You are not authorized to view another host account profile.',
      });
    }

    const isSummary = String(req.query.summary || '').toLowerCase() === 'true';
    if (isSummary) {
      const host = await Host.findOne({ email: cleanEmail })
        .select(HOST_SUMMARY_SELECT)
        .lean();

      if (!host) {
        return res.json(buildHostSummaryResponse(null, null));
      }

      const staySummary = await Stay.findOne({ hostId: host._id })
        .select(HOST_STAY_SUMMARY_SELECT)
        .lean();

      return res.json(buildHostSummaryResponse(host, staySummary));
    }

    const host = await Host.findOne({ email: cleanEmail }).lean();

    if (!host) {
      return res.json({ success: true, hasProperty: false, host: null, stay: null });
    }

    const stay = await Stay.findOne({ hostId: host._id }).lean();

    const normalizedStay = stay ? withDynamicStayRating(stay) : null;

    const mergedHost = {
      ...host,
      _id: host._id.toString(),
      status: host.status,
      ...(normalizedStay
        ? {
            propertyName: normalizedStay.title,
            title: normalizedStay.title,
            propertyType: normalizedStay.type || '',
            type: normalizedStay.type || '',
            genderType: normalizedStay.genderType || '',
            foodIncluded: Boolean(normalizedStay.foodIncluded),
            foodPlans: Array.isArray(normalizedStay.foodPlans) ? normalizedStay.foodPlans : [],
            foodMenuPhoto: normalizedStay.foodMenuPhoto || '',
            location: normalizedStay.location || '',
            address: normalizedStay.address || '',
            roadArea: normalizedStay.roadArea || '',
            city: normalizedStay.city || '',
            state: normalizedStay.state || '',
            pincode: normalizedStay.pincode || '',
            latitude: normalizedStay.latitude,
            longitude: normalizedStay.longitude,
            price: normalizedStay.price ? `₹${Number(normalizedStay.price).toLocaleString('en-IN')}` : '',
            rawPrice: normalizedStay.price,
            rateUnit: normalizedStay.rateUnit || '/month',
            rating: normalizedStay.reviewsCount > 0 ? normalizedStay.rating : null,
            reviewsCount: normalizedStay.reviewsCount,
            reviews: normalizedStay.reviews || [],
            facilities: normalizedStay.facilities || [],
            amenities: normalizedStay.facilities || [],
            rules: normalizedStay.rules || [],
            image: normalizedStay.image || '',
            images: normalizedStay.images || [],
            instagramVideoUrl: normalizedStay.instagramVideoUrl || '',
            description: normalizedStay.description || '',
            rooms: normalizedStay.rooms || [],
            roomRates: normalizedStay.roomRates || [],
            totalRooms: normalizedStay.totalRooms || 0,
            availableRooms: normalizedStay.availableRooms || 0,
            property: normalizedStay,
          }
        : {
            propertyName: '',
            title: '',
            propertyType: '',
            type: '',
            genderType: '',
            foodIncluded: false,
            foodPlans: [],
            foodMenuPhoto: '',
            location: '',
            address: '',
            roadArea: '',
            city: '',
            state: '',
            pincode: '',
            latitude: null,
            longitude: null,
            rooms: [],
            roomRates: [],
            facilities: [],
            amenities: [],
            rules: [],
            images: [],
            image: '',
            instagramVideoUrl: '',
            description: '',
            rating: null,
            reviewsCount: 0,
            reviews: [],
            totalRooms: 0,
            availableRooms: 0,
            property: null,
          }),
    };

    return res.json({
      success: true,
      hasProperty: Boolean(normalizedStay),
      host: mergedHost,
      stay: normalizedStay,
    });
  } catch (error) {
    console.error('Error getting host by email:', error);
    return next(error);
  }
};

// @desc    Register or Update Host & Property Catalog
// @route   POST /api/admin/hosts
// @access  Public / Admin
export const createHost = async (req, res, next) => {
  try {
    const {
      name,
      email,
      phone,
      password,
      propertyName,
      title,
      propertyType,
      type,
      genderType,
      foodIncluded,
      foodPlans,
      foodMenuPhoto,
      location,
      city,
      state,
      pincode,
      roadArea,
      address,
      latitude,
      longitude,
      price,
      rateUnit,
      rooms,
      roomRates,
      facilities,
      amenities,
      rules,
      image,
      images,
      instagramVideoUrl,
      description,
      status,
      upiId,
      payeeName,
      upiSettings,
    } = req.body;

    const cleanEmail = (email || req.user?.email || '').trim().toLowerCase();
    if (!cleanEmail) {
      return res.status(400).json({ success: false, message: 'Host email is required.' });
    }

    // IDOR Guard: Non-admins cannot create or overwrite properties under another host's email
    const isAdmin =
      adminKeyIsValid(req) ||
      isAdminUser(req) ||
      req.isAdminKey;

    const callerEmail = (req.user?.email || req.hostAccount?.email || '').toLowerCase().trim();
    if (!isAdmin && cleanEmail !== callerEmail) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: You can only publish or update listings for your own host account.',
      });
    }

    let host = await Host.findOne({ email: cleanEmail });

    if (!host) {
      // Security: Only admins may set initial approval status directly; non-admins always start Pending Approval
      const initialStatus = isAdmin && status && ['Active', 'Pending Approval', 'Approved', 'Rejected', 'Draft'].includes(status)
        ? status
        : 'Pending Approval';
      host = await Host.create({
        name: (name || 'Host').trim(),
        email: cleanEmail,
        password: password || 'DefaultPass@123',
        phone: phone ? phone.trim() : '',
        role: 'host',
        avatar: (name || 'HO').trim().slice(0, 2).toUpperCase(),
        status: initialStatus,
      });
    } else {
      if (name) host.name = name.trim();
      if (phone) host.phone = phone.trim();

      const wasAlreadyApproved = host.status === 'Approved';
      if (wasAlreadyApproved) {
        // One-Time Approval: Once an admin approves the host, they retain Approved status permanently across all room additions and property updates
        host.status = 'Approved';
      } else if (isAdmin && status && ['Active', 'Pending Approval', 'Approved', 'Rejected', 'Draft'].includes(status)) {
        host.status = status;
      } else if (!host.status) {
        host.status = 'Pending Approval';
      }
      await host.save();
    }

    // Also sync User account role and phone if the host has a corresponding User record
    try {
      const userUpdateFields = {
        role: 'host',
        hasProperty: true,
      };
      if (host.phone) {
        userUpdateFields.phone = host.phone;
      }
      if (host.name) {
        userUpdateFields.name = host.name;
      }
      let linkedUser = null;
      if (req.user?._id) {
        linkedUser = await User.findByIdAndUpdate(req.user._id, { $set: userUpdateFields }, { new: true });
      } else if (cleanEmail) {
        linkedUser = await User.findOneAndUpdate({ email: cleanEmail }, { $set: userUpdateFields }, { new: true });
      }

      // Phase 1 linking: keep User and Host records connected for future unified-account migration
      if (linkedUser && host) {
        if (!host.accountId || String(host.accountId) !== String(linkedUser._id)) {
          host.accountId = linkedUser._id;
          await host.save();
        }
        if (!linkedUser.hostId || String(linkedUser.hostId) !== String(host._id)) {
          linkedUser.hostId = host._id;
          await linkedUser.save();
        }
      }
    } catch (syncErr) {
      console.warn('Could not sync user profile with host details:', syncErr);
    }

    const existingStay = await Stay.findOne({ hostId: host._id });

    let processedImages = [];
    if (Array.isArray(images) && images.length > 0) {
      // Parallelize cloud uploads for all property showcase images simultaneously
      const validImages = images.filter((img) => img && typeof img === 'string');
      processedImages = (
        await Promise.all(
          validImages.map((img) => uploadSecureImage(img, 'stayin/properties'))
        )
      ).filter(Boolean);
    } else if (image && typeof image === 'string' && image.trim()) {
      const cleanPrimaryImage = await uploadSecureImage(image.trim(), 'stayin/properties');
      if (cleanPrimaryImage) processedImages = [cleanPrimaryImage];
    } else if (existingStay?.images?.length > 0) {
      processedImages = existingStay.images;
    }

    const resolvedPrimaryImage =
      processedImages[0] ||
      (image && typeof image === 'string' && (image.startsWith('http://') || image.startsWith('https://')) ? image : '') ||
      (images !== undefined ? '' : existingStay?.image) ||
      '';

    const resolvedTitle = propertyName || title || existingStay?.title || `${host.name}'s Stay`;
    const resolvedType = propertyType || type || existingStay?.type || 'PG';
    const resolvedGender = genderType || existingStay?.genderType || 'Both';
    const resolvedRoadArea = roadArea !== undefined ? roadArea : (existingStay?.roadArea || '');
    const resolvedCity = city !== undefined ? city : (existingStay?.city || '');
    const resolvedState = state !== undefined ? state : (existingStay?.state || '');
    const resolvedPincode = pincode !== undefined ? pincode : (existingStay?.pincode || '');
    const resolvedAddress = address !== undefined ? address : (existingStay?.address || '');
    const resolvedLocation =
      location ||
      (resolvedCity ? `${resolvedCity}${resolvedState ? `, ${resolvedState}` : ''}` : '') ||
      existingStay?.location ||
      'Location not specified';

    const parsedLat =
      latitude !== undefined && latitude !== null && !isNaN(Number(latitude))
        ? Number(latitude)
        : (existingStay?.latitude ?? 29.3919);
    const parsedLng =
      longitude !== undefined && longitude !== null && !isNaN(Number(longitude))
        ? Number(longitude)
        : (existingStay?.longitude ?? 79.4542);

    const parsedPrice =
      price !== undefined && price !== null
        ? typeof price === 'number'
          ? price
          : parseInt(String(price).replace(/[^0-9]/g, ''), 10) || 4000
        : (existingStay?.price ?? 4000);

    const resolvedFacilities =
      facilities !== undefined
        ? Array.isArray(facilities)
          ? facilities
          : []
        : amenities !== undefined
        ? Array.isArray(amenities)
          ? amenities
          : []
        : (existingStay?.facilities || []);

    const resolvedRules =
      rules !== undefined
        ? Array.isArray(rules)
          ? rules
          : []
        : (existingStay?.rules || []);

    const resolvedRoomRates =
      roomRates !== undefined
        ? await uploadRoomRatesMedia(roomRates, 'stayin/rooms')
        : (existingStay?.roomRates || []);

    const resolvedRooms =
      rooms !== undefined
        ? Array.isArray(rooms)
          ? rooms
          : []
        : (existingStay?.rooms || []);

    const cleanedRooms = (Array.isArray(resolvedRooms) ? resolvedRooms : []).map((rm) => ({
      ...(rm._id && mongoose.Types.ObjectId.isValid(rm._id) ? { _id: rm._id } : {}),
      roomNumber: rm.roomNumber,
      roomNumInt: rm.roomNumInt || parseInt(String(rm.roomNumber).replace(/\D/g, ''), 10) || 0,
      rateId: rm.rateId || '',
      categoryIndex: typeof rm.categoryIndex === 'number' ? rm.categoryIndex : undefined,
      type: rm.type || 'Standard',
      price: rm.price || 0,
      rateUnit: rm.rateUnit || '/month',
      capacity: Number(rm.capacity) || 1,
      floor: rm.floor || 'Floor 1',
      status: rm.status || 'Available',
    }));

    if (!isAdmin && existingStay && rooms !== undefined && hasActivePaidPlan(host)) {
      const existingRoomsCount = Array.isArray(existingStay.rooms) ? existingStay.rooms.length : 0;
      if (cleanedRooms.length !== existingRoomsCount) {
        return res.status(403).json({
          success: false,
          code: 'ROOM_COUNT_LOCKED_ACTIVE_PLAN',
          message: ROOM_COUNT_LOCKED_MESSAGE,
        });
      }
    }

    const finalTotalRooms = cleanedRooms.length > 0 ? cleanedRooms.length : (existingStay?.totalRooms || 1);
    const finalAvailRooms =
      cleanedRooms.length > 0
        ? cleanedRooms.filter((r) => r.status === 'Available').length
        : (existingStay?.availableRooms || 1);

    const startingPricing = computeLowestStartingPrice(
      resolvedRoomRates,
      cleanedRooms,
      parsedPrice,
      rateUnit || existingStay?.rateUnit || '/month'
    );

    const hasActiveSub = Boolean(
      host.subscription?.status === 'ACTIVE' &&
      host.subscription?.expiresAt &&
      new Date(host.subscription.expiresAt) > new Date()
    );
    const isApprovedHost = host.status === 'Approved';

    const existingRatingStats = computeDynamicStayRating(existingStay?.reviews);

    const stayPayload = {
      hostId: host._id,
      title: resolvedTitle,
      type: resolvedType,
      genderType: resolvedGender,
      foodIncluded:
        ['pg', 'independent room', 'hotel', 'homestay'].includes(String(resolvedType || '').trim().toLowerCase())
          ? (foodIncluded !== undefined ? Boolean(foodIncluded) : Boolean(existingStay?.foodIncluded))
          : false,
      foodPlans:
        ['pg', 'independent room'].includes(String(resolvedType || '').trim().toLowerCase()) &&
        (foodIncluded !== undefined ? Boolean(foodIncluded) : Boolean(existingStay?.foodIncluded))
          ? (Array.isArray(foodPlans)
              ? foodPlans
                  .map((fp) => ({
                    times: String(fp?.times || '').trim(),
                    price: Number(String(fp?.price || 0).replace(/[^0-9]/g, '')) || 0,
                  }))
                  .filter((fp) => fp.times && fp.price > 0)
              : (existingStay?.foodPlans || []))
          : [],
      foodMenuPhoto:
        ['pg', 'independent room', 'hotel', 'homestay'].includes(String(resolvedType || '').trim().toLowerCase()) &&
        (foodIncluded !== undefined ? Boolean(foodIncluded) : Boolean(existingStay?.foodIncluded))
          ? (foodMenuPhoto !== undefined
              ? (foodMenuPhoto ? await uploadSecureImage(foodMenuPhoto, 'stayin/food-menus') : '')
              : (existingStay?.foodMenuPhoto || ''))
          : '',
      location: resolvedLocation,
      address: resolvedAddress,
      roadArea: resolvedRoadArea,
      city: resolvedCity,
      city_normalized: (resolvedCity || '').toLowerCase().trim(),
      state: resolvedState,
      pincode: resolvedPincode,
      latitude: parsedLat,
      longitude: parsedLng,
      price: startingPricing.price,
      rateUnit: startingPricing.rateUnit,
      rating: existingRatingStats.rating,
      reviewsCount: existingRatingStats.reviewsCount,
      facilities: resolvedFacilities,
      rules: resolvedRules,
      roomRates: resolvedRoomRates,
      rooms: cleanedRooms,
      totalRooms: finalTotalRooms,
      availableRooms: finalAvailRooms,
      image: resolvedPrimaryImage,
      images: processedImages,
      instagramVideoUrl: instagramVideoUrl !== undefined ? instagramVideoUrl : (existingStay?.instagramVideoUrl || ''),
      description: description !== undefined ? description : (existingStay?.description || ''),
      isApproved: isApprovedHost,
      isPublished: isApprovedHost && hasActiveSub,
    };

    const cleanUpi = String(upiId || upiSettings?.upiId || '').trim();
    const cleanPayee = String(payeeName || upiSettings?.payeeName || host.name || resolvedTitle).trim();
    if (cleanUpi) {
      host.upiSettings = {
        upiId: cleanUpi,
        payeeName: cleanPayee,
        qrCodeUrl: host.upiSettings?.qrCodeUrl || '',
        isConfigured: true,
        isVerified: true,
        updatedAt: new Date(),
      };
      await host.save();
      stayPayload.upiSettings = host.upiSettings;
    }

    const updatedStay = await Stay.findOneAndUpdate(
      { hostId: host._id },
      { $set: stayPayload },
      { upsert: true, new: true }
    );
    invalidateStayCache();
    const updatedStayObj = updatedStay
      ? withDynamicStayRating(typeof updatedStay.toObject === 'function' ? updatedStay.toObject() : updatedStay)
      : null;

    // Property Manager setup / update / removal from Property Upload Form
    if (updatedStay?._id) {
      const existingCurr = await PropertyManagerAssignment.findOne({
        stayId: updatedStay._id,
        status: { $in: ['PENDING', 'ACTIVE'] },
      });

      if (req.body.hasManager) {
        const mgrName = String(req.body.managerName || '').trim();
        const mgrPhone = String(req.body.managerPhone || '').replace(/\D/g, '').slice(-10);
        const mgrEmail = String(req.body.managerEmail || '').trim().toLowerCase();
        if (mgrName && mgrPhone.length === 10 && mgrEmail) {
          const isSameEmail = existingCurr && existingCurr.managerEmail === mgrEmail;
          const clientBaseUrl = getPublicClientBaseUrl(req);
          const resolvedStayTitle = updatedStay.title || resolvedTitle;

          if (!isSameEmail) {
            if (existingCurr) {
              existingCurr.status = 'REMOVED';
              existingCurr.removedAt = new Date();
              existingCurr.removedBy = req.user?._id || host._id;
              existingCurr.inviteTokenHash = null;
              await existingCurr.save();
              await revokeManagerSocketRooms({
                stayId: updatedStay._id,
                managerAccountId: existingCurr.managerAccountId,
                managerEmail: existingCurr.managerEmail,
              });
            }
            const { rawToken, tokenHash } = generateInviteToken();
            const expiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000);
            const assignment = await PropertyManagerAssignment.create({
              stayId: updatedStay._id,
              ownerHostId: host._id,
              managerName: mgrName,
              managerPhone: mgrPhone,
              managerEmail: mgrEmail,
              status: 'PENDING',
              inviteTokenHash: tokenHash,
              inviteExpiresAt: expiresAt,
              invitedAt: new Date(),
            });
            await Stay.updateOne(
              { _id: updatedStay._id },
              { $set: { hasManager: true, managerAssignmentId: assignment._id } }
            );
            await recordAuditLog({
              actorId: req.user?._id || host._id,
              actorRole: 'HOST_OWNER',
              stayId: updatedStay._id,
              action: 'MANAGER_ASSIGNED',
              details: { managerEmail: mgrEmail, managerName: mgrName, status: 'PENDING', via: 'HOST_UPLOAD' },
            });
            const inviteUrl = `${clientBaseUrl}/?managerRequests=1`;
            sendManagerInviteEmail({
              managerName: mgrName,
              managerEmail: mgrEmail,
              ownerName: host.name || 'Property Owner',
              stayTitle: resolvedStayTitle,
              inviteUrl,
              expiresHours: 72,
            }).catch((err) => console.warn('[Manager Invite Email Error]:', err.message));
          } else {
            // Same manager email while updating the upload form
            existingCurr.managerName = mgrName;
            existingCurr.managerPhone = mgrPhone;

            if (existingCurr.status === 'PENDING') {
              const { rawToken, tokenHash } = generateInviteToken();
              existingCurr.inviteTokenHash = tokenHash;
              existingCurr.inviteExpiresAt = new Date(Date.now() + 72 * 60 * 60 * 1000);
              await existingCurr.save();

              const inviteUrl = `${clientBaseUrl}/?managerRequests=1`;
              sendManagerInviteEmail({
                managerName: mgrName,
                managerEmail: mgrEmail,
                ownerName: host.name || 'Property Owner',
                stayTitle: resolvedStayTitle,
                inviteUrl,
                expiresHours: 72,
              }).catch((err) => console.warn('[Manager Invite Refresh Email Error]:', err.message));
            } else if (existingCurr.status === 'ACTIVE') {
              await existingCurr.save();
              sendPropertyUpdatedToManagerEmail({
                managerEmail: mgrEmail,
                managerName: mgrName,
                ownerName: host.name || 'Property Owner',
                stayTitle: resolvedStayTitle,
                dashboardUrl: `${clientBaseUrl}/?managerRequests=1`,
              }).catch((err) => console.warn('[Manager Property Update Email Error]:', err.message));
            }
          }
        }
      } else if (req.body.hasManager === false && existingCurr) {
        existingCurr.status = 'REMOVED';
        existingCurr.removedAt = new Date();
        existingCurr.removedBy = req.user?._id || host._id;
        existingCurr.inviteTokenHash = null;
        await existingCurr.save();
        await Stay.updateOne(
          { _id: updatedStay._id },
          { $set: { hasManager: false, managerAssignmentId: null } }
        );
        await revokeManagerSocketRooms({
          stayId: updatedStay._id,
          managerAccountId: existingCurr.managerAccountId,
          managerEmail: existingCurr.managerEmail,
        });
        await recordAuditLog({
          actorId: req.user?._id || host._id,
          actorRole: 'HOST_OWNER',
          stayId: updatedStay._id,
          action: 'MANAGER_REMOVED',
          details: { managerEmail: existingCurr.managerEmail, via: 'HOST_UPLOAD' },
        });
      }
    }

    const mergedHost = {
      id: host._id.toString(),
      _id: host._id.toString(),
      name: host.name,
      email: host.email,
      phone: host.phone,
      avatar: host.avatar,
      role: host.role,
      status: host.status,
      // Property / Stay fields
      propertyName: updatedStayObj?.title || resolvedTitle,
      title: updatedStayObj?.title || resolvedTitle,
      propertyType: updatedStayObj?.type || resolvedType,
      type: updatedStayObj?.type || resolvedType,
      genderType: updatedStayObj?.genderType || resolvedGender,
      foodIncluded: Boolean(updatedStayObj?.foodIncluded ?? stayPayload.foodIncluded),
      foodPlans: Array.isArray(updatedStayObj?.foodPlans) ? updatedStayObj.foodPlans : (stayPayload.foodPlans || []),
      foodMenuPhoto: updatedStayObj?.foodMenuPhoto || stayPayload.foodMenuPhoto || '',
      location: updatedStayObj?.location || resolvedLocation,
      address: updatedStayObj?.address || resolvedAddress,
      roadArea: updatedStayObj?.roadArea || resolvedRoadArea,
      city: updatedStayObj?.city || resolvedCity,
      state: updatedStayObj?.state || resolvedState,
      pincode: updatedStayObj?.pincode || resolvedPincode,
      latitude: updatedStayObj?.latitude ?? parsedLat,
      longitude: updatedStayObj?.longitude ?? parsedLng,
      price: `₹${Number(updatedStayObj?.price ?? startingPricing.price).toLocaleString('en-IN')}`,
      rawPrice: updatedStayObj?.price ?? startingPricing.price,
      rateUnit: updatedStayObj?.rateUnit || startingPricing.rateUnit,
      rating: updatedStayObj?.rating || 0,
      reviewsCount: updatedStayObj?.reviewsCount || 0,
      facilities: updatedStayObj?.facilities || resolvedFacilities,
      amenities: updatedStayObj?.facilities || resolvedFacilities,
      rules: updatedStayObj?.rules || resolvedRules,
      image: updatedStayObj?.image || resolvedPrimaryImage,
      images: updatedStayObj?.images || processedImages,
      instagramVideoUrl: updatedStayObj?.instagramVideoUrl || '',
      description: updatedStayObj?.description || '',
      rooms: updatedStayObj?.rooms || cleanedRooms,
      roomRates: updatedStayObj?.roomRates || resolvedRoomRates,
      totalRooms: updatedStayObj?.totalRooms ?? finalTotalRooms,
      availableRooms: updatedStayObj?.availableRooms ?? finalAvailRooms,
      property: updatedStayObj,
    };

    emitToHost(cleanEmail, 'host:property_saved', { host: mergedHost, stay: updatedStayObj });
    emitToAdmin('admin:host_updated', {
      hostId: host._id.toString(),
      status: host.status,
      propertyName: updatedStay?.title || resolvedTitle,
      location: updatedStay?.location || resolvedLocation,
    });
    emitToGlobal('stay:updated', { stayId: updatedStay?._id, hostId: host._id });

    return res.status(200).json({
      success: true,
      message: 'Property details saved successfully!',
      host: mergedHost,
      stay: updatedStay,
    });
  } catch (error) {
    console.error('Error in createHost:', error);
    return next(error);
  }
};

// @desc    Approve host and stay record in database
// @route   PUT /api/admin/hosts/bulk-approve
// @access  Public / Admin
export const bulkApproveHosts = async (req, res, next) => {
  try {
    const { hostIds } = req.body;
    if (!Array.isArray(hostIds) || hostIds.length === 0) {
      return res.status(400).json({ success: false, message: 'Please provide hostIds array' });
    }

    const now = new Date();
    const [existingHosts, existingStays] = await Promise.all([
      Host.find({ _id: { $in: hostIds } }).select('_id name email subscription').lean(),
      Stay.find({ hostId: { $in: hostIds } }).select('_id hostId propertyName title type propertyType').lean(),
    ]);

    const stayByHost = new Map(existingStays.map((s) => [String(s.hostId), s]));
    const freeOfferHostIds = [];
    const regularHostIds = [];

    existingHosts.forEach((h) => {
      const st = stayByHost.get(String(h._id));
      if (shouldApplyFreeLaunchOffer(h, st, now)) {
        freeOfferHostIds.push(h._id);
      } else {
        regularHostIds.push(h._id);
      }
    });

    const freeHostFields = buildFreeOfferHostFields(now, now);
    const freeStayFields = buildFreeOfferStayFields();

    // High performance parallel bulk update without downloading large documents
    await Promise.all([
      freeOfferHostIds.length > 0
        ? Host.updateMany(
            { _id: { $in: freeOfferHostIds } },
            { $set: { status: 'Approved', ...freeHostFields } }
          )
        : Promise.resolve(),
      regularHostIds.length > 0
        ? Host.updateMany(
            { _id: { $in: regularHostIds } },
            { $set: { status: 'Approved' } }
          )
        : Promise.resolve(),
      freeOfferHostIds.length > 0
        ? Stay.updateMany(
            { hostId: { $in: freeOfferHostIds } },
            { $set: freeStayFields }
          )
        : Promise.resolve(),
      regularHostIds.length > 0
        ? Stay.updateMany(
            { hostId: { $in: regularHostIds } },
            { $set: { isApproved: true } }
          )
        : Promise.resolve(),
    ]);
    invalidateStayCache();

    hostIds.forEach((hId) => {
      const isFreeOffer = freeOfferHostIds.some((fid) => String(fid) === String(hId));
      emitToHost(hId, 'host:approved', { status: 'Approved', ...(isFreeOffer ? { isLive: true } : {}) });
    });
    emitToAdmin('admin:hosts_bulk_approved', { hostIds });
    emitToGlobal('stay:updated', { hostIds });

    // Notify approved hosts via email (fire-and-forget)
    const freeOfferSet = new Set(freeOfferHostIds.map((fid) => String(fid)));
    existingHosts.forEach((h) => {
      const st = stayByHost.get(String(h._id));
      const isLive =
        freeOfferSet.has(String(h._id)) ||
        Boolean(
          h.subscription?.status === 'ACTIVE' &&
          h.subscription?.expiresAt &&
          new Date(h.subscription.expiresAt) > now
        );
      if (h.email) {
        sendPropertyApprovedToHostEmail({
          hostEmail: h.email,
          hostName: h.name,
          propertyName: st?.propertyName || st?.title || 'Your Property',
          propertyType: st?.type || st?.propertyType || 'Stay',
          isLive,
          dashboardUrl: `${getPublicClientBaseUrl(req)}/host/dashboard`,
        }).catch((err) => console.warn('[Email Warning] Bulk property approval email failed:', err.message));
      }
    });

    return res.json({
      success: true,
      message: `Successfully approved ${hostIds.length} host${hostIds.length === 1 ? '' : 's'}!`,
      count: hostIds.length,
    });
  } catch (error) {
    console.error('Error bulk approving hosts:', error);
    return next(error);
  }
};

// @route   PUT /api/admin/hosts/:id/approve
// @access  Public / Admin
export const approveHost = async (req, res, next) => {
  try {
    const { id } = req.params;
    // Fast lightweight verification selecting only _id without transferring large stay documents
    const existingStay = await Stay.findOne({ hostId: id }).select('_id propertyName title type propertyType').lean();
    if (!existingStay) {
      return res.status(400).json({
        success: false,
        message: 'Cannot approve host: Property details have not been submitted by the host yet.',
      });
    }

    const currentHost = await Host.findById(id).select('subscription status').lean();
    if (!currentHost) return res.status(404).json({ success: false, message: 'Host not found' });

    const now = new Date();
    const grantFreeOffer = shouldApplyFreeLaunchOffer(currentHost, existingStay, now);
    const hostSetPayload = grantFreeOffer
      ? { status: 'Approved', ...buildFreeOfferHostFields(now, now) }
      : { status: 'Approved' };

    const host = await Host.findByIdAndUpdate(
      id,
      { $set: hostSetPayload },
      { new: true }
    ).select('-password');

    if (!host) return res.status(404).json({ success: false, message: 'Host not found' });

    // Ensure corresponding User account role is upgraded to 'host'
    if (host.email) {
      await User.updateOne({ email: host.email.toLowerCase() }, { $set: { role: 'host' } });
    }

    const hasActiveSub = Boolean(
      host.subscription?.status === 'ACTIVE' &&
      host.subscription?.expiresAt &&
      new Date(host.subscription.expiresAt) > now
    );

    const staySetPayload = grantFreeOffer
      ? buildFreeOfferStayFields()
      : { isApproved: true, isPublished: hasActiveSub };

    // Fast update without serializing or downloading multi-megabyte stay media
    await Stay.updateOne(
      { hostId: host._id },
      { $set: staySetPayload }
    );
    invalidateStayCache();

    emitToHost([host.email, host._id.toString()], 'host:approved', {
      status: 'Approved',
      isLive: hasActiveSub,
      hostId: host._id.toString(),
    });
    emitToHost([host.email, host._id.toString()], 'host:status_updated', {
      status: 'Approved',
      isLive: hasActiveSub,
      hostId: host._id.toString(),
    });
    emitToAdmin('admin:host_approved', {
      hostId: host._id.toString(),
      status: 'Approved',
    });
    emitToGlobal('stay:updated', { stayId: existingStay._id, hostId: host._id });

    // Notify host via email that their property was approved
    if (host.email) {
      sendPropertyApprovedToHostEmail({
        hostEmail: host.email,
        hostName: host.name,
        propertyName: existingStay.propertyName || existingStay.title || 'Your Property',
        propertyType: existingStay.type || existingStay.propertyType || 'Stay',
        isLive: hasActiveSub,
        dashboardUrl: `${getPublicClientBaseUrl(req)}/host/dashboard`,
      }).catch((emailErr) => {
        console.warn('[Email Warning] Property approval email to host failed:', emailErr.message);
      });
    }

    return res.json({
      success: true,
      message: hasActiveSub
        ? 'Property approved and live on website!'
        : 'Property approved and saved in database! It will go live once an active subscription plan is purchased and verified.',
      host,
      isLive: hasActiveSub,
    });
  } catch (error) {
    console.error('Error approving host:', error);
    return next(error);
  }
};

// @desc    Disapprove host (reset approved property back to Waiting for Approval)
// @route   PUT /api/admin/hosts/:id/disapprove
// @access  Public / Admin
export const disapproveHost = async (req, res, next) => {
  try {
    const { id } = req.params;
    const host = await Host.findByIdAndUpdate(
      id,
      { $set: { status: 'Pending Approval' } },
      { new: true }
    );

    if (!host) return res.status(404).json({ success: false, message: 'Host not found' });

    if (host.email) {
      await User.updateOne({ email: host.email.toLowerCase() }, { $set: { role: 'host' } });
    }

    await Stay.updateMany(
      { hostId: host._id },
      { $set: { isApproved: false, isPublished: false } }
    );

    const stayDoc = await Stay.findOne({ hostId: host._id }).select('_id').lean();
    if (host.email) {
      emitToHost(host.email, 'host:status_updated', {
        status: 'Pending Approval',
        isApproved: false,
      });
    }
    if (stayDoc?._id) {
      emitToGlobal('stay:updated', { stayId: stayDoc._id, hostId: host._id });
    }

    return res.json({
      success: true,
      message: 'Host property reset to Waiting for Approval.',
      host,
    });
  } catch (error) {
    console.error('Error disapproving host:', error);
    return next(error);
  }
};

// @desc    Reject host
// @route   PUT /api/admin/hosts/:id/reject
// @access  Public / Admin
export const rejectHost = async (req, res, next) => {
  try {
    const { id } = req.params;
    const host = await Host.findByIdAndUpdate(
      id,
      { $set: { status: 'Rejected' } },
      { new: true }
    );

    if (!host) return res.status(404).json({ success: false, message: 'Host not found' });

    // Ensure corresponding User account role is upgraded to 'host'
    if (host.email) {
      await User.updateOne({ email: host.email.toLowerCase() }, { $set: { role: 'host' } });
    }

    await Stay.updateMany({ hostId: host._id }, { $set: { isApproved: false, isPublished: false } });

    if (host.email) {
      const rejectedStay = await Stay.findOne({ hostId: host._id }).select('propertyName title type propertyType').lean();
      sendPropertyRejectedToHostEmail({
        hostEmail: host.email,
        hostName: host.name || 'Host',
        propertyName: rejectedStay?.propertyName || rejectedStay?.title || 'Your Property',
        propertyType: rejectedStay?.type || rejectedStay?.propertyType || 'Stay',
        rejectionReason: req.body?.reason || 'Please review your property details and re-submit for verification.',
        dashboardUrl: `${getPublicClientBaseUrl(req)}/host/dashboard`,
      }).catch((emailErr) => {
        console.warn('[Email Warning] Property rejection email to host failed:', emailErr.message);
      });
    }

    // Real-time synchronization to host & admin
    emitToHost([host.email, host._id.toString()], 'host:status_updated', {
      status: 'Rejected',
      isApproved: false,
      hostId: host._id.toString(),
    });
    emitToHost([host.email, host._id.toString()], 'host:rejected', {
      status: 'Rejected',
      isApproved: false,
      hostId: host._id.toString(),
    });
    emitToAdmin('admin:host_rejected', {
      hostId: host._id.toString(),
      status: 'Rejected',
      isApproved: false,
    });
    emitToGlobal('stay:updated', { hostId: host._id });

    return res.json({ success: true, message: 'Host application rejected.' });
  } catch (error) {
    console.error('Error rejecting host:', error);
    return next(error);
  }
};

// @desc    Get all occupants for a host directly from Booking collection
// @route   GET /api/admin/hosts/my-guests/:email
// @access  Public / Host
export const getHostGuests = async (req, res, next) => {
  try {
    const cleanEmail = req.params.email.trim().toLowerCase();

    // IDOR Guard: Verify caller is admin or querying their own guest roster
    const isAdmin =
      adminKeyIsValid(req) ||
      isAdminUser(req) ||
      req.isAdminKey;

    const callerEmail = (req.user?.email || req.hostAccount?.email || '').toLowerCase().trim();
    if (!isAdmin && cleanEmail !== callerEmail) {
      return res.status(403).json({
        success: false,
        message: 'Access denied: You are not authorized to view guest records for another host.',
      });
    }

    const host = await Host.findOne({ email: cleanEmail }).lean();
    const activeManagedAssignments = await PropertyManagerAssignment.find({
      status: 'ACTIVE',
      $or: [
        { managerEmail: cleanEmail },
        ...(host?._id ? [{ managerAccountId: host._id }] : []),
      ],
    })
      .select('stayId')
      .lean();
    const managedStayIds = activeManagedAssignments.map((a) => a.stayId);

    if (!host && managedStayIds.length === 0) {
      return res.json({ success: true, count: 0, guests: [] });
    }

    const hostStays = host ? await Stay.find({ hostId: host._id }).select('_id').lean() : [];
    const stayIds = [...hostStays.map((s) => s._id), ...managedStayIds];

    const scopeOr = [];
    if (host?._id) scopeOr.push({ hostId: host._id });
    if (stayIds.length > 0) scopeOr.push({ stayId: { $in: stayIds } });

    const now = new Date();
    const tenMinsAgo = new Date(now.getTime() - 10 * 60 * 1000);
    const rawBookings = await Booking.find({
      $and: [
        { $or: scopeOr },
        {
          $or: [
            { status: { $nin: ['CANCELLED', 'REJECTED'] } },
            { status: 'CANCELLED', paymentDeadline: { $gt: now } },
            { status: 'CANCELLED', paymentDeadline: null, updatedAt: { $gt: tenMinsAgo } },
            { status: 'CANCELLED', paymentDeadline: { $exists: false }, updatedAt: { $gt: tenMinsAgo } },
          ],
        },
      ],
    })
      .sort({ createdAt: -1 })
      .lean();

    const bookings = [];
    for (const b of rawBookings) {
      if (b.status === 'EXPIRED') continue;
      if (isBookingRequestExpired(b)) {
        Booking.findByIdAndUpdate(b._id, { $set: { status: 'EXPIRED', paymentStatus: 'FAILED' } }).catch(() => {});
        continue;
      }
      const isOfflineGuest = Boolean(
        b.bookingSource === 'OFFLINE_HOST' ||
        b.source === 'offline' ||
        b.paymentMethod === 'OFFLINE'
      );
      if (
        !isOfflineGuest &&
        (b.status === 'CONFIRMED' || b.status === 'CHECKED_IN' || b.upiPayment?.verificationStatus === 'VERIFIED') &&
        !b.checkInCode
      ) {
        b.checkInCode = await generateUniqueBookingPassKey();
        Booking.findByIdAndUpdate(b._id, { $set: { checkInCode: b.checkInCode } }).catch(() => {});
      }
      if (isOfflineGuest && b.checkInCode) {
        b.checkInCode = '';
        Booking.findByIdAndUpdate(b._id, { $unset: { checkInCode: 1 } }).catch(() => {});
      }
      bookings.push(b);
    }

    const guests = bookings.map((b) => ({
      _id: b._id.toString(),
      id: b._id.toString(),
      bookingId: b.bookingReferenceId,
      bookingReferenceId: b.bookingReferenceId,
      roomNumber: b.roomNumber,
      roomType: b.roomType,
      rateUnit: b.rateUnit,
      checkIn: b.checkIn,
      checkInISO: b.checkIn ? new Date(b.checkIn).toISOString() : '',
      checkOut: b.checkOut,
      checkOutISO: b.checkOut ? new Date(b.checkOut).toISOString() : '',
      bookedMonths: Array.isArray(b.bookedMonths) ? b.bookedMonths : [],
      bookedDates: Array.isArray(b.bookedDates) ? b.bookedDates : [],
      durationMonths: Array.isArray(b.bookedMonths) && b.bookedMonths.length > 0 ? b.bookedMonths.length : undefined,
      email: b.email,
      guestEmail: b.email,
      fullName: b.fullName,
      userName: b.fullName,
      guestName: b.fullName,
      phone: b.phone,
      guestPhone: b.phone,
      userPhone: b.phone,
      aadharPhoto: b.aadharPhoto || '',
      guestAadharPhoto: b.aadharPhoto || '',
      personCount: b.personCount || 1,
      gender: b.gender,
      duration: b.durationDisplay || (b.rateUnit && b.rateUnit.includes('night') ? '1 Night' : '1 Month'),
      durationDisplay: b.durationDisplay || (b.rateUnit && b.rateUnit.includes('night') ? '1 Night' : '1 Month'),
      totalAmount: b.totalAmount,
      paidAmount: b.paidAmount !== undefined ? b.paidAmount : b.totalAmount,
      balanceDue: Number(b.balanceDue || 0),
      paymentPlan: b.paymentPlan || 'FULL',
      stayTitle: b.stayTitle,
      status: b.status,
      paymentStatus: b.paymentStatus || (b.bookingSource === 'OFFLINE_HOST' ? 'PAID' : 'PENDING'),
      paymentMethod: b.paymentMethod || (b.bookingSource === 'ONLINE' ? 'ONLINE' : 'OFFLINE'),
      bookingSource: b.bookingSource,
      upiPayment: b.upiPayment || null,
      activeExtension: b.activeExtension || null,
      paymentHistory: Array.isArray(b.paymentHistory) ? b.paymentHistory : [],
      transactionRef: b.upiPayment?.transactionRef || b.transactionRef || '',
      receiptUrl: b.upiPayment?.receiptUrl || b.receiptUrl || '',
      paymentDeadline: b.paymentDeadline || null,
      approvedAt: b.approvedAt || null,
      checkInCode: (b.bookingSource === 'OFFLINE_HOST' || b.source === 'offline' || b.paymentMethod === 'OFFLINE') ? '' : (b.checkInCode || ''),
      createdAt: b.createdAt,
    }));

    return res.json({
      success: true,
      count: guests.length,
      guests,
    });
  } catch (error) {
    console.error('Error fetching host guests:', error);
    return next(error);
  }
};

// @desc    Delete host and cascade clean property, bookings, and payments
// @route   DELETE /api/admin/hosts/:id
// @access  Public / Admin
export const deleteHost = async (req, res, next) => {
  try {
    const { id } = req.params;
    const host = await Host.findByIdAndDelete(id);

    if (host) {
      await Stay.deleteMany({ hostId: host._id });
      await Booking.deleteMany({ hostId: host._id });
      await Payment.deleteMany({ hostId: host._id });
    }
    invalidateStayCache();

    return res.json({
      success: true,
      message: 'Host and associated catalog deleted permanently.',
    });
  } catch (error) {
    console.error('Error deleting host:', error);
    return next(error);
  }
};

// @desc    Get platform stats summary
// @route   GET /api/admin/stats
// @access  Public / Admin
export const getStats = async (req, res, next) => {
  try {
    const totalUsers = await User.countDocuments({ role: { $ne: 'host' } });
    const totalHosts = await Host.countDocuments();
    const totalStays = await Stay.countDocuments();
    const totalBookings = await Booking.countDocuments();

    return res.json({
      success: true,
      stats: {
        totalUsers,
        totalHosts,
        totalStays,
        totalBookings,
        activeLocations: 6,
        satisfactionRate: '98.6%',
      },
    });
  } catch (error) {
    console.error('Error fetching admin stats:', error);
    return next(error);
  }
};

// @desc    Admin Impersonation Login
// @route   POST /api/admin/impersonate
// @access  Public / Admin
export const impersonateAccount = async (req, res, next) => {
  try {
    const { email, targetEmail, role, targetRole, id, _id } = req.body;
    const cleanEmail = (targetEmail || email || '').toLowerCase().trim();
    const isHost = (targetRole || role) === 'host';
    const targetId = id || _id;

    let targetAccount = null;

    if (isHost) {
      targetAccount = targetId && mongoose.Types.ObjectId.isValid(targetId)
        ? await Host.findById(targetId)
        : await Host.findOne({ email: cleanEmail });

      if (!targetAccount) return res.status(404).json({ message: 'Host not found' });

      const safeHost = {
        _id: targetAccount._id.toString(),
        id: targetAccount._id.toString(),
        name: targetAccount.name,
        email: targetAccount.email,
        phone: targetAccount.phone,
        role: 'host',
        status: targetAccount.status,
      };

      return res.json({
        success: true,
        user: safeHost,
        token: generateToken(safeHost),
      });
    }

    targetAccount = targetId && mongoose.Types.ObjectId.isValid(targetId)
      ? await User.findById(targetId)
      : await User.findOne({ email: cleanEmail });

    if (!targetAccount) return res.status(404).json({ message: 'User not found' });

    const safeUser = {
      _id: targetAccount._id.toString(),
      id: targetAccount._id.toString(),
      name: targetAccount.name,
      email: targetAccount.email,
      phone: targetAccount.phone,
      role: 'user',
    };

    return res.json({
      success: true,
      user: safeUser,
      token: generateToken(safeUser),
    });
  } catch (error) {
    console.error('Impersonate Account Error:', error);
    return next(error);
  }
};

// @desc    Create a nearby university entry
// @route   POST /api/enter/universities
// @access  Private (Admin)
export const createUniversity = async (req, res, next) => {
  try {
    const name = String(req.body?.name || '').trim();
    const city = String(req.body?.city || '').trim();
    if (!name || !city) {
      return res.status(400).json({ success: false, message: 'University name and city are required.' });
    }
    const university = await University.create({ name, city });
    return res.status(201).json({ success: true, university });
  } catch (error) {
    return next(error);
  }
};

// @desc    Delete a nearby university entry
// @route   DELETE /api/enter/universities/:id
// @access  Private (Admin)
export const deleteUniversity = async (req, res, next) => {
  try {
    const deleted = await University.findByIdAndDelete(req.params.id);
    if (!deleted) {
      return res.status(404).json({ success: false, message: 'University not found.' });
    }
    return res.json({ success: true, message: 'University removed.' });
  } catch (error) {
    return next(error);
  }
};