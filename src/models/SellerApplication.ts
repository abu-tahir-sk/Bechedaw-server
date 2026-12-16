import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

const sellerApplicationSchema = new Schema(
  {
    userId: { type: String, required: true, index: true },
    businessName: { type: String, required: true, trim: true },
    businessDescription: { type: String, required: true, trim: true },
    phone: { type: String, default: "" },
    address: { type: String, default: "" },
    nidOrDocument: { type: String, default: "" },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending",
      index: true,
    },
    reviewedBy: { type: String, default: null },
    reviewedAt: { type: Date, default: null },
    reviewNote: { type: String, default: "" },
  },
  { timestamps: true, collection: "sellerApplications" }
);

// Only one open (pending) application per user at a time.
sellerApplicationSchema.index(
  { userId: 1, status: 1 },
  { unique: true, partialFilterExpression: { status: "pending" } }
);

export type ISellerApplication = InferSchemaType<typeof sellerApplicationSchema>;

export const SellerApplication: Model<ISellerApplication> =
  mongoose.models.SellerApplication ||
  mongoose.model<ISellerApplication>("SellerApplication", sellerApplicationSchema);
