import mongoose from 'mongoose';

const deletedAccountSchema = new mongoose.Schema(
  {
    role: {
      type: String,
      enum: ['STUDENT', 'SHOPKEEPER', 'DELIVERY_BOY', 'ADMIN'],
      required: true,
    },
    wasEverActive: {
      type: Boolean,
      default: false,
    },
    deletedAt: {
      type: Date,
      default: Date.now,
      index: true,
    },
  },
  {
    timestamps: false,
  }
);

const DeletedAccount =
  mongoose.models.DeletedAccount || mongoose.model('DeletedAccount', deletedAccountSchema);

export default DeletedAccount;
