import mongoose from 'mongoose';

const userDailyActivitySchema = new mongoose.Schema(
  {
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    // UTC date string in YYYY-MM-DD format
    date: {
      type: String,
      required: true,
      match: [/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD UTC format'],
    },
    role: {
      type: String,
      enum: ['STUDENT', 'SHOPKEEPER', 'DELIVERY_BOY', 'ADMIN'],
      required: true,
    },
    // True if the user's account was created on this same UTC date
    isNewUser: {
      type: Boolean,
      default: false,
    },
    firstActivityAt: {
      type: Date,
      default: Date.now,
    },
    lastActivityAt: {
      type: Date,
      default: Date.now,
    },
    activityCount: {
      type: Number,
      default: 1,
      min: 1,
    },
  },
  {
    timestamps: false,
  }
);

userDailyActivitySchema.index({ user: 1, date: 1 }, { unique: true, name: 'idx_uda_user_date_unique' });
userDailyActivitySchema.index({ date: 1, isNewUser: 1 }, { name: 'idx_uda_date_newuser' });
userDailyActivitySchema.index({ date: 1, role: 1 }, { name: 'idx_uda_date_role' });

const UserDailyActivity =
  mongoose.models.UserDailyActivity || mongoose.model('UserDailyActivity', userDailyActivitySchema);

export default UserDailyActivity;
