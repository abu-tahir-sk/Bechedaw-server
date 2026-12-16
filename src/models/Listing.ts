import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

const listingSchema = new Schema(
  {
    title: { type: String, required: true, trim: true, index: "text" },
    description: { type: String, required: true },
    images: { type: [String], default: [] },
    price: { type: Number, required: true, min: 0 },
    categoryId: { type: Schema.Types.ObjectId, ref: "Category", required: true, index: true },
    condition: {
      type: String,
      enum: ["new", "like-new", "used", "refurbished"],
      required: true,
    },
    location: { type: String, required: true, trim: true, index: true },
    sellerId: { type: String, required: true, index: true },
    status: {
      type: String,
      enum: ["pending", "approved", "rejected", "sold", "active"],
      default: "pending",
      index: true,
    },
    isFeatured: { type: Boolean, default: false, index: true },
    views: { type: Number, default: 0 },
    rejectReason: { type: String, default: "" },
  },
  { timestamps: true }
);

// Compound indexes supporting the advanced search / filter / sort queries.
listingSchema.index({ status: 1, createdAt: -1 });
listingSchema.index({ status: 1, price: 1 });
listingSchema.index({ status: 1, views: -1 });
listingSchema.index({ sellerId: 1, createdAt: -1 });
listingSchema.index({ title: "text", description: "text" });

export type IListing = InferSchemaType<typeof listingSchema>;

export const Listing: Model<IListing> =
  mongoose.models.Listing || mongoose.model<IListing>("Listing", listingSchema);
