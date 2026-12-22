import { Router } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { Message } from "../models/Message";
import { Listing } from "../models/Listing";
import { User } from "../models/User";
import { asyncHandler, ok, ApiError } from "../lib/api";
import { requireAuth } from "../middleware/auth";
import { validateBody } from "../middleware/validate";
import { notify } from "../lib/notify";

export const messageRouter = Router();
messageRouter.use(requireAuth);

const sendSchema = z.object({
  listingId: z.string().min(1),
  receiverId: z.string().min(1),
  content: z.string().trim().min(1, "Message cannot be empty").max(1000),
});

/** List all conversation threads for the authenticated user. */
messageRouter.get(
  "/threads",
  asyncHandler(async (req, res) => {
    const me = req.user!.id;

    const rows = await Message.aggregate([
      {
        $match: {
          $expr: {
            $or: [
              { $eq: [{ $toString: "$senderId" }, me] },
              { $eq: [{ $toString: "$receiverId" }, me] },
            ],
          },
        },
      },
      { $sort: { createdAt: -1 } },
      {
        $addFields: {
          senderStr: { $toString: "$senderId" },
          receiverStr: { $toString: "$receiverId" },
        },
      },
      {
        $addFields: {
          otherUserId: {
            $cond: [{ $eq: ["$senderStr", me] }, "$receiverStr", "$senderStr"],
          },
          isUnread: {
            $cond: [
              { $and: [{ $eq: ["$receiverStr", me] }, { $eq: ["$isRead", false] }] },
              1,
              0,
            ],
          },
        },
      },
      {
        $group: {
          _id: { listingId: "$listingId", otherUserId: "$otherUserId" },
          lastMessage: { $first: "$content" },
          lastAt: { $first: "$createdAt" },
          unreadCount: { $sum: "$isUnread" },
        },
      },
      { $sort: { lastAt: -1 } },
      { $limit: 50 },
      {
        $lookup: {
          from: "listings",
          localField: "_id.listingId",
          foreignField: "_id",
          as: "listing",
        },
      },
      { $unwind: { path: "$listing", preserveNullAndEmptyArrays: true } },
      {
        $lookup: {
          from: "users",
          let: { uid: "$_id.otherUserId" },
          pipeline: [
            { $match: { $expr: { $eq: [{ $toString: "$_id" }, "$$uid"] } } },
            { $project: { name: 1, businessName: 1, image: 1, profileImage: 1 } },
          ],
          as: "otherUser",
        },
      },
      { $unwind: { path: "$otherUser", preserveNullAndEmptyArrays: true } },
      {
        $project: {
          listingId: "$_id.listingId",
          otherUserId: "$_id.otherUserId",
          lastMessage: 1,
          lastAt: 1,
          unreadCount: 1,
          listing: {
            _id: "$listing._id",
            title: "$listing.title",
            price: "$listing.price",
            images: "$listing.images",
          },
          otherUser: {
            _id: "$otherUser._id",
            name: "$otherUser.name",
            businessName: "$otherUser.businessName",
            image: "$otherUser.image",
            profileImage: "$otherUser.profileImage",
          },
        },
      },
    ]);

    ok(res, rows);
  })
);

/** Get all messages in a thread between the current user and `otherUserId` for a listing. */
messageRouter.get(
  "/:listingId/:otherUserId",
  asyncHandler(async (req, res) => {
    const { listingId, otherUserId } = req.params;
    if (!mongoose.isValidObjectId(listingId) || !otherUserId?.trim()) {
      throw ApiError.badRequest("Invalid conversation identifier");
    }

    const me = req.user!.id;
    const messages = await Message.find({
      listingId,
      $or: [
        { senderId: me, receiverId: otherUserId },
        { senderId: otherUserId, receiverId: me },
      ],
    })
      .sort({ createdAt: 1 })
      .limit(200)
      .lean();

    await Message.updateMany(
      { listingId, senderId: otherUserId, receiverId: me, isRead: false },
      { $set: { isRead: true } }
    );

    ok(res, messages);
  })
);

/** Send a message on a listing. */
messageRouter.post(
  "/",
  validateBody(sendSchema),
  asyncHandler(async (req, res) => {
    const { listingId, receiverId, content } = req.body as z.infer<typeof sendSchema>;
    if (!mongoose.isValidObjectId(listingId) || !receiverId.trim()) {
      throw ApiError.badRequest("Invalid listing or recipient");
    }
    if (receiverId === req.user!.id) {
      throw ApiError.badRequest("You cannot message yourself");
    }

    const [listing, receiver] = await Promise.all([
      Listing.findById(listingId).select("title sellerId").lean(),
      User.findById(receiverId).select("name role").lean(),
    ]);
    if (!listing) throw ApiError.notFound("Listing not found");
    if (!receiver) throw ApiError.notFound("Recipient not found");

    const msg = await Message.create({
      listingId,
      senderId: req.user!.id,
      receiverId,
      content,
    });

    await notify({
      userId: receiverId,
      title: "New message",
      message: `${req.user!.name} sent a message about "${listing.title}"`,
      type: "message",
      link: receiver.role === "seller" ? "/dashboard/seller/messages" : "/dashboard/user/messages",
    });

    ok(res, msg, 201);
  })
);
