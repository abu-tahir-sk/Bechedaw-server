import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

const reviewSchema = new Schema(
  {
    orderId: { type: Schema.Types.ObjectId, ref: "Order", required: true, unique: true },
    reviewerId: { type: String, required: true, index: true },
    sellerId: { type: String, required: true, index: true },
    listingId: { type: Schema.Types.ObjectId, ref: "Listing", required: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    comment: { type: String, default: "", trim: true },
    isHidden: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export type IReview = InferSchemaType<typeof reviewSchema>;

export const Review: Model<IReview> = mongoose.models.Review || mongoose.model<IReview>("Review", reviewSchema);
