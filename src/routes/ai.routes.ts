import { Router } from "express";
import { z } from "zod";
import { env, paymentMode } from "../config/env";
import { Listing } from "../models/Listing";
import { Category } from "../models/Category";
import { asyncHandler, ok, ApiError } from "../lib/api";
import { requireAuth } from "../middleware/auth";

export const aiRouter = Router();

/** Gemini generateContent endpoint for the configured model (env.GEMINI_MODEL). */
const geminiUrl = () =>
  `https://generativelanguage.googleapis.com/v1beta/models/${env.GEMINI_MODEL}:generateContent`;

const chatSchema = z.object({
  messages: z
    .array(
      z.object({
        role: z.enum(["user", "assistant"]),
        content: z.string().min(1).max(2000),
      })
    )
    .min(1)
    .max(30),
  context: z
    .object({
      page: z.string().max(120).optional(),
      categoryId: z.string().max(64).optional(),
    })
    .optional(),
});

/* ------------------------------------------------------------------ */
/*  Tools available to the model - the assistant can only see real     */
/*  platform data returned by these functions, it can never invent it. */
/* ------------------------------------------------------------------ */
const tools = [
  {
    functionDeclarations: [
      {
        name: "search_listings",
        description:
          "Search real product listings on Bechedaw.com. Returns live listings with id, title, price, condition, location and image. Always use this before recommending a product.",
        parameters: {
          type: "object",
          properties: {
            query: { type: "string", description: "Keywords to match against title and description" },
            categoryName: { type: "string", description: "Category name such as Electronics, Furniture" },
            minPrice: { type: "number", description: "Minimum price in BDT" },
            maxPrice: { type: "number", description: "Maximum price in BDT" },
            condition: {
              type: "string",
              enum: ["new", "like-new", "used", "refurbished"],
              description: "Preferred condition",
            },
            location: { type: "string", description: "City or area such as Dhaka, Chattogram" },
            sort: { type: "string", enum: ["newest", "price_asc", "price_desc", "popular"] },
            limit: { type: "number", description: "Number of results, default 6, max 12" },
          },
          required: [],
        },
      },
      {
        name: "list_categories",
        description: "List all active product categories with their live listing counts.",
        parameters: { type: "object", properties: {} },
      },
      {
        name: "get_platform_help",
        description:
          "Return authoritative answers about how Bechedaw.com works: registration, becoming a seller, listing approval, payments, orders, reviews and safety rules.",
        parameters: {
          type: "object",
          properties: {
            topic: {
              type: "string",
              enum: [
                "selling",
                "buying",
                "payments",
                "reviews",
                "seller-approval",
                "listing-approval",
                "orders",
                "safety",
                "account",
              ],
              description: "The help topic the user asked about",
            },
          },
          required: ["topic"],
        },
      },
    ],
  },
];

type ToolResult = { name: string; result: unknown };

