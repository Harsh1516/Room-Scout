import mongoose from 'mongoose';

const bookingSchema = new mongoose.Schema(
  {
    // Relational Entity References
    stayId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Stay',
      required: true,
      index: true,
    },
    hostId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Host',
      required: true,
      index: true,
    },
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    stayTitle: {
      type: String,
      trim: true,
      default: 'Room Reservation',
    },
    location: {
      type: String,
      trim: true,
      default: '',
    },

    // Guest Profile
    fullName: {
      type: String,
      required: [true, 'Guest full name is required'],
      trim: true,
    },
    email: {
      type: String,
      lowercase: true,
      trim: true,
      default: '',
    },
    phone: {
      type: String,
      required: [true, 'Guest phone number is required'],
      trim: true,
    },
    gender: {
      type: String,
      enum: ['Male', 'Female', 'Other'],
      default: 'Other',
    },
    aadharPhoto: {
      type: String,
      default: '',
    },

    // Reservation & Room Schedule (Strict Range Model)
    roomNumber: {
      type: String,
      required: true,
      trim: true,
    },
    roomType: {
      type: String,
      trim: true,
      default: 'Standard',
    },
    rateUnit: {
      type: String,
      enum: ['/night', '/month'],
      default: '/month',
    },
    checkIn: {
      type: Date,
      required: [true, 'Check-in date timestamp is required'],
      index: true,
    },
    checkOut: {
      type: Date,
      required: [true, 'Check-out date timestamp is required'],
      index: true,
    },
    durationDisplay: {
      type: String,
      default: '',
    },
    bookedDates: {
      type: [String],
      default: [],
    },
    bookedMonths: {
      type: [String],
      default: [],
    },

    // Occupancy & Billing
    personCount: {
      type: Number,
      default: 1,
      min: 1,
    },
    foodPlan: {
      times: { type: String, trim: true, default: '' },
      price: { type: Number, default: 0, min: 0 },
    },
    totalAmount: {
      type: Number,
      required: true,
      default: 0,
      min: 0,
    },

    // Identifiers & Status
    bookingReferenceId: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },
    checkInCode: {
      type: String,
      trim: true,
      default: '',
      index: true,
    },
    bookingSource: {
      type: String,
      enum: ['ONLINE', 'ONLINE_USER', 'OFFLINE_HOST', 'WALK_IN', 'ADMIN'],
      default: 'ONLINE',
      index: true,
    },
    status: {
      type: String,
      enum: ['PENDING', 'AWAITING_PAYMENT', 'CONFIRMED', 'CHECKED_IN', 'CHECKED_OUT', 'CANCELLED', 'REJECTED', 'EXPIRED'],
      default: 'CONFIRMED',
      index: true,
    },
    checkedOutAt: {
      type: Date,
      default: null,
    },
    lastPaymentVerifiedAt: {
      type: Date,
      default: null,
    },
    paymentDeadline: {
      type: Date,
      default: null,
      index: true,
    },
    approvedAt: {
      type: Date,
      default: null,
    },
    nightlyBilled: {
      type: Boolean,
      default: false,
      index: true,
    },
    nightlyBilledNights: {
      type: Number,
      default: 0,
    },
    paymentReRequested: {
      type: Boolean,
      default: false,
      index: true,
    },
    paymentReRequestedAt: {
      type: Date,
      default: null,
    },
    isTimedOut: {
      type: Boolean,
      default: false,
      index: true,
    },

    // Payment Tracking
    paymentStatus: {
      type: String,
      enum: ['UNPAID', 'PENDING', 'PARTIALLY_PAID', 'PAID', 'FAILED', 'REFUND_PENDING', 'REFUNDED', 'COMPLETED'],
      default: 'UNPAID',
      index: true,
    },
    paymentPlan: {
      type: String,
      enum: ['FULL', 'ADVANCE_500'],
      default: 'FULL',
    },
    paidAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    balanceDue: {
      type: Number,
      default: 0,
      min: 0,
    },
    paymentMethod: {
      type: String,
      enum: ['ONLINE', 'UPI', 'PAY_ON_ARRIVAL', 'CASH', 'OFFLINE', 'RAZORPAY'],
      default: 'OFFLINE',
    },
    upiPayment: {
      upiId: { type: String, trim: true, default: '' },
      payeeName: { type: String, trim: true, default: '' },
      paymentMode: {
        type: String,
        enum: ['FULL', 'ADVANCE_500'],
        default: 'FULL',
      },
      expectedAmount: { type: Number, default: 0, min: 0 },
      transactionRef: { type: String, trim: true, uppercase: true, default: '' },
      receiptUrl: { type: String, default: '' },
      verificationStatus: {
        type: String,
        enum: ['UNSUBMITTED', 'PENDING_VERIFICATION', 'VERIFIED', 'REJECTED'],
        default: 'UNSUBMITTED',
        index: true,
      },
      submittedAt: { type: Date, default: null },
      verifiedAt: { type: Date, default: null },
      verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Host', default: null },
      verificationNote: { type: String, trim: true, default: '' },
      rejectionReason: { type: String, trim: true, default: '' },
      submissionCount: { type: Number, default: 0 },
      isRecheckRequested: { type: Boolean, default: false },
    },
    pricingSnapshot: {
      version: { type: String, default: '2026.1' },
      ruleSetId: { type: String, default: 'IN_ACCOMMODATION_GST_2026_V1' },
      quoteHash: { type: String, default: '' },
      basePrice: { type: Number, default: 0 },
      baseAmount: { type: Number, default: 0 },
      foodAmount: { type: Number, default: 0 },
      rateUnit: { type: String, default: '/month' },
      unitCount: { type: Number, default: 1 },
      roomsCount: { type: Number, default: 1 },
      nightsCount: { type: Number, default: 1 },
      isTaxable: { type: Boolean, default: false },
      taxStatus: { type: String, default: 'EXEMPT' },
      exemptReason: { type: String, default: '' },
      supplyType: { type: String, default: 'INTRA_STATE' },
      placeOfSupplyState: { type: String, default: '' },
      liabilityParty: { type: String, default: 'PENDING_CA_CONFIRMATION' },
      gstRate: { type: Number, default: 0 },
      cgstRate: { type: Number, default: 0 },
      cgstAmount: { type: Number, default: 0 },
      sgstRate: { type: Number, default: 0 },
      sgstAmount: { type: Number, default: 0 },
      igstRate: { type: Number, default: 0 },
      igstAmount: { type: Number, default: 0 },
      taxes: { type: Number, default: 0 },
      maintenance: { type: Number, default: 0 },
      deposit: { type: Number, default: 0 },
      totalAmount: { type: Number, default: 0 },
      currency: { type: String, default: 'INR' },
      recipientUpiId: { type: String, default: '' },
      recipientPayeeName: { type: String, default: '' },
      lineItems: {
        type: [
          {
            roomNumber: { type: String, default: '' },
            roomType: { type: String, default: '' },
            nightDate: { type: String, default: '' },
            roomRent: { type: Number, default: 0 },
            gstRate: { type: Number, default: 0 },
            cgst: { type: Number, default: 0 },
            sgst: { type: Number, default: 0 },
            igst: { type: Number, default: 0 },
            totalGst: { type: Number, default: 0 },
          },
        ],
        default: [],
      },
      snapshotAt: { type: Date, default: Date.now },
    },
    paymentHistory: [
      {
        monthKey: { type: String, trim: true, default: '' },
        monthLabel: { type: String, trim: true, default: '' },
        roomNumber: { type: String, trim: true, default: '' },
        roomType: { type: String, trim: true, default: 'Standard' },
        amount: { type: Number, default: 0 },
        transactionRef: { type: String, trim: true, uppercase: true, default: '' },
        paymentMethod: { type: String, default: 'UPI' },
        status: { type: String, default: 'VERIFIED' },
        verifiedAt: { type: Date, default: Date.now },
        verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Host', default: null },
        isExtension: { type: Boolean, default: false },
      },
    ],
    activeExtension: {
      status: {
        type: String,
        enum: ['NONE', 'PENDING_PAYMENT', 'PENDING_VERIFICATION', 'REJECTED'],
        default: 'NONE',
      },
      targetMonths: { type: [String], default: [] },
      targetMonthLabel: { type: String, trim: true, default: '' },
      targetRoomNumber: { type: String, trim: true, default: '' },
      targetRoomType: { type: String, trim: true, default: '' },
      targetCheckIn: { type: Date, default: null },
      targetCheckOut: { type: Date, default: null },
      amount: { type: Number, default: 0 },
      transactionRef: { type: String, trim: true, uppercase: true, default: '' },
      rejectionReason: { type: String, trim: true, default: '' },
      submittedAt: { type: Date, default: null },
      requestedAt: { type: Date, default: null },
      submissionCount: { type: Number, default: 0 },
    },
    renewalNotifications: {
      cycleKey: { type: String, default: '' },
      pre5DaySent: { type: Boolean, default: false },
      pre5DaySentAt: { type: Date, default: null },
      postDaysSent: { type: [Number], default: [] },
      lastSentAt: { type: Date, default: null },
    },
    auditLog: [
      {
        action: { type: String, required: true },
        performedBy: { type: mongoose.Schema.Types.ObjectId, default: null },
        performerRole: { type: String, default: 'system' },
        timestamp: { type: Date, default: Date.now },
        details: { type: mongoose.Schema.Types.Mixed, default: {} },
        note: { type: String, default: '' },
      },
    ],
  },
  {
    timestamps: true,
    toJSON: { virtuals: true },
    toObject: { virtuals: true },
  }
);

