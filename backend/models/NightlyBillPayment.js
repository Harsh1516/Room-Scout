import mongoose from 'mongoose';

const nightlyBillPaymentSchema = new mongoose.Schema(
  {
    billId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'HostNightlyBilling',
      required: true,
      index: true,
    },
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
    },
    propertyTitle: { type: String, default: '' },
    propertyType: { type: String, default: 'Hotel' },
    hostName: { type: String, default: '' },
    hostEmail: { type: String, default: '' },
    monthKey: { type: String, required: true, index: true },
    nightsCount: { type: Number, default: 0, min: 0 },
    ratePerNight: { type: Number, default: 50, min: 0 },
    commissionPercent: { type: Number, default: 5, min: 0, max: 100 },
    amount: { type: Number, required: true, min: 0 },
    utrNumber: { type: String, required: true, trim: true },
    screenshot: { type: String, default: '' },
    status: {
      type: String,
      enum: ['PAYMENT_PENDING', 'PAID', 'REJECTED'],
      default: 'PAYMENT_PENDING',
      index: true,
    },
    submittedAt: { type: Date, default: Date.now },
    verifiedAt: { type: Date, default: null },
    verifiedByAdmin: { type: String, default: '' },
    rejectionReason: { type: String, default: '' },
  },
  { timestamps: true }
);

export const NightlyBillPayment =
  mongoose.models.NightlyBillPayment ||
  mongoose.model('NightlyBillPayment', nightlyBillPaymentSchema);
