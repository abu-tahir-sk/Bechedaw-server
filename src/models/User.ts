import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

/**
 * Mirrors the BetterAuth `user` collection (created by the MongoDB adapter)
 * and extends it with marketplace-specific fields.
 */
const userSchema = new Schema(
  {
    _id: { type: String, required: true }, // BetterAuth generated id
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    emailVerified: { type: Boolean, default: false },
    image: { type: String, default: "" },
    phone: { type: String, default: "" },
    address: { type: String, default: "" },
    role: { type: String, enum: ["admin", "user", "seller"], default: "user", index: true },
    sellerStatus: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: undefined,
    },
    businessName: { type: String, default: "" },
    businessDescription: { type: String, default: "" },
    isBanned: { type: Boolean, default: false, index: true },
    wishlist: { type: [String], default: [] },
    password: { type: String },
  },
  { timestamps: true, collection: "users" }
);

export type IUser = InferSchemaType<typeof userSchema>;

export const User: Model<IUser> =
  mongoose.models.User || mongoose.model<IUser>("User", userSchema);
