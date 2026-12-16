import mongoose from 'mongoose';
import { Wishlist } from '../models/Wishlist.js';
import { Stay } from '../models/Stay.js';
import { Host } from '../models/Host.js';
import {
  PUBLIC_LIST_EXCLUSION_PROJECTION,
  formatPublicStayForList,
} from './stayController.js';

function isStayAvailableForWishlist(stay) {
  if (!stay || stay.isPublished !== true) return false;
  const hostStatus =
    stay.hostId && typeof stay.hostId === 'object' ? stay.hostId.status : null;
  if (!hostStatus) return true;
  if (hostStatus === 'Approved') return true;
  if (hostStatus === 'Active' && stay.isApproved === true) return true;
  return false;
}

// @desc    Get authenticated user's wishlist
// @route   GET /api/wishlist
// @access  Private
export const getWishlist = async (req, res, next) => {
  try {
    const userId = req.user?._id;
    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
      return res.json([]);
    }

    const items = await Wishlist.find({ userId })
      .populate({
        path: 'stayId',
        select: PUBLIC_LIST_EXCLUSION_PROJECTION,
        populate: { path: 'hostId', select: 'name email phone avatar status' },
      })
      .sort({ createdAt: -1 })
      .lean();

    // Clean up orphaned wishlist documents (where stay was deleted)
    const orphanedIds = items
      .filter((item) => !item.stayId)
      .map((item) => item._id);
    if (orphanedIds.length > 0) {
      Wishlist.deleteMany({ _id: { $in: orphanedIds } }).catch((err) =>
        console.warn('Clean up orphaned wishlist error:', err)
      );
    }

    // Only return stays that exist, are published/live, and have an approved host
    const liveItems = items.filter((item) => isStayAvailableForWishlist(item.stayId));

    const formatted = liveItems.map((item) => {
      const compactStay = formatPublicStayForList(item.stayId);
      const cover = compactStay.image || (Array.isArray(compactStay.images) && compactStay.images[0]) || '';
      return {
        ...compactStay,
        image: cover,
        images: cover ? [cover] : [],
        _id: compactStay._id.toString(),
        id: compactStay._id.toString(),
        wishlistId: item._id.toString(),
      };
    });

    return res.json(formatted);
  } catch (error) {
    console.error('getWishlist Error:', error);
    return next(error);
  }
};

// @desc    Toggle stay in user wishlist (supports explicit idempotent add/remove action)
// @route   POST /api/wishlist/toggle
// @access  Private
export const toggleWishlist = async (req, res, next) => {
  try {
    const { stay, stayId: rawStayId, action } = req.body;
    const targetStayId = rawStayId || stay?._id;

    if (!targetStayId || !mongoose.Types.ObjectId.isValid(targetStayId)) {
      return res.status(400).json({ message: 'Valid stayId is required.' });
    }

    const userId = req.user?._id;
    if (!userId) {
      return res.status(401).json({ message: 'Authentication required.' });
    }

    if (action === 'remove') {
      await Wishlist.deleteMany({ userId, stayId: targetStayId });
      return res.json({
        success: true,
        inWishlist: false,
        stayId: targetStayId,
        message: 'Removed from wishlist',
      });
    }

    if (action !== 'add') {
      const existing = await Wishlist.findOne({ userId, stayId: targetStayId });
      if (existing) {
        await Wishlist.deleteOne({ _id: existing._id });
        return res.json({
          success: true,
          inWishlist: false,
          stayId: targetStayId,
          message: 'Removed from wishlist',
        });
      }
    }

    // Validate stay is live and approved before adding
    const targetStay = await Stay.findById(targetStayId).populate('hostId', 'status').lean();
    if (!isStayAvailableForWishlist(targetStay)) {
      return res.status(400).json({
        success: false,
        message: 'This property is not currently live or approved by admin.',
      });
    }

    try {
      await Wishlist.findOneAndUpdate(
        { userId, stayId: targetStayId },
        { $setOnInsert: { userId, stayId: targetStayId } },
        { upsert: true, new: true }
      );
    } catch (insertErr) {
      // Concurrent first-time insert already saved this entry
      if (insertErr?.code !== 11000) {
        throw insertErr;
      }
    }

    return res.json({
      success: true,
      inWishlist: true,
      stayId: targetStayId,
      message: 'Added to wishlist',
    });
  } catch (error) {
    console.error('toggleWishlist Error:', error);
    return next(error);
  }
};

// @desc    Remove stay from wishlist
// @route   DELETE /api/wishlist/:stayId
// @access  Private
export const removeFromWishlist = async (req, res, next) => {
  try {
    const { stayId } = req.params;
    const userId = req.user?._id;

    if (!stayId || !mongoose.Types.ObjectId.isValid(stayId)) {
      return res.status(400).json({ message: 'Valid stayId is required.' });
    }

    await Wishlist.deleteMany({ userId, stayId });

    return res.json({ success: true, message: 'Removed from wishlist' });
  } catch (error) {
    console.error('removeFromWishlist Error:', error);
    return next(error);
  }
};