// Normalize check-in/check-out formats
bookingSchema.pre('validate', function (next) {
  if (this.checkIn && typeof this.checkIn === 'string') {
    this.checkIn = new Date(this.checkIn);
  }
  if (this.checkOut && typeof this.checkOut === 'string') {
    this.checkOut = new Date(this.checkOut);
  }
  next();
});

// Backward-compatible Virtual Getters[cite: 4]
bookingSchema.virtual('userName').get(function () { return this.fullName; });
bookingSchema.virtual('guestName').get(function () { return this.fullName; });
bookingSchema.virtual('userEmail').get(function () { return this.email; });
bookingSchema.virtual('guestEmail').get(function () { return this.email; });
bookingSchema.virtual('userPhone').get(function () { return this.phone; });
bookingSchema.virtual('guestPhone').get(function () { return this.phone; });

// ESR-compliant compound indexes for fast conflict resolution & schedule checking
bookingSchema.index({ stayId: 1, roomNumber: 1, status: 1, checkIn: 1, checkOut: 1 });
bookingSchema.index({ stayId: 1, status: 1, checkIn: 1, checkOut: 1 });
bookingSchema.index({ hostId: 1, status: 1, createdAt: -1 });
bookingSchema.index({ userId: 1, createdAt: -1 });
bookingSchema.index({ userId: 1, status: 1, createdAt: -1 });
bookingSchema.index({ 'upiPayment.transactionRef': 1 }, { sparse: true });
bookingSchema.index({ 'paymentHistory.transactionRef': 1 }, { sparse: true });
bookingSchema.index({ 'activeExtension.status': 1, hostId: 1 });
bookingSchema.index({ status: 1, checkOut: 1 });

export const Booking = mongoose.model('Booking', bookingSchema);