import mongoose from 'mongoose';

const reviewSchema = new mongoose.Schema(
  {
    userId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    userName: { type: String, required: true, trim: true },
    userAvatar: { type: String, default: '' },
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, required: true, trim: true },
  },
  { timestamps: true }
);

const roomSchema = new mongoose.Schema(
  {
    roomNumber: { type: String, required: true, trim: true },
    roomNumInt: { type: Number },
    rateId: { type: String, default: '', trim: true },
    categoryIndex: { type: Number },
    type: { type: String, required: true, default: 'Standard' },
    price: { type: mongoose.Schema.Types.Mixed, required: true, default: 0 },
    rateUnit: { type: String, default: '/month' },
    floor: { type: String, default: 'Floor 1' },
    capacity: { type: Number, default: 1, min: 1, max: 10 },
    status: {
      type: String,
      enum: ['Available', 'Occupied', 'Maintenance', 'Booked'],
      default: 'Available',
    },
  },
  { _id: true, strict: true }
);

const staySchema = new mongoose.Schema(
  {
    // Host Identity Reference
    hostId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Host',
      required: true,
      index: true,
    },
    hasManager: {
      type: Boolean,
      default: false,
    },
    managerAssignmentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'PropertyManagerAssignment',
      default: null,
    },

    // Property Overview
    title: {
      type: String,
      required: [true, 'Please provide a property title'],
      trim: true,
    },
    type: {
      type: String,
      required: true,
      default: 'PG',
    },
    genderType: {
      type: String,
      enum: ['Boys', 'Girls', 'Both', 'Unisex', 'Family', 'Male', 'Female'],
      default: 'Both',
    },
    foodIncluded: {
      type: Boolean,
      default: false,
    },
    foodPlans: {
      type: [
        {
          times: { type: String, trim: true, default: '3 Time' },
          price: { type: Number, default: 0 },
        },
      ],
      default: [],
    },
    foodMenuPhoto: {
      type: String,
      default: '',
    },
    foodMenuPhotos: {
      type: [String],
      default: [],
    },
    description: {
      type: String,
      default: '',
      trim: true,
    },

    // Location & GeoJSON
    location: {
      type: String,
      required: [true, 'Please provide location description'],
      trim: true,
    },
    address: { type: String, trim: true, default: '' },
    roadArea: { type: String, trim: true, default: '' },
    city: { type: String, required: true, trim: true, index: true },
    city_normalized: {
      type: String,
      lowercase: true,
      trim: true,
      index: true,
      default: '',
    },
    state: { type: String, trim: true, default: '' },
    pincode: { type: String, trim: true, default: '' },
    locationGeo: {
      type: {
        type: String,
        enum: ['Point'],
        default: 'Point',
      },
      coordinates: {
        type: [Number], // [longitude, latitude]
        default: [0, 0],
      },
    },
    latitude: { type: Number },
    longitude: { type: Number },

    // Pricing & Rating
    price: {
      type: mongoose.Schema.Types.Mixed,
      required: true,
      default: 0,
    },
    rateUnit: {
      type: String,
      default: '/month',
    },
    gstConfig: {
      enabled: { type: Boolean, default: true },
      isExempt: { type: Boolean, default: false },
      exemptReason: { type: String, trim: true, default: '' },
      gstin: { type: String, trim: true, uppercase: true, default: '' },
      supplierState: { type: String, trim: true, default: '' },
      supplyType: {
        type: String,
        enum: ['AUTO', 'INTRA_STATE', 'INTER_STATE'],
        default: 'AUTO',
      },
      liabilityParty: {
        type: String,
        enum: ['HOST', 'PLATFORM_ECO', 'PENDING_CA_CONFIRMATION', 'EXEMPT', 'UNCONFIGURED'],
        default: 'PENDING_CA_CONFIRMATION',
      },
      effectiveFrom: { type: Date, default: null },
      ruleSetId: { type: String, trim: true, default: 'IN_ACCOMMODATION_GST_2026_V1' },
    },
    rating: {
      type: Number,
      default: 0,
    },
    reviewsCount: {
      type: Number,
      default: 0,
    },
    reviews: [reviewSchema],
    badge: {
      type: String,
      default: 'VERIFIED HOST',
    },

    // Features, Rules & Assets
    facilities: [{ type: String, trim: true }],
    tags: [{ type: String, trim: true }],
    rules: [{ type: String, trim: true }],
    image: { type: String, default: '' },
    images: [{ type: String }],
    instagramVideoUrl: { type: String, default: '' },

    // Room Inventory
    availableRooms: { type: Number, default: 1, min: 0 },
    totalRooms: { type: Number, default: 1, min: 0 },
    roomRates: [
      new mongoose.Schema(
        {
          id: { type: String },
          type: { type: String },
          price: { type: mongoose.Schema.Types.Mixed, default: 0 },
          rateUnit: { type: String, default: '' },
          capacity: { type: Number, default: 1, min: 1, max: 10 },
          photos: { type: mongoose.Schema.Types.Mixed, default: [] },
          images: [{ type: String }],
        },
        { _id: true }
      ),
    ],
    rooms: [roomSchema],

    isApproved: {
      type: Boolean,
      default: false,
      index: true,
    },
    isPublished: {
      type: Boolean,
      default: false,
      index: true,
    },
    upiSettings: {
      upiId: { type: String, trim: true, default: '' },
      payeeName: { type: String, trim: true, default: '' },
      qrCodeUrl: { type: String, default: '' },
      isConfigured: { type: Boolean, default: false },
    },
    revenueResetSettings: {
      resetAt: { type: Date, default: null },
      baselineTotal: { type: Number, default: 0 },
      baselineOnline: { type: Number, default: 0 },
      baselineOffline: { type: Number, default: 0 },
    },
    subscription: {
      status: {
        type: String,
        enum: ['ACTIVE', 'EXPIRED', 'NONE'],
        default: 'NONE',
        index: true,
      },
      planCode: { type: String, default: 'none' },
      planLabel: { type: String, default: '' },
      expiresAt: { type: Date, default: null, index: true },
    },
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