async function runTool(name: string, args: Record<string, any>): Promise<ToolResult> {
  if (name === "list_categories") {
    const categories = await Category.find({ isActive: true }).sort({ order: 1, name: 1 }).lean();
    const counts = await Listing.aggregate([
      { $match: { status: { $in: ["approved", "active"] } } },
      { $group: { _id: "$categoryId", count: { $sum: 1 } } },
    ]);
    const map = new Map(counts.map((c) => [String(c._id), c.count]));
    return {
      name,
      result: categories.map((c) => ({
        id: String(c._id),
        name: c.name,
        slug: c.slug,
        listingCount: map.get(String(c._id)) ?? 0,
      })),
    };
  }

  if (name === "get_platform_help") {
    return { name, result: PLATFORM_HELP[args.topic as string] ?? PLATFORM_HELP.account };
  }

  // search_listings
  const filter: Record<string, unknown> = { status: { $in: ["approved", "active"] } };
  if (args.query) {
    const rx = { $regex: String(args.query).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
    filter.$or = [{ title: rx }, { description: rx }];
  }
  if (args.categoryName) {
    const cat = await Category.findOne({
      name: { $regex: String(args.categoryName), $options: "i" },
    }).lean();
    if (cat) filter.categoryId = cat._id;
  }
  if (args.condition) filter.condition = args.condition;
  if (args.location) {
    filter.location = {
      $regex: String(args.location).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
      $options: "i",
    };
  }
  const price: Record<string, number> = {};
  if (typeof args.minPrice === "number") price.$gte = args.minPrice;
  if (typeof args.maxPrice === "number") price.$lte = args.maxPrice;
  if (Object.keys(price).length) filter.price = price;

  const sorts: Record<string, Record<string, 1 | -1>> = {
    newest: { createdAt: -1 },
    price_asc: { price: 1 },
    price_desc: { price: -1 },
    popular: { views: -1 },
  };
  const limit = Math.min(12, Math.max(1, Number(args.limit) || 6));

  const items = await Listing.find(filter)
    .sort(sorts[args.sort] ?? sorts.newest)
    .limit(limit)
    .populate("categoryId", "name")
    .lean();

  const sellerIds = [...new Set(items.map((i) => String(i.sellerId)))];
  const sellers = await (
    await import("../models/User")
  ).User.find({ _id: { $in: sellerIds } })
    .select("name address")
    .lean();
  const sMap = new Map(sellers.map((s) => [String(s._id), s]));

  return {
    name,
    result: items.map((l) => ({
      id: String(l._id),
      title: l.title,
      price: l.price,
      condition: l.condition,
      location: l.location,
      category: (l.categoryId as any)?.name ?? "",
      image: l.images[0] ?? "",
      url: `/listings/${l._id}`,
      seller: sMap.get(String(l.sellerId))?.name ?? "Verified seller",
      views: l.views,
    })),
  };
}

const PLATFORM_HELP: Record<string, string> = {
  selling:
    "To sell on Bechedaw.com: 1) Register and choose 'I want to Sell'. 2) A Bechedaw admin reviews your seller application (usually within 24 hours). 3) Once approved, open Seller Dashboard > My Listings > Create Listing with title, images, price, category, condition and location. 4) The listing goes through admin moderation before it appears publicly. 5) When someone buys, you ship the item and mark the order shipped; the buyer then marks it delivered.",
  buying:
    "To buy: browse or search listings, open a listing and press 'Buy Now', confirm your shipping address on the checkout page and pay securely online. The order appears in Dashboard > My Orders. When the seller ships it, press 'Mark as Delivered' and leave a rating and review for the seller.",
  payments:
    `Bechedaw processes payments through a secure payment gateway (${paymentMode === "stripe" ? "Stripe" : "the integrated gateway"}). The amount is always read from our database, never from the browser. Payment status is tracked separately from order status: unpaid -> paid, and orders move pending -> confirmed -> shipped -> delivered. A paid order can be refunded by an administrator.`,
  reviews:
    "You can leave exactly one review per order, and only after the order status becomes 'delivered'. Ratings are 1-5 stars with an optional comment. Reviews feed the seller trust score shown on listings, and administrators can hide abusive reviews.",
  "seller-approval":
    "Seller approval is manual and protects buyers: your application (business name, description, contact details and NID/document) is reviewed by an admin. Approved sellers can create listings; rejected sellers stay regular buyers and can re-apply from Dashboard > Become a Seller.",
  "listing-approval":
    "Every new listing starts as 'pending'. An admin approves or rejects it with a reason. Approved listings appear on Browse Listings and the home page; editing an approved listing sends it back to moderation.",
  orders:
    "Order statuses: pending (created), confirmed (paid), shipped (seller dispatched it), delivered (buyer confirmed), cancelled or refunded. Payment status is tracked separately: unpaid, paid, failed, refunded.",
  safety:
    "Bechedaw verifies sellers through admin approval, moderates every listing, keeps payments inside the platform and records reviews per delivered order. Never pay outside the platform - off-site payments cannot be protected.",
  account:
    "You can register as a buyer or a seller. Buyers can browse, buy, wishlist and review. Sellers additionally manage listings and sales. Administrators moderate the whole platform. Update your details anytime in Dashboard > Profile Settings.",
};

/* ------------------------------------------------------------------ */

aiRouter.post(
  "/chat",
  requireAuth,
  validateChat,
  asyncHandler(async (req, res) => {
    const { messages, context } = req.body as z.infer<typeof chatSchema>;
    const userMessage = [...messages].reverse().find((m) => m.role === "user")?.content ?? "";

    if (!env.GEMINI_API_KEY) {
      // Graceful degradation: the assistant still answers from real platform data.
      const { text, listings } = await offlineAnswer(userMessage, context);
      return ok(res, { reply: text, listings, degraded: true });
    }

    const systemInstruction = `You are "Bechedaw Assistant", the official shopping assistant of Bechedaw.com - a community buy & sell marketplace for pre-owned goods in Bangladesh (prices in BDT, ৳).

Rules:
- You MUST call search_listings before recommending any product. Never invent listings, prices, images or availability.
- If a tool returns no results, say so honestly and suggest broadening the search (price, location, condition, category).
- Use get_platform_help for questions about buying, selling, payments, reviews, orders, approvals and safety.
- Use list_categories to suggest categories.
- Keep answers short (max 120 words), friendly and concrete. Use plain text, no markdown tables.
- Prices are in Bangladeshi Taka (৳). Always mention the price and location of a recommendation.
- When you recommend products, end your reply with a short line: "RECOMMENDED: <id1>,<id2>" using listing ids returned by the tool, so the UI can render product cards.
- If the user wants to buy, tell them to open the listing and press Buy Now.
${context?.page ? `The user is currently on: ${context.page}.` : ""}`;

    const contents: any[] = messages.map((m) => ({
      role: m.role === "user" ? "user" : "model",
      parts: [{ text: m.content }],
    }));

    const callGemini = async (): Promise<any> => {
      const response = await fetch(`${geminiUrl()}?key=${env.GEMINI_API_KEY}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemInstruction }] },
          contents,
          tools,
          generationConfig: { temperature: 0.4, maxOutputTokens: 1024 },
        }),
      });
      if (!response.ok) {
        const detail = await response.text();
        throw new Error(`Gemini API error ${response.status}: ${detail.slice(0, 300)}`);
      }
      return response.json();
    };

    try {
      const collected: ToolResult[] = [];
      let data = await callGemini();

      // Tool-call loop (max 4 rounds) so the model can search real data first.
      for (let round = 0; round < 4; round++) {
        const part = data?.candidates?.[0]?.content?.parts?.find((p: any) => p.functionCall);
        if (!part) break;

        const call = part.functionCall;
        const toolResult = await runTool(call.name, call.args ?? {});
        collected.push(toolResult);

        contents.push({ role: "model", parts: [{ functionCall: call }] });
        contents.push({
          role: "user",
          parts: [{ functionResponse: { name: call.name, response: toolResult.result as any } }],
        });

        data = await callGemini();
      }

      const text: string =
        data?.candidates?.[0]?.content?.parts
          ?.map((p: any) => p.text ?? "")
          .join("")
          .trim() || "Sorry, I could not generate a response right now.";

      const listings = collected
        .filter((c) => c.name === "search_listings")
        .flatMap((c) => (c.result as any[]) ?? [])
        .slice(0, 8);

      const ids = [...text.matchAll(/RECOMMENDED:\s*([^\n]+)/g)]
        .flatMap((m) => m[1].split(","))
        .map((s) => s.trim())
        .filter(Boolean);

      const recommended = ids.length
        ? listings.filter((l) => ids.includes(l.id))
        : listings.slice(0, 3);

      ok(res, {
        reply: text.replace(/RECOMMENDED:[^\n]*/g, "").trim(),
        listings: recommended,
        degraded: false,
      });
    } catch (err) {
      console.error("AI assistant error:", err);
      // Fall back to the local search so the user is never left with a dead chat.
      const { text, listings } = await offlineAnswer(userMessage, context);
      ok(res, {
        reply:
          `⚠️ The AI service is temporarily unavailable, so I used Bechedaw's built-in search instead.\n\n${text}`,
        listings,
        degraded: true,
      });
    }
  })
);

