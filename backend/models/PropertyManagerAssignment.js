import mongoose from 'mongoose';

const propertyManagerAssignmentSchema = new mongoose.Schema(
  {
    stayId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Stay',
      required: true,
    },
    ownerHostId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Host',
      required: true,
      index: true,
    },
    managerAccountId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Host',
      default: null,
      index: true,
    },
    managerUserId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    managerName: {
      type: String,
      required: true,
      trim: true,
    },
    managerPhone: {
      type: String,
      required: true,
      trim: true,
    },
    managerEmail: {
      type: String,
      required: true,
      lowercase: true,
      trim: true,
      index: true,
    },
    status: {
      type: String,
      enum: ['PENDING', 'ACTIVE', 'REMOVED'],
      default: 'PENDING',
      index: true,
    },
    inviteTokenHash: {
      type: String,
      default: null,
      select: false,
    },
    inviteExpiresAt: {
      type: Date,
      default: null,
    },
    invitedAt: {
      type: Date,
      default: Date.now,
    },
    activatedAt: {
      type: Date,
      default: null,
    },
    removedAt: {
      type: Date,
      default: null,
    },
    removedBy: {
      type: mongoose.Schema.Types.ObjectId,
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

// Enforce at most one non-removed (PENDING or ACTIVE) manager assignment per property
propertyManagerAssignmentSchema.index(
  { stayId: 1 },
  {
    unique: true,
    partialFilterExpression: { status: { $in: ['PENDING', 'ACTIVE'] } },
  }
);
propertyManagerAssignmentSchema.index({ managerEmail: 1, status: 1 });
propertyManagerAssignmentSchema.index({ managerAccountId: 1, status: 1 });

export const PropertyManagerAssignment = mongoose.model(
  'PropertyManagerAssignment',
  propertyManagerAssignmentSchema
);

export default PropertyManagerAssignment;
