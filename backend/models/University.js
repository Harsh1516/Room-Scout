import mongoose from 'mongoose';

const universitySchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'University name is required'],
      trim: true,
    },
    city: {
      type: String,
      required: [true, 'City / location is required'],
      trim: true,
    },
  },
  { timestamps: true }
);

export const University = mongoose.model('University', universitySchema);