/**
 * Computes the lowest starting rate from roomRates or individual rooms.
 * Normalizes string/number inputs (e.g., "₹4,000" -> 4000) and pairs it with
 * the appropriate rateUnit (e.g., "/month" or "/night").
 */
export function computeLowestStartingPrice(roomRates = [], rooms = [], fallbackPrice = 0, fallbackUnit = '/month') {
  const candidateRates = [];

  if (Array.isArray(roomRates)) {
    for (const r of roomRates) {
      if (!r) continue;
      const parsed = parseInt(String(r.price || '').replace(/[^0-9]/g, ''), 10);
      if (!isNaN(parsed) && parsed > 0) {
        candidateRates.push({
          price: parsed,
          rateUnit: r.rateUnit || fallbackUnit || '/month',
        });
      }
    }
  }

  if (candidateRates.length === 0 && Array.isArray(rooms)) {
    for (const rm of rooms) {
      if (!rm) continue;
      const parsed = parseInt(String(rm.price || '').replace(/[^0-9]/g, ''), 10);
      if (!isNaN(parsed) && parsed > 0) {
        candidateRates.push({
          price: parsed,
          rateUnit: rm.rateUnit || fallbackUnit || '/month',
        });
      }
    }
  }

  if (candidateRates.length > 0) {
    candidateRates.sort((a, b) => a.price - b.price);
    return {
      price: candidateRates[0].price,
      rateUnit: candidateRates[0].rateUnit,
    };
  }

  const parsedFallback = parseInt(String(fallbackPrice || '').replace(/[^0-9]/g, ''), 10);
  return {
    price: !isNaN(parsedFallback) && parsedFallback > 0 ? parsedFallback : 4000,
    rateUnit: fallbackUnit || '/month',
  };
}

// Pre-save hook: Automatic sync of latitude/longitude into GeoJSON format & starting price
staySchema.pre('save', function (next) {
  if (this.latitude != null && this.longitude != null) {
    this.locationGeo = {
      type: 'Point',
      coordinates: [Number(this.longitude), Number(this.latitude)],
    };
  }

  // Keep city_normalized in sync
  if (this.city) {
    this.city_normalized = this.city.toLowerCase().trim();
  }

  // Automatically sync root starting price and rateUnit from lowest room category / room
  const starting = computeLowestStartingPrice(this.roomRates, this.rooms, this.price, this.rateUnit);
  this.price = starting.price;
  this.rateUnit = starting.rateUnit;

  next();
});

// Pre-findOneAndUpdate hook: Keep root price & rateUnit synced on atomic updates
staySchema.pre('findOneAndUpdate', function (next) {
  const update = this.getUpdate();
  if (!update) return next();

  const target = update.$set || update;
  if (target?.city) {
    const normalized = target.city.toLowerCase().trim();
    if (update.$set) update.$set.city_normalized = normalized;
    else update.city_normalized = normalized;
  }

  if (target?.roomRates || target?.rooms || target?.price) {
    const starting = computeLowestStartingPrice(
      target.roomRates,
      target.rooms,
      target.price,
      target.rateUnit
    );
    if (update.$set) {
      update.$set.price = starting.price;
      if (starting.rateUnit) update.$set.rateUnit = starting.rateUnit;
    } else {
      update.price = starting.price;
      if (starting.rateUnit) update.rateUnit = starting.rateUnit;
    }
  }
  next();
});

// ESR-Compliant Query Indexes for MongoDB Atlas
staySchema.index({ locationGeo: '2dsphere' });
staySchema.index({ hostId: 1, isPublished: 1, createdAt: -1 });
staySchema.index({
  isPublished: 1,
  isApproved: 1,
  'subscription.status': 1,
  'subscription.expiresAt': 1,
  createdAt: -1,
});

// High-concurrency compound indexes following ESR (Equality -> Sort -> Range)
staySchema.index({
  isPublished: 1,
  isApproved: 1,
  'subscription.status': 1,
  city_normalized: 1,
  price: 1,
  rating: -1,
});

staySchema.index({
  isPublished: 1,
  isApproved: 1,
  'subscription.status': 1,
  city: 1,
  price: 1,
  rating: -1,
});

staySchema.index({
  isPublished: 1,
  isApproved: 1,
  'subscription.status': 1,
  type: 1,
  price: 1,
  rating: -1,
});

staySchema.index({ location: 'text', title: 'text', city: 'text', description: 'text' });

export const Stay = mongoose.model('Stay', staySchema);