function validateChat(req: any, _res: any, next: any) {
  const parsed = chatSchema.safeParse(req.body);
  if (!parsed.success) {
    return next(ApiError.badRequest("Invalid chat payload", parsed.error.issues));
  }
  req.body = parsed.data;
  next();
}

/* ---------- Offline (no API key / API failure) answer engine ------- */
async function offlineAnswer(message: string, context?: { page?: string; categoryId?: string }) {
  const words = message
    .toLowerCase()
    .split(/[^a-z0-9৳]+/)
    .filter((w) => w.length > 2);

  const priceMatch = message.match(/(\d[\d,]*)\s*(k|000)?/i);
  let maxPrice: number | undefined;
  if (priceMatch) {
    const n = Number(priceMatch[1].replace(/,/g, ""));
    maxPrice = /k/i.test(priceMatch[2] ?? "") ? n * 1000 : n;
  }

  const filter: Record<string, unknown> = { status: { $in: ["approved", "active"] } };
  if (words.length) {
    const rx = words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
    filter.$or = [{ title: { $regex: rx, $options: "i" } }, { description: { $regex: rx, $options: "i" } }];
  }
  if (maxPrice && maxPrice < 1_000_000) filter.price = { $lte: maxPrice };

  let listings = await Listing.find(filter).sort({ views: -1 }).limit(6).lean();
  if (!listings.length) {
    listings = await Listing.find({ status: { $in: ["approved", "active"] } })
      .sort({ views: -1 })
      .limit(6)
      .lean();
  }

  const formatted = listings.map((l) => ({
    id: String(l._id),
    title: l.title,
    price: l.price,
    condition: l.condition,
    location: l.location,
    image: l.images[0] ?? "",
    url: `/listings/${l._id}`,
  }));

  const faqTopic = Object.keys(PLATFORM_HELP).find((k) =>
    message.toLowerCase().includes(k.split("-")[0])
  );

  const header = faqTopic
    ? PLATFORM_HELP[faqTopic]
    : `Here ${formatted.length ? "are" : "were"} the closest matches I found on Bechedaw${maxPrice ? ` under ৳${maxPrice.toLocaleString()}` : ""}:`;

  const lines = formatted.map(
    (l) => `• ${l.title} — ৳${l.price.toLocaleString()} (${l.condition}, ${l.location})`
  );

  return {
    text: [header, "", ...lines, "", "Open a listing and press Buy Now to purchase."]
      .filter(Boolean)
      .join("\n"),
    listings: formatted,
  };
}
