import mongoose, { Schema, type InferSchemaType, type Model } from "mongoose";

/**
 * Mirrors the BetterAuth `user` collection (created by the MongoDB adapter)
 * and extends it with marketplace-specific fields.
 */
const userSchema = new Schema(
  {
    _id: { type: Schema.Types.Mixed, required: true }, // Supports both seeded String UUIDs and BetterAuth ObjectIds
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

// BetterAuth MongoDB adapter stores `_id` as an ObjectId for newly registered
// users, while seeded demo users use String UUIDs. Expand string `_id` lookups
// so every `User.findById` / `User.findByIdAndUpdate` matches both formats.
userSchema.pre(
  ["find", "findOne", "findOneAndUpdate", "updateOne", "deleteOne", "countDocuments"],
  function () {
    const filter = this.getFilter();
    if (typeof filter._id === "string" && mongoose.isValidObjectId(filter._id)) {
      this.setQuery({
        ...filter,
        _id: { $in: [filter._id, new mongoose.Types.ObjectId(filter._id)] },
      });
    }
  }
);

export type IUser = InferSchemaType<typeof userSchema>;

export const User: Model<IUser> =
  mongoose.models.User || mongoose.model<IUser>("User", userSchema);
