import mongoose from 'mongoose';

const nightlyBookingEntrySchema = new mongoose.Schema(
  {
    bookingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
      required: true,
    },
    bookingReferenceId: { type: String, default: '' },
    guestName: { type: String, default: '' },
    roomNumber: { type: String, default: '' },
    roomType: { type: String, default: '' },
    nightsCount: { type: Number, required: true, min: 1 },
    bookingAmount: { type: Number, default: 0, min: 0 },
    commissionPercent: { type: Number, default: 5, min: 0, max: 100 },
    amount: { type: Number, required: true, min: 0 },
    recordedAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const hostNightlyBillingSchema = new mongoose.Schema(
  {
    hostId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Host',
      required: true,
      index: true,
    },
    stayId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Stay',
      default: null,
      index: true,
    },
    propertyTitle: { type: String, default: '' },
    propertyType: { type: String, default: 'Hotel' },
    hostName: { type: String, default: '' },
    hostEmail: { type: String, default: '' },
    monthKey: {
      type: String,
      required: true, // YYYY-MM
      index: true,
    },
    ratePerNight: {
      type: Number,
      default: 50,
      min: 0,
    },
    commissionPercent: {
      type: Number,
      default: 5,
      min: 0,
      max: 100,
    },
    totalBookedNights: {
      type: Number,
      default: 0,
      min: 0,
    },
    totalAmountDue: {
      type: Number,
      default: 0,
      min: 0,
    },
    amountPaid: {
      type: Number,
      default: 0,
      min: 0,
    },
    pendingAmount: {
      type: Number,
      default: 0,
      min: 0,
    },
    pendingNights: {
      type: Number,
      default: 0,
      min: 0,
    },
    status: {
      type: String,
      enum: ['OPEN', 'PAYMENT_PENDING', 'PAID', 'OVERDUE', 'REJECTED'],
      default: 'OPEN',
      index: true,
    },
    entries: {
      type: [nightlyBookingEntrySchema],
      default: [],
    },
    utrNumber: { type: String, default: '', trim: true },
    screenshot: { type: String, default: '' },
    submittedAt: { type: Date, default: null },
    paidAt: { type: Date, default: null },
    verifiedAt: { type: Date, default: null },
    verifiedByAdmin: { type: String, default: '' },
    rejectionReason: { type: String, default: '' },
  },
  {
    timestamps: true,
  }
);

hostNightlyBillingSchema.index({ hostId: 1, monthKey: 1 }, { unique: true });

export const HostNightlyBilling = mongoose.model('HostNightlyBilling', hostNightlyBillingSchema);
