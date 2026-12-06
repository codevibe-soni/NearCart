import mongoose from 'mongoose';

const homeMediaSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      trim: true,
      default: '',
      maxlength: [160, 'Title cannot exceed 160 characters'],
    },
    mediaUrl: {
      type: String,
      required: [true, 'Media URL is required'],
      trim: true,
    },
    publicId: {
      type: String,
      default: '',
      trim: true,
    },
    mediaType: {
      type: String,
      enum: ['image', 'gif', 'video'],
      required: true,
      default: 'image',
    },
    displayOrder: {
      type: Number,
      default: 0,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

homeMediaSchema.index(
  { isActive: 1, displayOrder: 1, createdAt: -1 },
  { name: 'idx_homemedia_active_order' }
);

const HomeMedia = mongoose.models.HomeMedia || mongoose.model('HomeMedia', homeMediaSchema);

export default HomeMedia;
